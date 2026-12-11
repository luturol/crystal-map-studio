import { useRef, useState, type KeyboardEvent } from 'react';

export interface TreeNode {
  /** Unique within the tree. */
  readonly id: string;
  readonly label: string;
  /** A short remark shown after the label. */
  readonly note?: string;
  /** Present on branches, which expand rather than being selected. */
  readonly children?: readonly TreeNode[];
}

export interface TreeProps {
  readonly label: string;
  readonly nodes: readonly TreeNode[];
  readonly selectedId: string | undefined;
  readonly onSelect: (id: string) => void;
  /** Show every branch open, for example while filtering. */
  readonly expandAll?: boolean;
}

/** WAI-ARIA tree view with single selection. */
export function Tree({
  label,
  nodes,
  selectedId,
  onSelect,
  expandAll = false,
}: TreeProps) {
  const root = useRef<HTMLUListElement>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [activeId, setActiveId] = useState<string>();

  const isOpen = (node: TreeNode) =>
    node.children !== undefined && (expandAll || expanded.has(node.id));
  const visible: {
    node: TreeNode;
    parentId?: string;
    level: number;
    position: number;
    count: number;
  }[] = [];
  const collect = (list: readonly TreeNode[], level: number, parentId?: string) => {
    for (const [index, node] of list.entries()) {
      visible.push({
        node,
        ...(parentId !== undefined && { parentId }),
        level,
        position: index + 1,
        count: list.length,
      });
      if (isOpen(node)) collect(node.children ?? [], level + 1, node.id);
    }
  };
  collect(nodes, 1);

  // Exactly one visible item can be reached with Tab.
  const focusable =
    [activeId, selectedId].find((id) => visible.some(({ node }) => node.id === id)) ??
    visible[0]?.node.id;

  const focus = (id: string) => {
    setActiveId(id);
    const items = root.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [];
    Array.from(items)
      .find((item) => item.dataset['id'] === id)
      ?.focus();
  };

  const setOpen = (id: string, open: boolean) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const activate = (node: TreeNode) => {
    if (node.children) setOpen(node.id, !expanded.has(node.id));
    else onSelect(node.id);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const index = visible.findIndex(({ node }) => node.id === focusable);
    const current = visible[index];
    if (!current) return;
    const { node, parentId } = current;

    const target: Partial<Record<string, string | undefined>> = {
      ArrowDown: visible[index + 1]?.node.id,
      ArrowUp: visible[index - 1]?.node.id,
      Home: visible[0]?.node.id,
      End: visible.at(-1)?.node.id,
    };
    if (event.key in target) {
      const id = target[event.key];
      if (id !== undefined) focus(id);
    } else if (event.key === 'ArrowRight') {
      if (node.children && !isOpen(node)) setOpen(node.id, true);
      else if (node.children?.[0]) focus(node.children[0].id);
    } else if (event.key === 'ArrowLeft') {
      if (isOpen(node) && !expandAll) setOpen(node.id, false);
      else if (parentId !== undefined) focus(parentId);
    } else if (event.key === 'Enter' || event.key === ' ') {
      activate(node);
    } else return;
    event.preventDefault();
  };

  // Rendered flat, so that an item's accessible name does not include its children.
  return (
    <ul
      ref={root}
      className="cms-tree"
      role="tree"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {visible.map(({ node, level, position, count }) => (
        <li
          key={node.id}
          role="treeitem"
          data-id={node.id}
          aria-level={level}
          aria-posinset={position}
          aria-setsize={count}
          aria-expanded={node.children ? isOpen(node) : undefined}
          aria-selected={node.id === selectedId}
          tabIndex={node.id === focusable ? 0 : -1}
          style={{ paddingLeft: 8 + level * 14 }}
          onFocus={() => {
            setActiveId(node.id);
          }}
          onClick={() => {
            focus(node.id);
            activate(node);
          }}
        >
          {node.label}
          {node.note !== undefined && <span className="cms-tree-note"> {node.note}</span>}
        </li>
      ))}
    </ul>
  );
}
