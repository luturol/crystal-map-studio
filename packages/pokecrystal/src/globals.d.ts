// Available in browsers, workers and Node.js. Declared here instead of adding the DOM
// library, which would let browser-only code type-check in this package.
declare class TextDecoder {
  constructor(label?: string, options?: { fatal?: boolean; ignoreBOM?: boolean });
  decode(bytes: Uint8Array): string;
}
declare class TextEncoder {
  encode(text: string): Uint8Array;
}
interface ByteStream {
  pipeThrough(transform: DecompressionStream): ByteStream;
}
declare class DecompressionStream {
  constructor(format: 'deflate');
  readonly readable: ByteStream;
}
declare class Response {
  constructor(body: Uint8Array | ByteStream);
  readonly body: ByteStream | null;
  arrayBuffer(): Promise<ArrayBuffer>;
}
