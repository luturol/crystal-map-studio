import { Dialog } from '@crystal-map-studio/ui';

export interface BuildDialogProps {
  readonly folder: string | undefined;
  readonly onClose: () => void;
}

/** How to make the game from the project. This cannot be done in a browser. */
export function BuildDialog({ folder, onClose }: BuildDialogProps) {
  return (
    <Dialog title="Build and test the game" onCancel={onClose}>
      <p>
        Crystal Map Studio edits the project’s source. Making the game from it happens on
        your computer, outside the browser.
      </p>
      <ol>
        <li>Save your edits.</li>
        <li>
          Open a terminal in{' '}
          {folder === undefined ? 'the project’s folder' : <code>{folder}</code>}, and run{' '}
          <code>make</code>. The first time, see its INSTALL.md for what it needs.
        </li>
        <li>
          Open <code>pokecrystal.gbc</code> in an emulator. Start a new game if what you
          changed does not show, since saved games remember the map they are on.
        </li>
      </ol>
      <p>If it stops with an error:</p>
      <ul>
        <li>
          “Section grew too big”: there is no room left for so many pictures. Undo some.
        </li>
        <li>
          “Unknown symbol”: a script or flag that you typed does not exist. Write it in
          the map’s script file.
        </li>
      </ul>
      <div className="cms-dialog-actions">
        <button type="button" className="cms-button" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
