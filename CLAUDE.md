# CLAUDE.md

## Project overview

**Vension MGMT** is a mobile-first PWA for managing game meat (Wildfleisch) in freezers. It covers the inventory per freezer and drawer, prices per animal and cut, reservations for people, take-outs (sold or used privately) with statistics, and shared households.

**Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript (strict), MUI 9 + Emotion, zod 4, Firebase client SDK 13 (Auth and Firestore with an offline cache), firebase-admin 14 (server routes and scripts only). It is hosted on Vercel.

- Next 16 differs from older versions: read `AGENTS.md` and the docs in `node_modules/next/dist/docs/` before using unfamiliar Next APIs.
- **UI language is German.** All user-facing strings and API error messages are German. Code, identifiers and comments are English.
- The spelling `vension` (for "venison") is intentional. Do not rename it.

## Commands

```bash
npm run dev          # http://localhost:3000; for a phone in the LAN: npm run dev -- --hostname 0.0.0.0 with DEV_ORIGINS=<ip>
npm run build
npm run lint         # eslint 10 flat config (next core-web-vitals + typescript), scripts/ is ignored
npm run typecheck    # tsc --noEmit
npm test             # node --test: scripts/migration/ (incl. the full migration chain) and src/lib/*.test.ts
```

- Formatting follows `.prettierrc`: single quotes, `printWidth: 125`, `arrowParens: "avoid"`, `trailingComma: "es5"`. Some older files are not prettier-clean. Format only the files you write or change heavily; don't reformat unrelated files.
- There is no CI. Before committing, run typecheck, lint and test.
- **Stale dev modules:** if the browser reports `<fn> is not a function` after an export was renamed or removed, or after `npm run build` ran next to `next dev`, the dev server is serving stale modules. Stop it, `rm -rf .next`, then start it again.

## Architecture

- Path alias: `@/*` → `src/*`. `/` redirects to `/inventory`. The v1 URLs `/pricing` and `/freezer` redirect to `/prices` and `/freezers` (`next.config.ts`).
- **Data access:** the client reads and writes **Firestore directly**. `firestore.rules` is the only access control, so every write path must be covered by the rules. Only operations that the rules cannot express go through API routes with firebase-admin:
  - deleting a household;
  - creating and accepting invites.
- Provider tree: `src/app/layout.tsx` is ThemeProvider → `AuthProvider` → `FeedbackProvider`. `src/app/(app)/layout.tsx` redirects to `/login?returnTo=` when signed out, then renders `DataProvider`. It shows `Onboarding` when the user has no household and `AppShell` otherwise.
- **Pages** in `src/app/(app)/`:
  - `inventory`
  - `prices`
  - `freezers`
  - `stats`
  - `household`

  Each page renders one view from `src/components/<area>/`.
- **Outside the app shell:** `/login` and `/join/[code]` (accept an invite).

### Client modules

- `src/components/AuthProvider.tsx`: Google sign-in. It uses a popup, and the redirect flow in an installed PWA. `status` is `loading | signedIn | signedOut`. Signing out also clears the offline cache.
- `src/components/DataProvider.tsx`: `onSnapshot` listeners for the user doc, all of the user's households, and the active household's freezers, animals and items. Snapshots are tagged with their household ID, so switching households never shows old data. It also normalises the documents it reads, for example `toItem`.
- `src/hooks/useLookup.ts`: resolves IDs to names, prices, values, `hasDrawers` and the animal `badge`, which is its two-letter initials plus colour.
- `src/hooks/useRemovals.ts`: take-outs for the statistics page only.
- `src/lib/repo.ts`: **all client writes.** Each function returns the Firestore promise (batches where several docs change). With the offline cache, the change is visible immediately through the listeners.
- `src/components/Feedback.tsx`:
  - `run(promise, errorMessage)` fires a write without awaiting it and shows a German error if it fails;
  - `notify(message, { undo })` shows a snackbar.

  Undo works by writing back the previous state, for example `restoreItem` or `undoTakeOut`.
