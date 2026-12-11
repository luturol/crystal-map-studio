/** Read access to a project folder. Paths are relative and use forward slashes. */
export interface ProjectFiles {
  /** Resolves to `undefined` if there is no such file. */
  read(path: string): Promise<Uint8Array | undefined>;
}

/** The folder is not a project this adapter can read. The message is for the user. */
export class ProjectFormatError extends Error {
  override readonly name = 'ProjectFormatError';
}
