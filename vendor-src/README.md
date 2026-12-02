# vendor-src: the prebuilt UI bundle

`ui/vendor/openui.js` and `ui/vendor/openui.css` are [OpenUI](https://github.com/thesysdev/openui)
(MIT, by Thesys) bundled with React, `htm` and a few Lucide icons into one browser global,
`window.__QCO`. They are committed so that qcobrain starts with **no build step and no npm install**:
`npx qcobrain`, a downloaded zip and a `git clone` all run the same files.

`ui/vendor/openui-system-prompt.txt` is the OpenUI Lang system prompt for the chat component
library, generated from the same package versions. The server adds it to the model's instructions
when rich answers are on.

To upgrade OpenUI, bump the versions in `package.json` here and run:

```bash
npm run build:vendor     # from the repo root: installs here, then bundles into ui/vendor/
```

Commit the new `ui/vendor/` files together with the version bump.
