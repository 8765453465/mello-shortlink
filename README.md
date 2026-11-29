<p align="center">
  <img src="assets/logo.svg" alt="mello-shortlink logo" width="96" height="96" />
</p>

<h1 align="center">mello-shortlink</h1>

<p align="center">
  Fast edge URL shortener with built-in geo click analytics, powered by <a href="https://itsmello.cloud">Mello</a>, Hono, and SQLite.
</p>

---

## Why this exists

Most URL shorteners require a separate database server, Redis cache, and GeoIP lookup service. **Mello** gives you an isolated edge runtime, a private SQLite database (`env.DB`), and verified visitor location headers (`x-mello-country`, `x-mello-city`) out of the box—so the entire shortener fits in one clean TypeScript file.

## Mello features used

- **Hono Edge API** (`src/index.ts`) — single-module TypeScript Worker compiled automatically on deploy
- **Mello SQLite (`env.DB`)** — stores links, expiration timestamps, and click events
- **Visitor Geo Headers** — reads `x-mello-country` and `x-mello-city` on every redirect without third-party GeoIP APIs
- **Async Background Writes** — uses `c.executionCtx.waitUntil(...)` so redirects stay instant

## Quickstart on Mello

1. **Create an API & enable Database**
   - Sign in at [itsmello.cloud](https://itsmello.cloud), create an API (e.g. `shortlink`), and enable **Database (SQLite)** in the dashboard.
2. **Deploy with the Mello CLI**
   ```bash
   npm install -g https://itsmello.cloud/cli/mello-cli.tgz
   mello login
   mello link <your-route-id>
   mello deploy
   ```
3. **Create a key** in **Dashboard → API keys** and start shortening links!

## Usage

**Create a short link**
```bash
curl -X POST "https://api.itsmello.cloud/api/<route-id>/links" \
  -H "x-api-key: $MELLO_KEY" \
  -H "content-type: application/json" \
  -d '{"url":"https://itsmello.cloud/docs","code":"docs","ttlDays":30}'
```

**Redirect**
```bash
curl -i "https://api.itsmello.cloud/api/<route-id>/docs" -H "x-api-key: $MELLO_KEY"
```

**Check click stats by country**
```bash
curl "https://api.itsmello.cloud/api/<route-id>/stats/docs" -H "x-api-key: $MELLO_KEY"
```
