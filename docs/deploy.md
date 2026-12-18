# Deploying Colony

Two pieces go online. The contract is already on testnet and does not move.

| Piece | Where | Why there |
|---|---|---|
| Website (`apps/web`) | Vercel | A static Vite build. `vercel.json` at the repo root sets it up. |
| Server (`apps/server`): indexer, sponsor relayer, API | Render (`render.yaml`) | It runs nonstop and keeps its index in SQLite on a disk. Vercel only runs short functions and keeps no files. |

The website calls the server directly at `VITE_API_URL`. The server already answers cross-origin requests,
including the live event stream (`/api/live`).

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
