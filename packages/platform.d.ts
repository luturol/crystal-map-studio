// Available in browsers, workers and Node.js. Declared here instead of adding the DOM
// library, which would let browser-only code type-check in this package.
interface ByteStream {
  getReader(): {
    read(): Promise<{ done: boolean; value?: Uint8Array | undefined }>;
    cancel(): Promise<void>;
  };
  pipeThrough(transform: DecompressionStream | CompressionStream): ByteStream;
}
declare class DecompressionStream {
  constructor(format: 'deflate');
  readonly readable: ByteStream;
}
declare class CompressionStream {
  constructor(format: 'deflate');
  readonly readable: ByteStream;
}
declare class Response {
  constructor(body: Uint8Array | ByteStream);
  readonly body: ByteStream | null;
  arrayBuffer(): Promise<ArrayBuffer>;
}
declare class TextDecoder {
  constructor(label?: string, options?: { fatal?: boolean; ignoreBOM?: boolean });
  decode(bytes: Uint8Array): string;
}
declare class TextEncoder {
  encode(text: string): Uint8Array;
}