- `src/lib/schema.ts`: types, `SCHEMA_VERSION`, and the zod form schemas with German messages. Form values arrive as strings and the schemas parse them.
- `src/lib/format.ts` and `src/lib/price.ts`: values and formatting (German locale), with unit tests. `src/lib/animalColors.ts`: the colour palette and the initials and colour assignment, with unit tests.
- **UI building blocks:**
  - `Sheet`: a bottom sheet on phones (swipe down to close) and a dialog from `md` up;
  - `ChipSelect`;
  - `NumberStepper`;
  - `ConfirmDialog`;
  - `Summary` / `Stat`.

  On tablets, inventory details use a two-pane layout.

### Server (API routes, `runtime = 'nodejs'`)

| Route | Purpose |
|---|---|
| `POST /api/invites` | Owner creates an invite code (8 characters, valid for 7 days, can be used several times) |
| `POST /api/invites/accept` | Adds the caller as a member (idempotent) |
| `DELETE /api/households/[hid]` | Owner deletes the household with all its subcollections and unlinks the members |

- Route handlers use `handle()` and `requireUser(req)` from `src/lib/serverAuth.ts`. The ID token comes from `Authorization: Bearer`, and there is no middleware.
- Throw `HttpError(status, germanMessage)` for expected errors. Anything else becomes a generic German 500 and is logged with `console.error`.
- The client calls these routes through `api()` in `src/lib/api.ts`.
- `src/lib/firebaseAdmin.ts` is server-only.

### Firestore data model (schema 6)

Money is stored as integer cents and weight as integer grams.

| Path | Fields |
|---|---|
| `users/{uid}` | `householdIds[]`, `activeHouseholdId`, `displayName`, `email`, `photoURL` (each user writes only their own doc) |
| `households/{hid}` | `name`, `ownerId`, `memberIds[]`, `memberProfiles{uid: {displayName, photoURL}}`, `schemaVersion`, `createdAt`; migrated households also have `migratedFrom` |
| `…/freezers/{fid}` | `name`, `drawerCount` (0–50; 0 = one big compartment without drawers), `sortOrder` |
| `…/animals/{aid}` | `name`, `color` (palette key or `null` = automatic), `parts{partId: {name, priceCents \| null}}` |
| `…/items/{iid}` | `freezerId`, `drawer` (number or `null`), `animalId`, `partId`, `unit` (`weight` \| `count`), `weightPerPackageG`, `count`, `frozenAt`, `reservations[{name, count}]`, `private`, `createdBy` |
| `…/removals/{rid}` | one take-out: `kind` (`sold` \| `private`), `count`, `priceCents` (total received, or `null`), `valueCents` (stored value at the time), `buyer`, plus a snapshot of the item's IDs, names, unit and weight, `at`, `createdBy` |
| `invites/{code}` | server only |

- **Value of an item:**
  - weight items: price per kg × weight per package × count;
  - count items: price per piece × count.

  The value is `null` without a price. **A price of 0 is valid:** check with `=== null`, never with truthiness.
- **Reservations:** the sum of `reservations[].count` never exceeds `count`. The app checks this, because the rules cannot loop over lists.
- **Private entries** (`private: true`) are not for sale. They have no value in the totals and no reservations; the rules enforce the reservation part.
- **Take-outs** (`takeOut` in `repo.ts`) lower the count, or delete the entry at 0, and create the removal in one batch. A take-out from a reservation is a sale to that person.
- **Freezers:** reducing `drawerCount` is blocked while the removed drawers are occupied. Switching to 0 drawers moves every entry to `drawer: null`. Switching from 0 to drawers moves everything into drawer 1.

### Patterns

