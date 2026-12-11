import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export type MenuItem =
  | { readonly kind: 'separator' }
  | {
      readonly kind: 'action';
      readonly label: string;
      readonly hint?: string;
      readonly disabled?: boolean;
      readonly onSelect?: () => void;
    }
  | {
      readonly kind: 'checkbox' | 'radio';
      readonly label: string;
      readonly checked: boolean;
      readonly hint?: string;
      readonly disabled?: boolean;
      readonly onSelect?: () => void;
    };

export interface Menu {
  readonly label: string;
  readonly items: readonly MenuItem[];
}

export interface MenuBarProps {
  readonly label: string;
  readonly menus: readonly Menu[];
}

const ROLES = {
  action: 'menuitem',
  checkbox: 'menuitemcheckbox',
  radio: 'menuitemradio',
} as const;

type InitialFocus = 'first' | 'last';

/**
 * WAI-ARIA menubar. Disabled items stay focusable so that keyboard and screen
 * reader users can discover them and read why they are unavailable.
 */
export function MenuBar({ label, menus }: MenuBarProps) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [initialFocus, setInitialFocus] = useState<InitialFocus>('first');

  const topItems = () =>
    Array.from(root.current?.querySelectorAll<HTMLElement>('[data-menu-top]') ?? []);
  const menuItems = () =>
    Array.from(root.current?.querySelectorAll<HTMLElement>('[data-menu-item]') ?? []);

  useEffect(() => {
    if (!open) return;
    const items = root.current?.querySelectorAll<HTMLElement>('[data-menu-item]');
    items?.item(initialFocus === 'first' ? 0 : items.length - 1).focus();
  }, [open, active, initialFocus]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  const openMenu = (index: number, focus: InitialFocus) => {
    setActive(index);
    setInitialFocus(focus);
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    topItems()[active]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = (active + step + menus.length) % menus.length;
      setActive(next);
      if (open) setInitialFocus('first');
      else topItems()[next]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
      return;
    } else if (!open) {
      if (event.key === 'ArrowDown') openMenu(active, 'first');
      else if (event.key === 'ArrowUp') openMenu(active, 'last');
      else return;
    } else if (event.key === 'Escape') {
      close();
    } else {
      const items = menuItems();
      const current = items.findIndex((item) => item === document.activeElement);
      const targets: Partial<Record<string, number>> = {
        ArrowDown: (current + 1) % items.length,
        ArrowUp: current <= 0 ? items.length - 1 : current - 1,
        Home: 0,
        End: items.length - 1,
      };
      const target = targets[event.key];
      if (target === undefined) return;
      items[target]?.focus();
    }
    event.preventDefault();
  };

  return (
    <div
      ref={root}
      className="cms-menubar"
      role="menubar"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {menus.map((menu, index) => {
        const expanded = open && index === active;
        return (
          <div key={menu.label} className="cms-menu" role="none">
            <button
              type="button"
              role="menuitem"
              data-menu-top
              aria-haspopup="menu"
              aria-expanded={expanded}
              tabIndex={index === active ? 0 : -1}
              onClick={() => {
                if (expanded) close();
                else openMenu(index, 'first');
              }}
              onPointerEnter={() => {
                if (open && !expanded) openMenu(index, 'first');
              }}
            >
              {menu.label}
            </button>
            {expanded && (
              <div className="cms-menu-popup" role="menu" aria-label={menu.label}>
                {menu.items.map((item, itemIndex) =>
                  item.kind === 'separator' ? (
                    <div key={itemIndex} role="separator" />
                  ) : (
                    <button
                      key={itemIndex}
                      type="button"
                      role={ROLES[item.kind]}
                      data-menu-item
                      aria-checked={item.kind === 'action' ? undefined : item.checked}
                      aria-disabled={item.disabled}
                      tabIndex={-1}
                      onClick={() => {
                        if (item.disabled) return;
                        close();
                        item.onSelect?.();
                      }}
                    >
                      <span>{item.label}</span>
                      {item.hint && <span className="cms-menu-hint">{item.hint}</span>}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
