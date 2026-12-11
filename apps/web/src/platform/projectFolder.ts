import type { ProjectFiles } from '@crystal-map-studio/pokecrystal';

export interface NewContent {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface ProjectFolder {
  readonly name: string;
  readonly files: ProjectFiles;
  /**
   * Writes files, asking for permission first if needed. Absent if this browser cannot.
   * Must be called soon after the user clicks something.
   */
  readonly write?: (
    contents: readonly NewContent[],
    onWritten: () => void,
  ) => Promise<void>;
}

// Not in TypeScript's DOM library, because only some browsers have it.
interface WithPermission {
  requestPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
}

// Not in TypeScript's DOM library, because only some browsers have it.
type DirectoryPicker = (options: {
  id: string;
  mode: 'read' | 'readwrite';
}) => Promise<FileSystemDirectoryHandle>;

const toBytes = async (file: File) => new Uint8Array(await file.arrayBuffer());

const isDomException = (error: unknown, ...names: string[]) =>
  error instanceof DOMException && names.includes(error.name);

/** Reads files as they are needed, without listing the whole folder. */
export function folderFromHandle(root: FileSystemDirectoryHandle): ProjectFolder {
  const directories = new Map<string, Promise<FileSystemDirectoryHandle>>();
  const directory = (path: string): Promise<FileSystemDirectoryHandle> => {
    if (path === '') return Promise.resolve(root);
    const known = directories.get(path);
    if (known) return known;
    const slash = path.lastIndexOf('/');
    const opening = directory(path.slice(0, Math.max(0, slash))).then((parent) =>
      parent.getDirectoryHandle(path.slice(slash + 1)),
    );
    directories.set(path, opening);
    return opening;
  };

  /** Opens a folder, after creating it if it is not there. */
  const createDirectory = async (path: string): Promise<FileSystemDirectoryHandle> => {
    let parent = root;
    let at = '';
    for (const part of path.split('/').filter((name) => name !== '')) {
      parent = await parent.getDirectoryHandle(part, { create: true });
      at = at === '' ? part : `${at}/${part}`;
      // It may be remembered as missing.
      directories.set(at, Promise.resolve(parent));
    }
    return parent;
  };

  return {
    name: root.name,
    async write(contents, onWritten) {
      const permission = await (root as WithPermission).requestPermission?.({
        mode: 'readwrite',
      });
      if (permission !== undefined && permission !== 'granted') {
        throw new Error('The user did not allow changes');
      }
      for (const { path, bytes } of contents) {
        const slash = path.lastIndexOf('/');
        const parent = await createDirectory(path.slice(0, Math.max(0, slash)));
        const handle = await parent.getFileHandle(path.slice(slash + 1), {
          create: true,
        });
        // The file is replaced only when closed, so it is never half written.
        const file = await handle.createWritable();
        try {
          await file.write(new Uint8Array(bytes));
        } catch (error) {
          await file.abort();
          throw error;
        }
        await file.close();
        onWritten();
      }
    },
    files: {
      async read(path) {
        const slash = path.lastIndexOf('/');
        try {
          const parent = await directory(path.slice(0, Math.max(0, slash)));
          const handle = await parent.getFileHandle(path.slice(slash + 1));
          return await toBytes(await handle.getFile());
        } catch (error) {
          if (isDomException(error, 'NotFoundError', 'TypeMismatchError'))
            return undefined;
          // Thrown for names that can never exist, such as "..".
          if (error instanceof TypeError) return undefined;
          throw error;
        }
      },
    },
  };
}

/** For browsers without the directory picker: files chosen with a folder input. */
export function folderFromFileList(list: Iterable<File>): ProjectFolder | undefined {
  const files = new Map<string, File>();
  let name: string | undefined;
  for (const file of list) {
    const [folder, ...path] = file.webkitRelativePath.split('/');
    name ??= folder;
    files.set(path.join('/'), file);
  }
  if (name === undefined) return undefined;
  return {
    name,
    files: {
      async read(path) {
        const file = files.get(path);
        return file && toBytes(file);
      },
    },
  };
}

function chooseWithInput(): Promise<ProjectFolder | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.webkitdirectory = true;
    input.addEventListener('change', () => {
      resolve(folderFromFileList(input.files ?? []));
    });
    input.addEventListener('cancel', () => {
      resolve(undefined);
    });
    input.click();
  });
}

/** Asks the user for a folder. Resolves to `undefined` if they cancel. */
export async function chooseProjectFolder(): Promise<ProjectFolder | undefined> {
  const { showDirectoryPicker } = window as { showDirectoryPicker?: DirectoryPicker };
  if (!showDirectoryPicker) return chooseWithInput();
  try {
    return folderFromHandle(
      await showDirectoryPicker.call(window, { id: 'project', mode: 'read' }),
    );
  } catch (error) {
    if (isDomException(error, 'AbortError')) return undefined;
    throw error;
  }
}
