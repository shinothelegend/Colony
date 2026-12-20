// Builds the website and the server into one Vercel deployment (Build Output API v3, in .vercel/output).
// Works with the Vercel project's root directory set to the repo root or to apps/web (Vercel guesses the latter):
// Vercel reads the output from the folder it started the build in.
import { execSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";

const out = resolve(".vercel/output").replaceAll("\\", "/");
const root = join(import.meta.dirname, "..");
process.chdir(root);
const fn = `${out}/functions/api.func`;
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });

// The website calls /api on its own origin.
execSync("npm run build --workspace @colony/web", { stdio: "inherit", env: { ...process.env, VITE_API_URL: "" } });
cpSync("apps/web/dist", `${out}/static`, { recursive: true });

await build({
  absWorkingDir: root,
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
    { src: "/(join|app|payroll|hive)/?", dest: "/index.html" },
    { handle: "filesystem" },
    { src: "/((?!assets/).*)", dest: "/index.html" },
  ],
});
console.log("Built", out);
