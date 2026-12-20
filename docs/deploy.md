# Deploying Colony

The contract is already on testnet and does not move. Everything else is **one Vercel project**: the website, and the
server (API, indexer, sponsor relayer) as one function at `/api`. The free Hobby plan is enough.

## 1. Import the repo

1. In Vercel: **Add New → Project**, then import this repository. Leave the root directory and the build settings as
   they are; `vercel.json` sets them.
2. Add one environment variable: `COLONY_OPERATOR_SECRET` = the operator's `S...` secret from your local `.env`.
   Type it into the dashboard only. It never goes in the repo.
3. Deploy.

## 2. Allow passkeys on the site

A passkey belongs to the site's hostname. The contract only accepts passkey signatures whose relying party is on
its allow-list, and that list starts with `localhost`. Add the production hostname once, from a machine with the
operator secret in `.env`:

```sh
npm run set-rp -- colony-yourname.vercel.app     # prints the transaction link
npm run set-rp -- colony-yourname.vercel.app --remove
```

Vercel preview deployments have their own hostnames, so passkeys won't work there. The labelled demo-key signup
still does.

## 3. Check it

- `https://<site>/api/health` returns `ok: true` and `catchingUp: false`.
- The landing page shows the live member count, and the Hive page shows the seeded/organic split.
- **Join → Create a passkey and join** gives you a member number, a fee of 0.00, and the welcome deposit.
- A transaction link opens on stellar.expert and shows the colony contract.

## How the server fits in a function

`scripts/build-vercel.mjs` builds the site and bundles `apps/server/src/vercel.ts` into `.vercel/output`.

- **State is on-chain.** The server only keeps an index of events, in SQLite. A new instance restores a ready-made copy
  of it into `/tmp`, and each request first reads the events that are missing.
- **The copy is refreshed every hour** by `.github/workflows/snapshot.yml`, which publishes it as the `index-snapshot`
  release. If that can't be downloaded, the copy in `apps/server/snapshot/` is used. Testnet RPC keeps only about seven
  days of events, so this copy is also what preserves the colony's early history.
- **Live updates are polled.** `/api/live` answers at once and the browser asks again every five seconds.
- **Payments sent straight to a W-address are credited during those live calls**, so they're credited while someone has
  the site open. The contract accepts each payment once, so two instances can't credit it twice.
- **Per-IP request limits are kept per instance.** The contract's own limit of 100 free actions per member per day
  holds whatever the server does.

## Other hosts

`npm run server` runs the same code as one long-running process on any machine with Node 24. Set `VITE_API_URL` to its
address when you build the website. `render.yaml` is a blueprint for Render's paid Starter plan with a disk.
