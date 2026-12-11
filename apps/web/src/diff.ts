export interface DiffLine {
  readonly type: 'removed' | 'added';
  /** 1-based, in the old file for removed lines and the new one for added lines. */
  readonly number: number;
  readonly text: string;
}

/** More than this to compare, and the lines are listed as all removed and added. */
const MAX_COMPARISONS = 4_000_000;

/** The lines that differ between two texts. */
export function diffLines(before: string, after: string): DiffLine[] {
  const left = before === '' ? [] : before.split(/\r?\n/);
  const right = after === '' ? [] : after.split(/\r?\n/);
  let start = 0;
  while (start < left.length && start < right.length && left[start] === right[start]) {
    start++;
  }
  let end = 0;
  while (
    end < left.length - start &&
    end < right.length - start &&
    left[left.length - 1 - end] === right[right.length - 1 - end]
  ) {
    end++;
  }
  const rows = left.length - start - end;
  const columns = right.length - start - end;
  const removed = (i: number): DiffLine => ({
    type: 'removed',
    number: start + i + 1,
    text: left[start + i] ?? '',
  });
  const added = (j: number): DiffLine => ({
    type: 'added',
    number: start + j + 1,
    text: right[start + j] ?? '',
  });
  if (rows * columns > MAX_COMPARISONS) {
    return [
      ...Array.from({ length: rows }, (_, i) => removed(i)),
      ...Array.from({ length: columns }, (_, j) => added(j)),
    ];
  }

  // The length of the longest common subsequence from each pair of lines on.
  const width = columns + 1;
  const common = new Uint32Array((rows + 1) * width);
  const at = (i: number, j: number) => common[i * width + j] ?? 0;
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      common[i * width + j] =
        left[start + i] === right[start + j]
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < rows || j < columns) {
    if (i < rows && j < columns && left[start + i] === right[start + j]) {
      i++;
      j++;
    } else if (j >= columns || (i < rows && at(i + 1, j) >= at(i, j + 1))) {
      lines.push(removed(i++));
    } else {
      lines.push(added(j++));
    }
  }
  return lines;
}
