# Two Spoons

A shared shopping list, recipe, meal plan and kitchen app for your household, with separate ones for friends and family.

There are two builds:

- **Preview** (`npm run dev`, published to GitHub Pages): sample data, kept in your own browser.
- **Shared app** (`npm start` locally, `npm run deploy` for real): a Cloudflare Worker that serves the app, syncs phones live and imports recipes.

## Put the shared app online

```
npx wrangler login
npm run deploy
npx wrangler secret put HOUSEHOLD_CODE      # 10+ characters; both phones sign in with it
npx wrangler secret put ANTHROPIC_API_KEY   # optional: scan with Claude instead of the free readers
```

Changing `HOUSEHOLD_CODE` signs every phone out. Photo scanning uses Cloudflare's free daily AI allowance, or Claude if a key is set, and stops at 80 a day. A quick reader goes first. "Read again carefully" and kitchen photos use a slower one that counts as 4.

## Friends and family

The household that signs in with `HOUSEHOLD_CODE` is the owner's. From Kitchen, the three dots, Friends and family, it can invite up to 20 others. A link works once, for 7 days, and gives that household its own code.

- Each household is its own Durable Object with its own database, so nothing is shared between them. The owner's app shows friends' names and usage totals only, but their data does sit in the owner's Cloudflare account.
- Friends always use the free readers, never the owner's Claude key: 10 a day each and 30 between them, inside the overall 80.
- The owner can make a new code for a household that lost theirs, or remove a household, which deletes its data for good.

### Dashboard

The owner's household has a dashboard at Kitchen, the three dots, Dashboard. Each household keeps its own daily count of readings and use (UTC days, `days` table); `totals()` is the only thing the owner's household asks of the others for it, and returns numbers, dates and the ids of shared recipes they saved. History starts when this version is first deployed.

### Shared recipes

Any household can share recipes into one collection that every household sees, and save its own copy of anything there. A recipe is shared while its record has `shared: true`; the household's server passes on edits and removals. `src/shared.ts` lists the only fields that leave a household, so notes, ratings and cooking history never do. The owner can remove anything from the collection.

To run it locally, put `HOUSEHOLD_CODE=...` in `.dev.vars` (never committed), then `npm start`.

## Bring recipes from AnyList

```
cd tools/anylist && npm install && node export.mjs
```

It asks for your AnyList login, sends it only to anylist.com, and saves `anylist-recipes.json` to Downloads. Load that in the app: Kitchen, the three dots, Restore. It relies on an unofficial library.

## Layout

- `src/lib.ts` shopping, recipe and date logic; `src/sync.ts` record-level changes; `src/store.ts` saving and syncing
- `worker/` login, storage, live updates and recipe import
- `npm test` runs every test without keys. `worker/households.test.ts` starts the real Worker locally to check households stay apart
