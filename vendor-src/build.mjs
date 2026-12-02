import { build } from "esbuild";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";

const out = new URL("../ui/vendor/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });

// 1. The browser bundle: React + OpenUI + htm + the icons the UI uses.
await build({
  entryPoints: ["entry.mjs"],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2020",
  outfile: out + "openui.js",
  assetNames: "assets/[name]-[hash]",
  loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".eot": "file", ".svg": "dataurl", ".png": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "linked",
  logLevel: "info",
});

// 2. The OpenUI Lang system prompt for the chat component library, generated from the same
//    package versions, so the server never needs React to build it.
await build({
  stdin: {
    contents: `
      import { openuiChatLibrary } from "@openuidev/react-ui/genui-lib";
      import * as UI from "@openuidev/react-ui";
      export function prompts() {
        const base = UI.openuiChatPromptOptions || UI.openuiPromptOptions || {};
        return {
          inline: openuiChatLibrary.prompt({ ...base, inlineMode: true }),
          exports: Object.keys(UI).sort(),
          theme: Object.keys(UI.defaultDarkTheme || {}).sort(),
        };
      }`,
    resolveDir: process.cwd(),
    loader: "js",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: "dist/gen-prompt.mjs",
  loader: { ".css": "empty", ".woff2": "empty", ".woff": "empty", ".ttf": "empty", ".svg": "empty", ".png": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});
const { prompts } = await import(new URL("./dist/gen-prompt.mjs", import.meta.url));
const p = prompts();
writeFileSync(out + "openui-system-prompt.txt", p.inline);
writeFileSync("dist/react-ui-exports.json", JSON.stringify({ exports: p.exports, themeKeys: p.theme }, null, 1));
const pkg = (n) => JSON.parse(readFileSync(`node_modules/${n}/package.json`, "utf8")).version;
writeFileSync(out + "VERSIONS.json", JSON.stringify({
  "@openuidev/react-ui": pkg("@openuidev/react-ui"),
  "@openuidev/react-lang": pkg("@openuidev/react-lang"),
  "@openuidev/react-headless": pkg("@openuidev/react-headless"),
  react: pkg("react"),
  htm: pkg("htm"),
  "lucide-react": pkg("lucide-react"),
  built: new Date().toISOString().slice(0, 10),
}, null, 2) + "\n");
console.log("prompt chars:", p.inline.length, "| react-ui exports:", p.exports.length);
