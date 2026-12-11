import type { KeyboardEvent, PointerEvent } from 'react';

const KEYBOARD_STEP = 16;

export interface ResizeHandleProps {
  readonly label: string;
  /** The edge of the resized panel that this handle sits on. */
  readonly edge: 'left' | 'right' | 'top';
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}

/** WAI-ARIA window splitter: drag it, or focus it and use the arrow keys. */
export function ResizeHandle({
  label,
  edge,
  value,
  min,
  max,
  onChange,
}: ResizeHandleProps) {
  const horizontal = edge === 'top';
  const grow = edge === 'right' ? 1 : -1;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const element = event.currentTarget;
    const start = horizontal ? event.clientY : event.clientX;
    const move = (next: globalThis.PointerEvent) => {
      onChange(value + ((horizontal ? next.clientY : next.clientX) - start) * grow);
    };
    const stop = () => {
      element.removeEventListener('pointermove', move);
    };
    element.setPointerCapture(event.pointerId);
    element.addEventListener('pointermove', move);
    element.addEventListener('lostpointercapture', stop, { once: true });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Partial<Record<string, number>> = horizontal
      ? { ArrowUp: -KEYBOARD_STEP, ArrowDown: KEYBOARD_STEP }
      : { ArrowLeft: -KEYBOARD_STEP, ArrowRight: KEYBOARD_STEP };
    const step = steps[event.key];
    if (step !== undefined) onChange(value + step * grow);
    else if (event.key === 'Home') onChange(min);
    else if (event.key === 'End') onChange(max);
    else return;
    event.preventDefault();
  };

  return (
    <div
      className={`cms-resize cms-resize-${horizontal ? 'horizontal' : 'vertical'}`}
      role="separator"
      aria-label={label}
      aria-orientation={horizontal ? 'horizontal' : 'vertical'}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    />
  );
}
