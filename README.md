# Two Spoons

A shared shopping list, recipe, meal plan and kitchen app for one household.

There are two builds:

- **Preview** (`npm run dev`, published to GitHub Pages): sample data, kept in your own browser.
- **Shared app** (`npm start` locally, `npm run deploy` for real): a Cloudflare Worker that serves the app, syncs phones live and imports recipes.

## Put the shared app online

```
npx wrangler login
npm run deploy
npx wrangler secret put HOUSEHOLD_CODE      # 10+ characters; both phones sign in with it
npx wrangler secret put ANTHROPIC_API_KEY   # optional: photo scanning, and links without recipe data
```

Changing `HOUSEHOLD_CODE` signs every phone out. Photo scanning uses the model in `wrangler.jsonc` and stops at 40 a day.

To run it locally, put `HOUSEHOLD_CODE=...` in `.dev.vars` (never committed), then `npm start`.

## Layout

- `src/lib.ts` shopping, recipe and date logic; `src/sync.ts` record-level changes; `src/store.ts` saving and syncing
- `worker/` login, storage, live updates and recipe import
- `npm test` runs every test without network or keys
