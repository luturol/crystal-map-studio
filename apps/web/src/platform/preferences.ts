export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const PANEL_IDS = ['explorer', 'inspector', 'validation'] as const;
export type PanelId = (typeof PANEL_IDS)[number];

export interface Preferences {
  readonly theme: Theme;
  readonly panels: Readonly<Record<PanelId, boolean>>;
  /** Panel widths, or height for the validation panel, in CSS pixels. */
  readonly sizes: Readonly<Record<PanelId, number>>;
}

export const PANEL_LIMITS: Readonly<
  Record<PanelId, { readonly min: number; readonly max: number }>
> = {
  explorer: { min: 160, max: 420 },
  inspector: { min: 180, max: 420 },
  validation: { min: 80, max: 360 },
};

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  panels: { explorer: true, inspector: true, validation: true },
  sizes: { explorer: 232, inspector: 264, validation: 132 },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Stored data may come from another version, so every field is checked. */
export function parsePreferences(stored: unknown): Preferences {
  if (!isRecord(stored)) return DEFAULT_PREFERENCES;
  const panels = { ...DEFAULT_PREFERENCES.panels };
  const sizes = { ...DEFAULT_PREFERENCES.sizes };
  for (const id of PANEL_IDS) {
    const visible = isRecord(stored['panels']) ? stored['panels'][id] : undefined;
    if (typeof visible === 'boolean') panels[id] = visible;
    const size = isRecord(stored['sizes']) ? stored['sizes'][id] : undefined;
    if (typeof size === 'number' && Number.isFinite(size)) {
      sizes[id] = Math.min(PANEL_LIMITS[id].max, Math.max(PANEL_LIMITS[id].min, size));
    }
  }
  const theme =
    THEMES.find((candidate) => candidate === stored['theme']) ??
    DEFAULT_PREFERENCES.theme;
  return { theme, panels, sizes };
}

const DATABASE = 'crystal-map-studio';
const STORE = 'preferences';
const KEY = 'shell';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('Could not open IndexedDB'));
    };
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => {
        resolve(request.result);
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
      };
    });
  } finally {
    database.close();
  }
}

/** Never rejects and never hangs: storage can be blocked, e.g. in private windows. */
export async function loadPreferences(timeoutMs = 500): Promise<Preferences> {
  const timeout = new Promise<undefined>((resolve) => {
    setTimeout(resolve, timeoutMs, undefined);
  });
  try {
    const read = withStore<unknown>('readonly', (store) => store.get(KEY));
    return parsePreferences(await Promise.race([read, timeout]));
  } catch (error) {
    console.warn('Preferences could not be read; using defaults.', error);
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(preferences: Preferences): Promise<void> {
  try {
    await withStore('readwrite', (store) => store.put(preferences, KEY));
  } catch (error) {
    console.warn('Preferences could not be saved.', error);
  }
}
