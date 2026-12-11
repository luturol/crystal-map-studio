import { useId, type ReactNode } from 'react';

export interface PanelProps {
  readonly title: string;
  readonly width?: number;
  readonly height?: number;
  readonly children: ReactNode;
}

export function Panel({ title, width, height, children }: PanelProps) {
  const id = useId();
  return (
    <section className="cms-panel" aria-labelledby={id} style={{ width, height }}>
      <h2 id={id}>{title}</h2>
      {/* Focusable so keyboard users can scroll it. */}
      <div className="cms-panel-body" role="group" aria-labelledby={id} tabIndex={0}>
        {children}
      </div>
    </section>
  );
}
