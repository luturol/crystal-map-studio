import { useEffect, useEffectEvent } from 'react';

const IS_MAC = /mac|iphone|ipad/i.test(navigator.userAgent);

export const SHORTCUTS = {
  openProject: 'o',
  explorer: 'b',
  inspector: 'i',
  validation: 'j',
} as const;

export type ShortcutId = keyof typeof SHORTCUTS;

export function shortcutLabel(id: ShortcutId): string {
  const key = SHORTCUTS[id].toUpperCase();
  return IS_MAC ? `⌘${key}` : `Ctrl+${key}`;
}

function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea, select'))
  );
}

export function useShortcuts(onShortcut: (id: ShortcutId) => void): void {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    const modifier = IS_MAC ? event.metaKey : event.ctrlKey;
    const extra =
      event.altKey || event.shiftKey || (IS_MAC ? event.ctrlKey : event.metaKey);
    if (!modifier || extra || event.repeat || isTextField(event.target)) return;
    const pressed = event.key.toLowerCase();
    const id = (Object.keys(SHORTCUTS) as ShortcutId[]).find(
      (candidate) => SHORTCUTS[candidate] === pressed,
    );
    if (!id) return;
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
