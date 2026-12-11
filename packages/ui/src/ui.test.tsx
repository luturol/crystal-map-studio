import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MenuBar, ResizeHandle, Tabs, Tree } from './index';

describe('MenuBar', () => {
  const setup = () => {
    const blocked = vi.fn();
    const run = vi.fn();
    render(
      <MenuBar
        label="Application"
        menus={[
          {
            label: 'File',
            items: [
              { kind: 'action', label: 'Blocked', disabled: true, onSelect: blocked },
              { kind: 'separator' },
              { kind: 'action', label: 'Run', onSelect: run },
            ],
          },
          { label: 'View', items: [{ kind: 'checkbox', label: 'Grid', checked: true }] },
        ]}
      />,
    );
    return { blocked, run };
  };
  const focused = () => document.activeElement?.textContent;

  it('can be operated with the keyboard alone', async () => {
    const { run } = setup();
    await userEvent.tab();
    await userEvent.keyboard('{ArrowDown}');
    expect(focused()).toBe('Blocked');
    await userEvent.keyboard('{ArrowDown}');
    expect(focused()).toBe('Run');
    await userEvent.keyboard('{Enter}');
    expect(run).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(focused()).toBe('File');
  });

  it('moves between open menus and returns focus on Escape', async () => {
    setup();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}{ArrowRight}');
    expect(focused()).toBe('Grid');
    await userEvent.keyboard('{Escape}');
    expect(focused()).toBe('View');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('lets disabled items take focus but not run', async () => {
    const { blocked } = setup();
    await userEvent.click(screen.getByRole('menuitem', { name: 'File' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Blocked' }));
    expect(blocked).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('closes when the user clicks elsewhere', async () => {
    setup();
    await userEvent.click(screen.getByRole('menuitem', { name: 'File' }));
    await userEvent.click(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('Tabs', () => {
  it('selects with arrow keys and wraps around', async () => {
    const onSelect = vi.fn();
    render(
      <Tabs
        label="Workspaces"
        panelId="panel"
        selectedId="a"
        onSelect={onSelect}
        tabs={[
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B' },
        ]}
      />,
    );
    await userEvent.tab();
    await userEvent.keyboard('{ArrowLeft}');
    expect(onSelect).toHaveBeenLastCalledWith('b');
  });
});

describe('ResizeHandle', () => {
  it.each([
    ['right', '{ArrowRight}', 116],
    ['left', '{ArrowRight}', 84],
    ['top', '{ArrowUp}', 116],
    ['top', '{Home}', 50],
  ] as const)('on the %s edge, %s gives %i', async (edge, key, expected) => {
    const onChange = vi.fn();
    render(
      <ResizeHandle
        label="Resize"
        edge={edge}
        value={100}
        min={50}
        max={200}
        onChange={onChange}
      />,
    );
    await userEvent.tab();
    await userEvent.keyboard(key);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expected);
  });
});

describe('Tree', () => {
  const setup = (expandAll = false) => {
    const onSelect = vi.fn();
    render(
      <Tree
        label="Maps"
        selectedId={undefined}
        expandAll={expandAll}
        onSelect={onSelect}
        nodes={[
          { id: 'g', label: 'Group', children: [{ id: 'a', label: 'A' }] },
          { id: 'h', label: 'Other', children: [{ id: 'b', label: 'B' }] },
        ]}
      />,
    );
    return onSelect;
  };
  const focused = () => document.activeElement?.textContent;

  it('can be operated with the keyboard alone', async () => {
    const onSelect = setup();
    await userEvent.tab();
    expect(focused()).toBe('Group');
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    expect(focused()).toBe('A');
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('a');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(focused()).toBe('Group');
    expect(screen.queryByRole('treeitem', { name: 'A' })).toBeNull();
    await userEvent.keyboard('{End}');
    expect(focused()).toBe('Other');
  });

  it('opens a branch on click without selecting it', async () => {
    const onSelect = setup();
    await userEvent.click(screen.getByText('Group'));
    expect(screen.getByRole('treeitem', { name: 'A' })).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('can show every branch open', () => {
    setup(true);
    expect(screen.getAllByRole('treeitem')).toHaveLength(4);
  });
});
