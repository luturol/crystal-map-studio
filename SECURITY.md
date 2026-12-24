# Security

## Reporting a vulnerability

Please do not open a public issue. On GitHub, open the repository's **Security** tab and
choose **Report a vulnerability**, which only the maintainers can see.

Say what you did, what happened, and which browser you used. If a project or an image
causes it, attach the smallest one that does, without ROMs or Pokémon assets.

Only the latest version on `main` gets fixes.

## What counts

The editor runs in the browser, has no server, and reads folders that may come from other
people. Of most interest are projects or images that make it:

- write outside the chosen folder, or without the save dialog showing it;
- run code, or contact another server;
- lose or damage a project's files.

Building a project runs that project's own tools, outside the editor. Build only those you
trust.
