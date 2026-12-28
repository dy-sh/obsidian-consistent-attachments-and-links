# Contributing

You need [Node.js](https://nodejs.org/) 24 or later.

```bash
git clone https://github.com/dy-sh/obsidian-consistent-attachments-and-links.git
cd obsidian-consistent-attachments-and-links
npm install
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Builds into `dist` after every change |
| `npm run build` | Checks types and builds the release files into `dist` |
| `npm run lint` | Checks the code style |
| `npm test` | Runs the tests that do not need Obsidian |
| `npm run test:obsidian` | Runs the tests inside the Obsidian installed on this computer |

To try a build, copy `dist` to `.obsidian/plugins/consistent-attachments-and-links` in a test vault.

`npm run test:obsidian` opens several Obsidian windows. They use temporary vaults and profiles, so your own ones are not touched. Set `OBSIDIAN_PATH` when Obsidian is not in its usual place. Set `OBSIDIAN_BUNDLED=1` to test the version that came with the installer instead of the newest downloaded update.

Please add a test for every bug you fix, base pull requests on `master`, and describe the change in `CHANGELOG.md`.
