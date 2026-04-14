/**
 * esbuild config for standalone Express server.
 *
 * Bundles index.ts (which side-effect-imports all 12 function files) into a
 * single server.mjs.  The alias swaps @azure/functions → our adapter shim
 * so every `app.http()` call registers with Express instead of Azure Functions.
 *
 * @kickstart/core is inlined (same as the API build).
 * Only `express` stays external (installed at runtime via npm).
 */

import * as esbuild from "esbuild";
import { join, resolve } from "node:path";

const serverDir = resolve("packages/web/server");
const adapterPath = join(serverDir, "adapter.ts");

await esbuild.build({
  entryPoints: [join(serverDir, "index.ts")],
  bundle: true,
  outfile: join(serverDir, "dist/server.mjs"),
  format: "esm",
  platform: "node",
  target: "node22",
  alias: {
    "@azure/functions": adapterPath,
  },
  external: ["express", "http-proxy-middleware"],
  sourcemap: true,
  banner: {
    js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
  },
});

console.log("✅ Bundled standalone server → packages/web/server/dist/server.mjs");
