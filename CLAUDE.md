# CLAUDE.md

## Project overview

**Vension MGMT** is a PWA for managing game meat (Wildfleisch) stored in freezers: inventory per freezer/drawer, prices per animal and cut, and freezer administration. It supports multiple users, and all data is meant to be scoped by Firebase UID.

**Stack:** Next.js 13.4.13 (App Router), React 18, TypeScript (strict), MUI 5 + Emotion (`src/components/ThemeRegistry/`), material-react-table v1, Joi, Firebase Auth (client SDK v11), firebase-admin v13 (Firestore and token verification, server only).

- **UI language is German.** Write all new user-facing strings and API error messages in German. Code and identifiers stay English.
- The spelling `vension` (for "venison") is used throughout: types, contexts, the app name. It is intentional, so do not rename it.

## Commands

```bash
npm run dev     # dev server on http://localhost:3000
npm run build
npm run start
npm run lint    # next lint (next/core-web-vitals)
```

There is no test framework and no CI. Formatting follows `.prettierrc`: single quotes, `printWidth: 125`, `arrowParens: "avoid"`, `jsxBracketSameLine: true`, `trailingComma: "es5"`.

## Architecture

- Path alias: `@/*` → `src/*`.
- `/` permanently redirects to `/inventory` (`next.config.js`). PWA manifest: `src/app/manifest.tsx`.
- Pages `src/app/{inventory,pricing,freezer}/page.tsx` are client components wrapped in `withAuth` (`src/hoc/withAuth.tsx`). `src/app/login/page.tsx` is the "please log in" screen. Login itself is triggered from `src/components/auth/UserButton.tsx` in the NavBar.
- Provider tree (`src/app/layout.tsx`): `ThemeRegistry` → `AuthContextProvider` → `AlertContextProvider` → `NavBar` + page.
- Contexts:
  - `src/context/AuthContext.tsx`: `user`, `googleSignIn`, `logOut`, `fetchWithToken(url, method, body?)`.
  - `src/context/AlertContext.tsx`: toast (`setAlertData`), confirm dialog (`setConfirmAlertData`), `handleRequestError(res)` (shows `body.message`).
  - `src/context/InventoryContext.tsx`: freezers with items and animals, optimistic add, update and delete. Used only under `/inventory`.
- **Data access goes only through API routes using firebase-admin** (`src/util/firebaseAdmin.tsx`). The client Firebase SDK (`src/util/firebaseConfig.tsx`) is used **only for auth**. Client code must call APIs via `fetchWithToken`, never plain `fetch` and never client-side Firestore.

### API routes (`src/app/api/`)

| Route | Methods | Notes |
|---|---|---|
| `freezer` | GET, POST, PUT, DELETE | PUT refuses (409) to reduce `drawerCount` below occupied drawers. DELETE also deletes the freezer's items. |
| `freezer/withItems` | GET | Freezers with `vensions[]` and the price joined in |
| `item` | POST, PUT, DELETE | POST returns the created item with its price |
| `price` | GET, POST, PUT, DELETE | Keyed by `{animal, animalPart}`. Exports `getPrice()` |
| `price/all` | GET | Flattened `{animal, animalPart, price}[]` |
| `animal` | GET | Raw `animalParts` docs |
| `verifyToken` | POST | Public. Verifies a Firebase ID token for the middleware |

### Firestore data model

- `freezer`: `{ name, drawerCount, userId }`
- `item`: `{ freezerId, drawerNumber (number | 'Nicht Zugewiesen'), animal, animalPart, weight, count, date: Timestamp, reservedFor, userId }`
- `animalParts`: `{ name, parts: Record<partName, price>, userId }`, one doc per animal per user. Parts are updated with dot notation (`parts.<name>`).
- The price is **not stored on items**. It is joined from `animalParts` at read time. Dates are sent to the client as epoch ms and stored as `Timestamp`.
- Shared types and `pepareVensionForDB` are in `src/general_types.tsx`. `src/mocked_general_data.tsx` is legacy mock data.

