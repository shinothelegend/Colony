# Deploying Colony

Two pieces go online. The contract is already on testnet and does not move.

| Piece | Where | Why there |
|---|---|---|
| Website (`apps/web`) | Vercel | A static Vite build. `vercel.json` at the repo root sets it up. |
| Server (`apps/server`): indexer, sponsor relayer, API | Render (`render.yaml`) | It runs nonstop and keeps its index in SQLite on a disk. Vercel only runs short functions and keeps no files. |

The website calls the server directly at `VITE_API_URL`. The server already answers cross-origin requests,
including the live event stream (`/api/live`).

No card for Render? Run the server on your own PC instead: see [Free option](#free-option-your-pc-and-a-cloudflare-tunnel).

## 1. Server on Render

1. In Render: **New → Blueprint**, then pick this repository. Render reads `render.yaml`. It creates `colony-api`
   on a Starter instance with a 1 GB disk at `/var/data`.
2. When it asks, set `COLONY_OPERATOR_SECRET` to the operator's `S...` secret from your local `.env`. Type it into
   the dashboard only. It never goes in the repo.
3. Deploy. The health check is `/api/health`. On first boot the indexer reads the contract's history from its
   deploy ledger (6,298,079) and catches up in a few minutes. `catchingUp` turns `false` when it's done.
4. Note the service's URL, e.g. `https://colony-api.onrender.com`.

A free instance won't do: it sleeps when idle, which stops the indexer, and it loses the SQLite file on every deploy.

**History window.** Testnet RPC keeps about seven days of events (120,960 ledgers). The colony's deploy ledger
leaves that window around **24 December 2026**. A server that first starts after that can't rebuild the early
history, and it says so in its log. Either start it before then and keep its disk, or copy an existing
`colony.sqlite` to `/var/data/colony.sqlite` (Render shell or `scp`) before first boot. With an existing file the
indexer resumes from its saved cursor.

## 2. Website on Vercel

1. In Vercel: **Add New → Project**, then import this repository. Leave the root directory at the repo root.
   `vercel.json` sets the install command, the build command and the output (`apps/web/dist`).
2. Add the environment variable `VITE_API_URL` = the Render URL from step 1, with no path. The build stops with an
   error if it's missing, so a site that can't reach its server never ships.
3. Deploy. All routes (`/join`, `/app`, `/payroll`, `/hive`) serve the app, and hashed assets are cached for a year.
4. Node 24 is picked from `engines` in `package.json`.

## 3. Allow passkeys on the site

A passkey belongs to the site's hostname. The contract only accepts passkey signatures whose relying party is on
its allow-list, and today that list holds `localhost`. Add the production hostname once, from a machine with the
operator secret in `.env`:

```sh
npm run set-rp -- colony-yourname.vercel.app     # prints the transaction link
npm run set-rp -- colony-yourname.vercel.app --remove
```

Vercel preview deployments have their own hostnames, so passkeys won't work there. The labelled demo-key signup
still does.

## 4. Check it

- `https://<api>/api/health` returns `ok: true` and `catchingUp: false`.
- The site's landing page shows the live member count, and the Hive page shows the seeded/organic split.
- **Join → Create a passkey and join** works on the production domain. You get a member number, the fee shows
  0.00, and the welcome deposit arrives.
- A transaction link opens on stellar.expert and shows the colony contract.

## Free option: your PC and a Cloudflare tunnel

The server runs on your PC, and a free Cloudflare quick tunnel gives it a public `https://….trycloudflare.com`
address. No account or card is needed. The site only works while the PC is on and the script is running.

A quick tunnel gets a new address every time it starts, so the website doesn't build one in. The script writes the
current address to a private GitHub gist, and the website reads that gist when a page loads.

1. Install cloudflared (`winget install --id Cloudflare.cloudflared`) and log in to the GitHub CLI (`gh auth login`).
2. From the repo root, with `.env` filled in:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\go-live.ps1
   ```

   It starts the server, opens the tunnel, writes the address to the gist (created on the first run; its id is
   kept in `.colony-pointer`) and prints the gist's raw URL. It restarts the server or the tunnel if either stops,
   and keeps the PC awake. Leave the window open; Ctrl+C stops everything. Logs go to `logs/`.
3. In Vercel, set `VITE_API_POINTER` to the gist's raw URL (instead of `VITE_API_URL`), then deploy as in step 2
   above.
4. Allow passkeys on the Vercel hostname as in step 3 above.

The server ends each live-event response after it sends events, or after 20 seconds without any. The browser
reconnects on its own and the server replays anything newer than the last event it saw. Cloudflare's tunnel holds
an open stream back until it ends, so short responses are what get through.
