import type { KeyboardEvent } from 'react';

export interface Tab<Id extends string> {
  readonly id: Id;
  readonly label: string;
}

export interface TabsProps<Id extends string> {
  readonly label: string;
  readonly tabs: readonly Tab<Id>[];
  readonly selectedId: Id;
  /** Id of the element the tabs control. */
  readonly panelId: string;
  readonly onSelect: (id: Id) => void;
}

/** WAI-ARIA tabs with automatic activation. Tab elements get the id `tab-<id>`. */
export function Tabs<Id extends string>({
  label,
  tabs,
  selectedId,
  panelId,
  onSelect,
}: TabsProps<Id>) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex(({ id }) => id === selectedId);
    const targets: Partial<Record<string, number>> = {
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = targets[event.key];
    const tab = target === undefined ? undefined : tabs[target];
    if (target === undefined || !tab) return;
    event.preventDefault();
    onSelect(tab.id);
    event.currentTarget
      .querySelectorAll<HTMLElement>('[role="tab"]')
      .item(target)
      .focus();
  };

  return (
    <div className="cms-tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          id={`tab-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={tab.id === selectedId}
          aria-controls={panelId}
          tabIndex={tab.id === selectedId ? 0 : -1}
          onClick={() => {
            onSelect(tab.id);
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
