// Builds the website and the server into one Vercel deployment (Build Output API v3, in .vercel/output).
import { execSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const out = ".vercel/output";
const fn = `${out}/functions/api.func`;
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });

// The website calls /api on its own origin.
execSync("npm run build --workspace @colony/web", { stdio: "inherit", env: { ...process.env, VITE_API_URL: "" } });
cpSync("apps/web/dist", `${out}/static`, { recursive: true });

await build({
  entryPoints: ["apps/server/src/vercel.ts"],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});
copyFileSync("apps/server/snapshot/colony.sqlite.gz", `${fn}/colony.sqlite.gz`);

const json = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2));
json(`${fn}/package.json`, { type: "module" });
json(`${fn}/.vc-config.json`, {
  runtime: "nodejs24.x",
  handler: "index.mjs",
  launcherType: "Nodejs",
  shouldAddHelpers: false,
  supportsResponseStreaming: true,
  maxDuration: 60,
});
json(`${out}/config.json`, {
  version: 3,
  routes: [
    {
      src: "/(.*)",
      headers: {
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": "publickey-credentials-get=(self), publickey-credentials-create=(self)",
      },
      continue: true,
    },
    { src: "/assets/(.*)", headers: { "Cache-Control": "public, max-age=31536000, immutable" }, continue: true },
    { src: "/api/(.*)", dest: "/api?__p=$1" },
    { handle: "filesystem" },
    { src: "/((?!assets/).*)", dest: "/index.html" },
  ],
});
console.log("Built", out);