- **Remembered choices:** filters, sort order, collapsed groups and "show private" are stored in `localStorage`. Read them during render, with React state as an override. Don't sync them in an effect: the lint rule `react-hooks/set-state-in-effect` forbids `setState` in effects.
- **Error messages:** German, short, with a hint at what to do next.

## Data structure changes (always with a migration)

**Production holds real data. Every change to the stored shape of a Firestore document needs a migration; never change the shape only in the app code.** This covers adding a required field, renaming, removing, changing a type or splitting a field.

1. Bump `SCHEMA_VERSION` in `src/lib/schema.ts` and add a line to the version list at the top of that file.
2. Write the conversion as a pure function in `scripts/migration/<name>.mjs` with `node:test` tests next to it. Map old data losslessly; report inconsistent data as an error instead of guessing.
3. Write `scripts/migrate-v<N>-<name>.mjs`. For document-level changes in a household subcollection, call `runItemMigration` from `scripts/lib/item-migration.mjs`. It handles items by default and other collections via `collection:`; see `migrate-v4-private.mjs` and `migrate-v6-animal-color.mjs`. The runner already does all of the following:
   - dry run by default, `--commit` to write;
   - idempotent;
   - writes per household in batches, together with the `schemaVersion` bump;
   - writes a report to `backups/`;
   - re-reads and compares every changed document;
   - on production, refuses to run without `--backup=` (`scripts/lib/backup-guard.mjs`).
4. Add the migration to `MIGRATIONS` in `scripts/migration/chain.mjs` and update its shape checks (`checkItem`, `checkAnimal`, …). `chain.test.mjs` fails until the chain reaches `SCHEMA_VERSION` and the rules, app and scripts agree on it.
5. Update `firestore.rules` (`validItem` etc.; household create requires the new `schemaVersion`) and `scripts/test-rules.mjs`. Keep `scripts/verify-v2.mjs` working with the new shape.
6. Order on every environment:
   1. backup;
   2. migration dry run;
   3. `--commit`;
   4. deploy the rules;
   5. deploy the app.

   New rules can take about a minute to become active, so a test run straight after deploying can fail; run `test-rules` about 75 s later. Old clients break on the new rules, so deploy rules and app close together.
7. Test on dev first. To exercise the scripts on prod-shaped data without touching dev data, seed temporary households from a backup, run the scripts, check the result, then delete the temporary households. On production, only with the user's explicit approval.

Schema history:
- **2:** the v1 → v2 household model (`migrate-v2.mjs`).
- **3:** `items.reservedFor` → `items.reservations: { name, count }[]`. An old reservation becomes one reservation covering the whole entry.
- **4:** `items.private: boolean` (required). Existing entries become `private: false`.
- **5:** new collection `households/{hid}/removals`. This is additive, so the migration only raises `schemaVersion`.
- **6:** `animals.color`: a key of `ANIMAL_COLORS` (`src/lib/animalColors.ts`) or `null` (required; the rules accept exactly these keys). It colours the animal's two-letter avatar; `null` means a free colour is picked automatically (`animalBadges`). Existing animals get `null`.

## Production

- **Production is on v2 (schema 6) since 2026-12-28.** The household data was migrated with `migrate-v2` … `migrate-v6`, and the v2 rules are deployed. The previous rules (deny all) are saved in `backups/`.
- The v1 collections `freezer`, `item` and `animalParts` are still there, untouched. They are no longer used.
- **Vercel deploys `master` to production on every push.** Preview builds of other branches are skipped by the project's "Ignored Build Step". `package.json` `engines.node` (26.x) overrides the Node version in the project settings.
- Pushing to `master` ships immediately. For changes that need a migration, follow "Data structure changes" first, and push `master` only after the migration and the rules are on production.
- **Sign-in on the installed iOS app** uses the redirect flow. Safari blocks storage on `<project>.firebaseapp.com`, so production sets `NEXT_PUBLIC_AUTH_DOMAIN` to its own domain and `next.config.ts` proxies `/__/auth/*` to Firebase. The Google OAuth client must list `https://<domain>/__/auth/handler` as a redirect URI.
- **Firebase Auth:** every domain the app is served from must be listed under Firebase Auth "Authorized domains". Don't change auth settings without a clear yes from the user.

