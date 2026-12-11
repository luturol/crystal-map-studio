export function download(name: string, bytes: Uint8Array, type: string): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Not at once, since the download may not have begun.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}
