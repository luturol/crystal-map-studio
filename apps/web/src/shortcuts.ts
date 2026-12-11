import { useEffect, useEffectEvent } from 'react';

const IS_MAC = /mac|iphone|ipad/i.test(navigator.userAgent);

export const SHORTCUTS = {
  openProject: 'o',
  save: 's',
  explorer: 'b',
  inspector: 'i',
  validation: 'j',
  undo: 'z',
  redo: 'shift+z',
} as const;

export type ShortcutId = keyof typeof SHORTCUTS;

export function shortcutLabel(id: ShortcutId): string {
  const shift = SHORTCUTS[id].startsWith('shift+');
  const key = (SHORTCUTS[id].split('+').at(-1) ?? '').toUpperCase();
  return IS_MAC ? `${shift ? '⇧' : ''}⌘${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`;
}

function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches('input:not([type="checkbox"]), textarea, select'))
  );
}

export function useShortcuts(onShortcut: (id: ShortcutId) => void): void {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    const modifier = IS_MAC ? event.metaKey : event.ctrlKey;
    const extra = event.altKey || (IS_MAC ? event.ctrlKey : event.metaKey);
    if (!modifier || extra) return;
    const pressed = (event.shiftKey ? 'shift+' : '') + event.key.toLowerCase();
    // While typing, only saving makes sense, and the browser's own must not happen.
    if (isTextField(event.target) && pressed !== SHORTCUTS.save) return;
    const id = (Object.keys(SHORTCUTS) as ShortcutId[]).find(
      (candidate) => SHORTCUTS[candidate] === pressed,
    );
    // Holding a key down repeats only undo and redo.
    if (!id || (event.repeat && id !== 'undo' && id !== 'redo')) return;
    event.preventDefault();
    onShortcut(id);
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      handle(event);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, []);
}