## Maintenance scripts (`scripts/`, firebase-admin, plain Node)

- **Firebase projects:** `.env.local` → **dev** (`dev-vension-mgmt`). The dev Firestore holds a 1:1 copy of the production data; the user is the owner there.
- **Production credentials** (project `vension-mgmt`) live only in Vercel. Pull them with `vercel env pull .env.prod.local --environment=production`.
  - The file is git-ignored. **Never read or print it**; only pass it with `--env-file`.
  - Never name it `.env.production.local`: Next would load that file into local builds.
- **Node 26:** every script needs `--require ./scripts/lib/node26-compat.cjs`. A firebase-admin dependency still reads `buffer.SlowBuffer`.

```bash
R="--require ./scripts/lib/node26-compat.cjs"   # in zsh use a function instead: N() { node --require ./scripts/lib/node26-compat.cjs --env-file=.env.local "$@"; }
node $R --env-file=<env> scripts/backup-firestore.mjs        # read-only JSON dump -> backups/<project>_firestore-<ts>.json (+ .sha256)
node $R --env-file=<env> scripts/restore-firestore.mjs <backup.json> [--replace] [--commit]  # dry run by default; verifies every doc
node $R --env-file=<env> scripts/deploy-rules.mjs [--dry-run] # firestore.rules via REST, backs up active rules first (prod: --yes-production)
node $R --env-file=.env.local scripts/test-rules.mjs          # 65 allow/deny checks with temporary test users (never prod)
node $R --env-file=<env> scripts/analyze-prod.mjs            # read-only report on the v1 data
node $R --env-file=<env> scripts/migrate-v2.mjs [--source=firestore|<backup.json>] [--owner-map=a:b] [--anonymize] [--commit] [--backup=<file>] [--reset]
node $R --env-file=<env> scripts/verify-v2.mjs  [--source=firestore|<backup.json>]
node $R --env-file=<env> scripts/migrate-v3-reservations.mjs [--commit] [--backup=<file>]  # schema 2 -> 3
node $R --env-file=<env> scripts/migrate-v4-private.mjs [--commit] [--backup=<file>]       # schema 3 -> 4 (items.private)
node $R --env-file=<env> scripts/migrate-v5-removals.mjs [--commit] [--backup=<file>]      # schema 4 -> 5 (version bump only)
node $R --env-file=<env> scripts/migrate-v6-animal-color.mjs [--commit] [--backup=<file>]  # schema 5 -> 6 (animals.color = null)
node scripts/check-migration-chain.mjs <backup.json>         # offline: v1 -> ... -> SCHEMA_VERSION on a backup, checks every doc, prints counts only
```

- `migrate-v2` is a dry run unless `--commit`. It never touches the v1 collections and refuses to overwrite existing households. On production it requires `--backup=` pointing to a production backup under 24 h old (checksum verified). `--reset` and `--force` are refused on production.
- `verify-v2` compares every v1 freezer, item and price field by field with v2, and exits 1 on any difference.
- **`backups/` is git-ignored and holds production data: never commit it.**

## Working notes

- New write path: add it to `repo.ts`, cover it in `firestore.rules` and add allow/deny checks to `scripts/test-rules.mjs`. Deploy the rules to dev with `npm run rules:deploy:dev`.
- New API route: wrap it in `handle()`, call `requireUser()`, check membership or ownership against the household doc, and return German messages.
- Never write to production without the user's explicit approval.
- Branches: `master` is the main branch, and features go through `feature/*` branches. Commit only when asked. Commit style: conventional prefixes (`feat:`, `fix:`, `refactor:`, `style:`, `chore:`).
