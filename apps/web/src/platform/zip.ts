export interface ZipEntry {
  readonly path: string;
  readonly bytes: Uint8Array;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return value >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Numbers of 2 or 4 bytes, lowest byte first. */
const fields = (...values: readonly (readonly [number, 2 | 4])[]): number[] =>
  values.flatMap(([value, size]) =>
    Array.from({ length: size }, (_, index) => (value >>> (index * 8)) & 0xff),
  );

/** Makes a zip without compression, which edits to a project are too small to need. */
export function createZip(entries: readonly ZipEntry[]): Uint8Array<ArrayBuffer> {
  const parts: ArrayLike<number>[] = [];
  const directory: number[] = [];
  let offset = 0;
  const add = (part: ArrayLike<number>) => {
    parts.push(part);
    offset += part.length;
  };
  for (const { path, bytes } of entries) {
    const name = new TextEncoder().encode(path);
    const start = offset;
    // Version 2.0, UTF-8 names, no compression, and 1 January 1980.
    const common = fields(
      [20, 2],
      [0x0800, 2],
      [0, 2],
      [0, 2],
      [0x21, 2],
      [crc32(bytes), 4],
      [bytes.length, 4],
      [bytes.length, 4],
      [name.length, 2],
      [0, 2],
    );
    add([...fields([0x04034b50, 4]), ...common, ...name]);
    add(bytes);
    directory.push(
      ...fields([0x02014b50, 4], [20, 2]),
      ...common,
      ...fields([0, 2], [0, 2], [0, 2], [0, 4], [start, 4]),
      ...name,
    );
  }
  const end = fields(
    [0x06054b50, 4],
    [0, 2],
    [0, 2],
    [entries.length, 2],
    [entries.length, 2],
    [directory.length, 4],
    [offset, 4],
    [0, 2],
  );
  add(directory);
  add(end);
  const zip = new Uint8Array(offset);
  let at = 0;
  for (const part of parts) {
    zip.set(part, at);
    at += part.length;
  }
  return zip;
}

export function download(name: string, bytes: Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Not at once, since the download may not have begun.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}