### Conventions in route handlers

- Read the user via `req.headers.get('x-user-uid')`, set by the middleware. This relies on undocumented Next 13.4 behaviour; see Known issue 1.
- Scope every query with `.where('userId', '==', userId)`, check `doc.data().userId === userId` before update or delete, and strip `userId` from responses.
- Status codes: 201 for create, 202 for update/delete, 404 for not found or not owned, 409 for conflicts or domain errors.
- Validation: Joi schemas with German messages in `src/validation.tsx` (`validateVension`, `validatePrice`, `validateFreezer`). They currently run **only client-side** in the RecordForms.
- **A price of 0 is valid.** Check existence with `in` or `!== undefined`, never with truthiness (see commit 2ff6b59).

## Environment (`.env.local`, git-ignored)

Client (public): `NEXT_PUBLIC_API_KEY`, `NEXT_PUBLIC_AUTH_DOMAIN`, `NEXT_PUBLIC_PROJECT_ID`, `NEXT_PUBLIC_STORAGE_BUCKET`, `NEXT_PUBLIC_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_APP_ID`. `NEXT_PUBLIC_MEASUREMENT_ID` and `NEXT_PUBLIC_BASE_URL` exist but are unused.

Server only: `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (with `\n` escaped; `firebaseAdmin.tsx` unescapes it). Never give admin secrets a `NEXT_PUBLIC_` prefix. `NEXT_PUBLIC_PROJECT_ID` is reused by the admin SDK.

## Authentication flow (as implemented)

1. `UserButton` → `googleSignIn()` → `signInWithPopup(GoogleAuthProvider)`.
2. `onAuthStateChanged` sets `user` in `AuthContext`. `withAuth` redirects to `/login` while `user` is null, and `/login` calls `router.back()` once a user exists.
3. `fetchWithToken` attaches `Authorization: Bearer <await user.getIdToken()>`. The SDK refreshes the token automatically.
4. `src/middleware.tsx` (Edge runtime, matcher `/api/{freezer,animal,price,item}/:path*`) extracts the token and POSTs it to `/api/verifyToken` (Node runtime), because firebase-admin cannot run on Edge.
5. On success, the middleware sets `x-user-uid` / `x-user-email` (see Known issue 1), and the route handler uses `x-user-uid` to scope data. Items store `unit: 'weight' | 'count'` (optional, default `weight`). With `count`, the price is applied per piece and the weight is ignored.

## Known issues and pitfalls (read before touching auth)

### Critical

1. **User-ID forwarding relies on undocumented Next 13.4 behaviour, and it will probably break on upgrade.** `src/middleware.tsx` sets `x-user-uid` on the *response* of `NextResponse.next()`. The documented API for passing data to the route handler is `NextResponse.next({ request: { headers } })`. In Next 13.4.13 the response headers still reach the handler and override a client-sent `x-user-uid`; this was verified at runtime in both `next dev` and `next start`. So user isolation works today, and spoofing the header has no effect. Don't count on this after upgrading Next. When upgrading, either pass the headers via `request: { headers }` (copy `req.headers`, then `set` the verified values), or better, verify the token directly in each Node route handler with a shared `requireUser(req)` helper and drop the middleware hop. After the change, re-test that a client-sent `x-user-uid` is ignored. Side effect today: `x-user-uid`/`x-user-email` are also sent back to the client as response headers (the user's own values only).
2. **No server-side validation, and mass assignment.** `item` POST/PUT and `freezer` POST/PUT spread the request body straight into Firestore. A client can write arbitrary fields, including `userId`, which moves a doc to another owner. Validate with the Joi schemas on the server and whitelist the allowed fields.

### Auth UX and race conditions

3. **No auth-loading state.** `user` is `null` until the first `onAuthStateChanged` callback, so `withAuth` redirects to `/login` on every hard reload or PWA cold start, and then `/login` calls `router.back()`. This causes flicker, lost deep links, and navigation out of the app if `/login` was the entry page. **Fix:** add `loading` to `AuthContext` (true until the first callback), render a spinner or nothing in `withAuth` while loading, and redirect with `/login?returnTo=<path>` instead of `router.back()`.
4. **The middleware redirects unauthenticated API calls to `/login`** (an HTML 307) instead of returning `401` JSON, so the client's `res.json()` throws. For `/api/*`, always return JSON 401.
5. `fetchWithToken` sends `Bearer undefined` when `user` is null. `InventoryContext`, `FreezerTable` and `PricingTable` call `res.json()` on initial load without checking `res.ok` or handling 401 (no logout or re-auth).
6. `googleSignIn` / `logOut` don't return their promises, so the `try/catch` in `UserButton` never sees errors such as a blocked or closed popup. Popups are unreliable in iOS standalone PWAs. If you switch to `signInWithRedirect`: modern browsers block third-party storage, so `authDomain` must match the app's own domain (or proxy `/__/auth/*` to `<project>.firebaseapp.com`). Add every deploy domain to Firebase Auth's **Authorized domains**.
7. Logout doesn't reset context data or navigate. It relies entirely on `withAuth` re-rendering.

### Server and infra

8. The middleware makes an HTTP call to its own origin (`new URL('/api/verifyToken', req.url)`) on every API request. That adds latency and can fail behind proxies, custom hostnames or Vercel Deployment Protection. `/api/verifyToken` is public and not rate-limited.
9. `src/util/firebaseAdmin.tsx` checks `admin.apps.length` and then calls `admin.app('firebaseAdmin')`. This throws if any *other* app was initialized first. Use `admin.apps.find(a => a?.name === appName) ?? admin.initializeApp(...)`.
10. `catch` blocks return `{ message: error }`. An `Error` serializes to `{}`, so the user sees an empty toast. Return a German message and `console.error` the error on the server.
11. Firestore Security Rules are not in the repo. Because only the admin SDK touches data, the rules should deny all client reads and writes. Verify this in the Firebase console.
12. Any Google account can sign in and create data, with no allowlist. Confirm that this is intended.
13. Smaller items: there are no transactions (freezer delete with its items, the price check-then-write in `price` POST/PUT). `freezer/withItems` runs one item query per freezer (N+1). The `animalParts` uniqueness per `(name, userId)` is only enforced by reads.

## Data structure changes (always with a migration)

**Production holds real data. Every change to the stored shape of a Firestore document needs a migration; never change the shape only in the app code.** This covers adding a required field, renaming, removing, changing a type or splitting a field.

1. Bump `SCHEMA_VERSION` in `src/lib/schema.ts` and add a line to the version list at the top of that file.
2. Write the conversion as a pure function in `scripts/migration/<name>.mjs` with `node:test` tests next to it. Map old data losslessly; report inconsistent data as an error instead of guessing.
3. Write `scripts/migrate-v<N>-<name>.mjs`. For document-level changes in a household subcollection, call `runItemMigration` from `scripts/lib/item-migration.mjs` (items by default, other collections via `collection:`, see `migrate-v4-private.mjs` and `migrate-v6-animal-color.mjs`), which already does all of the following:
   - dry run by default, `--commit` to write;
   - idempotent;
   - writes per household in batches, together with the `schemaVersion` bump;
   - writes a report to `backups/`;
   - re-reads and compares every changed document;
   - on production, refuses to run without `--backup=` (`scripts/lib/backup-guard.mjs`).
4. Update `firestore.rules` (`validItem`, etc.) and `scripts/test-rules.mjs`. Keep `scripts/verify-v2.mjs` working with the new shape.
5. Order on every environment:
   1. backup;
   2. migration dry run;
   3. `--commit`;
   4. deploy the rules;
   5. deploy the app.

   New rules can take about a minute to become active. Old clients break on the new rules, so deploy rules and app close together.
6. Test on dev first (a copy of prod via `restore-firestore.mjs`). On production, only with the user's explicit approval.

Schema history:
- **2:** the v1 → v2 household model.
- **3:** `items.reservedFor` → `items.reservations: { name, count }[]`. The sum must not exceed `count` (checked by the app). An old reservation becomes one reservation covering the whole entry.
- **4:** `items.private: boolean` (required). Private entries are not for sale: no value in totals, no reservations (enforced by the rules). Existing entries become `private: false`.
- **5:** new collection `households/{hid}/removals`: one doc per take-out (`kind: 'sold' | 'private'`, `count`, `priceCents` = total received or null, `valueCents` = stored value at the time, `buyer`, plus a snapshot of the item's names and package data). Additive, so the migration only raises `schemaVersion`. 
- **6:** `animals.color`: a key of `ANIMAL_COLORS` (`src/lib/animalColors.ts`) or `null` (required; the rules accept exactly these keys). It colours the animal's two-letter avatar; `null` = a free colour picked automatically (`animalBadges`). Existing animals get `null`. Prod cutover order: `migrate-v2` → `migrate-v3` → `migrate-v4` → `migrate-v5` → `migrate-v6`.

## Maintenance scripts (`scripts/`, firebase-admin, plain Node)

Firebase projects: `.env.local` → **dev** (`dev-vension-mgmt`). Production (`vension-mgmt`) credentials live only in Vercel; pull them with `vercel env pull .env.prod.local --environment=production` (git-ignored, never print it). On Node 26 every script needs `--require ./scripts/lib/node26-compat.cjs` until firebase-admin is upgraded.

```bash
R="--require ./scripts/lib/node26-compat.cjs"
node $R --env-file=<env> scripts/backup-firestore.mjs        # read-only JSON dump -> backups/<project>_firestore-<ts>.json (+ .sha256)
node $R --env-file=<env> scripts/restore-firestore.mjs <backup.json> [--replace] [--commit]  # dry run by default; verifies every doc
node $R --env-file=<env> scripts/deploy-rules.mjs [--dry-run]  # firestore.rules via REST, backs up active rules first
node $R --env-file=.env.local scripts/test-rules.mjs          # 65 allow/deny checks with temporary test users (never prod)
node $R --env-file=<env> scripts/analyze-prod.mjs            # read-only data report
node $R --env-file=<env> scripts/migrate-v2.mjs [--source=firestore|<backup.json>] [--owner-map=a:b] [--anonymize] [--commit] [--backup=<file>] [--reset]
node $R --env-file=<env> scripts/verify-v2.mjs  [--source=firestore|<backup.json>]
node $R --env-file=<env> scripts/migrate-v3-reservations.mjs [--commit] [--backup=<file>]  # schema 2 -> 3, idempotent, self-verifying
node $R --env-file=<env> scripts/migrate-v4-private.mjs [--commit] [--backup=<file>]       # schema 3 -> 4 (items.private), same guarantees
node $R --env-file=<env> scripts/migrate-v5-removals.mjs [--commit] [--backup=<file>]      # schema 4 -> 5 (removals collection, version bump only)
node $R --env-file=<env> scripts/migrate-v6-animal-color.mjs [--commit] [--backup=<file>]   # schema 5 -> 6 (animals.color = null)
node --test scripts/migration/                               # unit tests of the v1 -> v2 transform
```

- `migrate-v2` is a dry run unless `--commit`. It never touches v1 collections, refuses to overwrite existing households, and on production requires `--backup=` pointing to a production backup under 24 h old (checksum verified). `--reset` and `--force` are refused on production.
- `verify-v2` compares every v1 freezer, item and price field by field with v2 and exits 1 on any difference.
- `backups/` is git-ignored and holds production data: never commit it.

## Working notes

- New protected API route: add it to the middleware `matcher` (or use the server auth helper once it exists), scope every query by `userId`, check ownership before writes, and return German messages.
- Do not introduce client-side Firestore access. Keep everything behind API routes.
- Branches: `master` is the main branch, and features go through `dev` / `feature/*` branches. Commit style: conventional prefixes (`feat:`, `fix:`, `refactor:`, `debug:`).
