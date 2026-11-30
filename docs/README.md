# T-Car architecture plan

Status: **in progress** on branch `refactor/architecture-layers` (not merged). See
[Migration status](#migration-status) for what is done and where the code
deliberately differs from these documents.
Last reviewed against the code: 2026-10-25. Status updated: 2026-10-27.

This folder reviews the current front end and sets out the target design and the
migration path for the architecture areas. Each document stands on its own: it covers the
current state (with file references), the target, the rules, and the migration
steps.

| #   | Document                                                 | Question it answers                                                                                       |
| --- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1   | [Architecture layers](01-architecture-layers.md)         | Where does each kind of code live, and what may import what?                                              |
| 2   | [Server / client boundary](02-server-client-boundary.md) | What renders on the server, what ships to the browser, and where is the line?                             |
| 3   | [Error handling](03-error-handling.md)                   | How are errors created, carried, shown, and logged?                                                       |
| 4   | [Component design](04-component-design.md)               | Which components are reusable, how are they built (Radix primitives), and how are they styled?            |
| 5   | [Performance and routing](05-performance-and-routing.md) | What should be a route, a URL parameter, or a local tab, and what is slowing the app down?                |
| 6   | [Loading, empty, and error states](06-ui-states.md)      | What every screen shows while waiting, when there is nothing, and when something fails                    |
| 7   | [Images and assets](07-images-and-assets.md)             | Where each image lives (`public/icons`, `public/images`, backend URLs), and how it is referenced          |
| 8   | [Styles: compile from SCSS](08-styles-and-scss.md)       | How stylesheets are built: SCSS sources compiled by Next, no committed CSS                                |
| 9   | [Form control and validation](09-form-validation.md)     | Which inputs use React Hook Form + Zod, which do not, and where the server remains authoritative          |
| -   | [System overview](system-overview.md)                    | Start here: the parts of the system, who talks to whom, and the flow of a page load, a write, and a sign-in |
| -   | [Tailwind CSS 4.3 migration](09-tailwind-migration.md)   | Proposed replacement for the current SCSS styling layer                                                   |
| -   | [Account routes flow](account-routes-flow.md)            | How account layouts, pages, `children`, and route boundaries compose                                      |
| -   | [Wallet API integration plan](api/wallet-api.md)         | Observed wallet endpoint responses, DTOs, open backend asks, and integration fractions                    |
| -   | [Booking API integration plan](api/booking-api.md)       | Booking checkout and my-bookings endpoints: observed DTOs, errors, gaps, open questions, fractions O0–O12 |
| -   | [Rewards API integration plan](api/rewards-api.md)       | Referral, points, tier, and discount-card endpoints: observed DTOs, decisions, backend asks, fractions R0–R12 |

The existing root-level plans stay valid and are referenced where they overlap:

- [`DESIGN_SYSTEM_MIGRATION.md`](../DESIGN_SYSTEM_MIGRATION.md): color, spacing, and radius tokens (done).
- [`DIALOG_MIGRATION_PLAN.md`](../DIALOG_MIGRATION_PLAN.md): the shared dialog module (proposed). Document 4 builds on it and does not replace it.
- [`WALLET_IMPLEMENTATION_PLAN.md`](../WALLET_IMPLEMENTATION_PLAN.md): the wallet feature (phases 1–4 done).

Consider moving these three into `docs/` once this plan is accepted, so all
architecture material is in one place.

---

## Summary of findings

The app is a Next.js 15 App Router project with `next-intl` (`/en`, `/ar`). Its
visual layer is in good shape: design tokens are migrated, and the wallet and
bank-account flows use typed state machines. The structure around it has not
kept up:

1. **No layering.** Pages hold mock data inline (see
   [`account/page.tsx`](../src/app/[locale]/account/page.tsx) and
   [`cars/[carId]/page.tsx`](../src/app/[locale]/cars/[carId]/page.tsx)).
   Components import `@/data/*` directly. `types/car.ts` mixes domain types with
   component props. The only real API service, `cars.service.ts`, is never
   called.
2. **Almost everything is a client component.** 92 files start with
   `'use client'`, including pages and components that have no state or event
   handlers (`Footer`, `WhyChooseUs`, `privacy`, `terms`, `not-found`). The
   header, and with it the whole auth modal stack, hydrates on every page.
3. **Errors are swallowed.** There is no `error.tsx` anywhere. Hooks turn every
   failure into `false`. A failed initial load shows the **empty** state. An
   unknown car id silently renders the first mock car instead of a 404.
4. **Components are not tiered.** Twenty-three dialogs each re-implement portal,
   scroll lock, and overlay, and none sets `role="dialog"`. There are four
   empty-state implementations, two near-identical filter panels, a duplicated
   `BookingsTab`, and nine unused components.
5. **Tabs that should be routes.** The five account sections are `useState`
   tabs, so they cannot be linked to, and the booking details back link
   (`/account?tab=bookings`) does not work. Filters and sort live only in local
   state, and the search parameters the hero sends to `/cars` are never read.
6. **Loading is all-or-nothing.** One full-screen fixed loader covers the whole
   viewport on every navigation. There are no skeletons and no error states.

### Bugs found during the review (fix first, independent of the plan)

| Bug                                                                                                      | Where                                                                                     | Effect                                                                                        | Status                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Font path uses `Expo-Arabic-light.ttf`, but the file is `Expo-Arabic-Light.ttf`                          | [`layout.tsx:12`](../src/app/[locale]/layout.tsx)                                         | Works on Windows, but **the build fails on case-sensitive file systems** (Linux CI, Vercel)   | Fixed (font source now uses the exact filename casing)                                                                                                      |
| Messages use i18next `{{name}}` syntax, but `next-intl` expects `{name}`                                 | [`messages/en.json:30-31`](../messages/en.json), same in `ar.json`                        | OTP digit label and resend timer do not interpolate                                           | Fixed (OTP placeholders use next-intl syntax)                                                                                                               |
| `Link` from `@/i18n/navigation` is given `/${locale}/cities/…`                                           | [`home/Cities/index.tsx`](../src/components/home/Cities/index.tsx)                        | The locale prefix is added twice (`/ar/ar/cities/…`)                                          | Fixed (now `features/cities/components/PopularCities.tsx`)                                                                                                  |
| `useRouter` from `next/navigation` instead of `@/i18n/navigation`                                        | `Hero`, `CityHero`, `SuccessModal`                                                        | Pushes URLs without the locale, which costs a middleware redirect and can switch the language | Fixed in `Hero` and `SuccessModal`. `CityHero` was not affected: it builds the URL from `next/navigation`'s own `usePathname`, which already has the locale |
| Back link to `/account?tab=bookings`                                                                     | [`BookingDetailsHeader.tsx`](../src/components/bookings/details/BookingDetailsHeader.tsx) | Account page ignores the query and opens the profile tab                                      | Fixed (the account page reads `?tab=`)                                                                                                                      |
| Unknown car id falls back to `MOCK_CARS[0]`                                                              | [`cars/[carId]/page.tsx`](../src/app/[locale]/cars/[carId]/page.tsx)                      | Wrong car shown instead of a 404                                                              | Fixed (`notFound()`); same for unknown bookings and city slugs                                                                                              |
| Header renders both `UserMenu` and the login button                                                      | [`Header.tsx`](../src/features/layout/components/Header.tsx)                              | Logged-in state is ignored                                                                    | Fixed (the header gets the NextAuth session from the layout)                                                                                                |
| Sitemap lists `/services` and `/about`, which do not exist, and has no locale prefixes                   | [`sitemap.ts`](../src/app/sitemap.ts)                                                     | SEO errors                                                                                    | Fixed (only real routes are emitted, once per locale)                                                                                                       |
| Metadata icon path `../assets/images/fav.svg` and missing `og-image.jpg`                                 | [`layout.tsx`](../src/app/[locale]/layout.tsx)                                            | Broken favicon and social previews                                                            | Fixed (`app/icon.svg` supplies the favicon; nonexistent social-image references were removed). A designed Open Graph image remains an enhancement           |
| `MapLocationModal` is always mounted in `Hero`, and `useJsApiLoader` runs before the `if (!open)` return | [`MapLocationModal.tsx:48`](../src/components/modals/MapLocationModal.tsx)                | The Google Maps script loads on every home page visit, even if the map is never opened        | Fixed: mounted only while open (not yet confirmed in a browser's network tab)                                                                               |

---

## Target at a glance

```
src/
  app/[locale]/            routing only: page, layout, loading, error, not-found
  features/<domain>/       components, hooks, server queries and actions, types
  shared/ui/               design-system components built on Radix primitives
  shared/lib/              formatters, class names, result and error types
  shared/hooks/            generic hooks (media query, click outside, carousel)
  services/http/           one HTTP client, error normalization, auth header
  i18n/  styles/  assets/
```

- Server components by default. `'use client'` only on interactive leaves.
- Reads happen on the server through per-feature `queries.ts`. Writes go through
  Server Actions that return a `Result`.
- Every route segment has a `loading.tsx` skeleton and an `error.tsx`.
- Every data view uses the same `loading → (empty | content) | error` contract.

---

## Migration roadmap

Each phase leaves the app working and deployable. Phases 2–5 can overlap once
phase 1 is done. Each feature is migrated end to end (layers, boundary, errors,
states) rather than one concern at a time across the whole app.

### Phase 0: Safety net and bug fixes (about 1–2 days)

- ✅ Fix every bug in the table above.
- ✅ Delete dead code (the three dialogs below still wait on product): `lib/i18n.ts`, `layout/I18nProvider.tsx`,
  `bookings/BookingsTab.tsx` (duplicate of `account/BookingsTab.tsx`),
  `cities/CityCarCard.tsx`, `home/Cities/CitiesGrid.tsx`,
  `bookings/details/{BookingCarSummary,BookingPriceDetails,RateBookingButton}.tsx`,
  `modals/{BookingModal,BookingMonthlyModal,InsufficientBalanceModal}.tsx`.
  Confirm with product first that the monthly booking and insufficient-balance
  dialogs are not needed soon. If they are, move them into their feature folder
  instead of deleting them.
- ✅ Add `npm run typecheck` (`tsc --noEmit`) and run it with `lint` in CI. (`npm run check` runs both; wiring it into CI waits for a CI config.)
- ✅ Upgrade to React 19 and `@types/react@19`. The Next 15 App Router is built for
  React 19, and the plan uses `useActionState` and `useOptimistic`.

### Phase 1: Foundations (about 1 week)

- ✅ Create the `features/`, `shared/`, and `services/http/` folders and the import
  rules ([doc 1](01-architecture-layers.md)).
- ✅ Build `services/http` with `AppError`, `toAppError`, and `Result`
  ([doc 3](03-error-handling.md)).
- ✅ Build the first `shared/ui` set on Radix: `Dialog`, `ConfirmDialog`,
  `ResultDialog`, `Tabs`, `RadioCards`, `Accordion`, `DropdownMenu`, `Button`
  with `loading`, `Price`, `EmptyState`, `ErrorState`, `Skeleton`
  ([doc 4](04-component-design.md), [doc 6](06-ui-states.md)).
- ✅ Add root `error.tsx`, `global-error.tsx`, and a non-blocking root `loading.tsx`.

### Phase 2: Routing (about 3–4 days)

- Split `/account` into nested routes with a shared layout, and move
  `/my-bookings/[id]` to `/account/bookings/[id]` with a redirect
  ([doc 5](05-performance-and-routing.md)).
- Move filters, sort, and the bookings status toggle into URL search parameters.
- Add `loading.tsx`, `error.tsx`, and `not-found.tsx` per segment.

### Phase 3: Server-first data and auth (about 1–2 weeks, depends on the backend)

- Move the auth token from `localStorage` to an `httpOnly` cookie, and add an
  auth guard to `middleware.ts` ([doc 2](02-server-client-boundary.md)).
- Replace inline mocks with `features/*/queries.ts`. Mocks move behind the same
  function signatures so pages do not change when the API arrives.

### Phase 4: Feature-by-feature migration

Recommended order, from most to least mature:

1. `wallet` and `bank-accounts`: already have a service, hook, and state machine, so this is the reference implementation.
2. `my-bookings`: list and details, plus actions (edit, extend, cancel, review).
3. `car-details` and `booking` (the checkout flow).
4. `cars` and `cities`: listing, filters, and sort through the URL.
5. `home` and `rental-search` (the hero flow).
6. `auth`, and removal of `react-bootstrap` (removed 2026-10-05).

Each feature is done when it passes the checklist below.

### Phase 5: Performance clean-up (continuous, about 1 week total)

Lazy dialogs and Lottie, one carousel approach (drop Swiper), a trimmed
Bootstrap import, split SCSS, `next/image` for hero slides, and `woff2` fonts
([doc 5](05-performance-and-routing.md)). The Bootstrap and SCSS items are
planned in detail in phase 8 ([doc 8](08-styles-and-scss.md)).

### Phase 6: Internationalization extraction (continuous)

The code holds about 840 hardcoded Arabic string runs across 80 `.tsx` files, so
the English locale still shows Arabic. Move each feature's strings into
`messages/*.json` as part of its phase 4 migration, not as a separate
big-bang pass.

### Phase 7: Images and assets (about 2–3 days)

Serve every image from `public/`, split into UI icons (`public/icons/`),
static app images (`public/images/`), and data images that will come from
the backend as URLs (mocked from `public/mock/`). Icons and static images go
through one typed registry; data images become plain URL strings in the
model types. Also re-export the three 1–2 MB PNG-in-SVG icons
([doc 7](07-images-and-assets.md)). Independent of phases 2–6; best done
before the API phase, so the model types already match the API.

### Phase 8: Styles compiled from SCSS (about 2–3 days, plus the split alongside features)

Load the SCSS sources instead of the committed `main.css`, pin Sass, delete the
generated `main.css` / `main.css.map` and the sync script, give Bootstrap its
own trimmed entry, then split `main.scss` into per-feature partials as each
feature is touched ([doc 8](08-styles-and-scss.md)). A drift check found that
`main.scss` and `main.css` match rule for rule, so the switch is not expected
to change what users see. Covers phase 5's "trimmed Bootstrap import" and
"split SCSS" items.

---

## Migration status

Branch `refactor/architecture-layers`, one commit per step, each checked with
`tsc`, lint, `next build`, and a smoke test against `next start`. Nothing is
merged or pushed yet.

### Phases

| Phase                         | Status                                      | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0. Bug fixes and dead code    | Done (one item waiting on product)          | All 10 bugs above fixed. Dead code deleted: `bookings/BookingsTab`, `BookingCarSummary`, `BookingPriceDetails`, `RateBookingButton`, `CityCarCard`, `CitiesGrid`, `lib/i18n.ts`, `layout/I18nProvider.tsx`, and 8 unused path aliases. `npm run typecheck` and `npm run check` (typecheck + lint) added; there is no CI config yet to run them in. React 19.3 (verified with the build and server rendering of every route; not yet checked in a browser). Also fixed on the way: a duplicated mock car id. **Kept by product decision (2026-10-13):** `BookingModal`, `BookingMonthlyModal`, `InsufficientBalanceModal` (unused for now). Optional: a designed Open Graph image (`src/app/opengraph-image.jpg`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 1. Foundations                | Done                                        | `features/`, `shared/{ui,lib,hooks,config}`, `services/http`, and import boundaries: `eslint-plugin-boundaries` resolves aliases and relative paths through a default-deny layer allow-list. The existing targeted `no-restricted-imports` checks remain warnings until legacy aliases and reported feature-to-feature deep imports are migrated. `AppError` / `Result` / `reportError`, the `errors` and `states` messages, root `error.tsx` and `global-error.tsx`, a non-blocking root `loading.tsx` with `Skeleton`, and the first Radix `shared/ui` set, each tested and with at least one production caller: `Dialog` (`CountryModal`, `WalletAmountModal`, `BankSelectModal`), `ConfirmDialog`, `ResultDialog`, `Tabs` (insurance terms), `Accordion` (warranties), `RadioCards` (payment method), `Menu` (user menu), `Button` with `loading` / `asChild` / start-or-end icons, `Price` (wallet), `EmptyState` + lazy `Illustration` and `ErrorState` (bookings, wallet, bank accounts). The FAQ became native `<details>` rather than `Accordion` (answers stay in the server HTML). Vitest + Testing Library (`npm run test`, 64 tests). Moved to phase 2: per-segment `loading.tsx`, which real 404 status codes need. Replacing the remaining dialogs and menus is doc 4 / phase 4 work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2. Routing                    | Done (5 of 5 fractions)                     | **Done:** (1) the account sections are routes: `/account/{profile,bookings,wallet,bank-accounts,notifications}` in a `(sections)` route group with one layout (title + link sidebar with `aria-current`); each loads only its own data and JS (e.g. notifications 101 kB vs the single 334 kB page before); `/account` and old `/account?tab=<section>` links are real HTTP redirects (`next.config.mjs`). (2) Booking details moved to `/account/bookings/[id]` (outside the group, so the page keeps its full-width layout), with its own title and a permanent redirect from `/my-bookings/[id]`; all of `/account/**` is `noindex`. (3) The bookings list reads `?status=active                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | past`(links with`aria-current`, rendered on the server, no client state); the details back link returns to the booking's own list. (4) Route-level loading and error boundaries now cover home, account sections, car details, city details, and booking details; car, city, and booking resources have segment-specific not-found screens. **Complete:** filters, sorting, and hero search context are now read from URL parameters by `/cars`and`/cities/[slug]`. |
| 3. Server-first data and auth | Done (4 of 4 fractions)                     | Reads go through `features/*/queries.ts` for cars, cities, car details, bookings, home, rental search, account profile, and notifications (car and city pages also set their own `<title>`). Auth is NextAuth v5 with the backend token in its `httpOnly` session cookie and a middleware guard ([doc 2](02-server-client-boundary.md#23-auth-across-the-boundary)). Wallet, bank-account, booking, checkout, and contact writes now cross Server Actions and use `fromActionResult`; wallet reads now use authenticated server queries; bank-account reads remain on browser-only stateful mocks pending their separate API integration phase.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 4. Feature migration          | Done (8 of 8 fractions)                     | All retained modal surfaces now use `shared/ui/Dialog`, including account phone/license/verification, car-detail reviews and branch information, booking forms and payment, booking actions, wallet and bank-account forms, selection flows, auth, and common result dialogs. The shared `OtpInput` owns digit entry, focus, keyboard, and paste behavior for auth and phone verification; `ResendCountdown` owns the OTP resend timer and control in both forms. The filter drawers remain intentionally outside the dialog interface. Remaining performance, i18n, and image work is tracked in phases 5–7; SCSS was replaced by Tailwind (doc 9)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 5. Performance                | Started (fraction 5 of 8)                   | Done: the Maps script loads only when a map dialog opens; the auth dialog loads on first open; booking-flow, rental-search, wallet, profile, booking-details, and booking-review dialogs load on demand and mount only for their active step; Lottie animations load on first use through `Illustration`; result dialogs use lightweight GIF assets; the header and footer render on the server; the FAQ ships no client JavaScript; hero slides use `next/image` with `fill`, `sizes="100vw"`, and first-slide priority; WOFF2 font files are used for all four active Expo Arabic weights. Decision: retain Swiper for the car rails, hero, and partners; the planned carousel replacement is not being pursued because the measured bundle trade-off does not justify the design and behavior changes. SCSS and Bootstrap styling were replaced by Tailwind (doc 9, fractions 1–9)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 6. i18n extraction            | Complete (10 fractions)                     | Extracted home, rental-search, layout, account, wallet, bank accounts, my-bookings, car-details, booking flow, cars/cities, legal pages, common controls, date picker, city index, and auth success copy into both locale files. The global error remains intentionally fixed and bilingual because it renders outside the locale layout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 7. Images and assets          | Complete (4 fractions + 2 audit follow-ups) | [Doc 7](07-images-and-assets.md): UI icons, static images, API-bound mock URLs, animations, cleanup, and image-weight reductions are complete (fractions 1–4). `cta.png` and `notlogin.png` are retained under `public/images/unused/`, excluded from the registry, pending design confirmation before deletion. **Audit follow-ups (2026-10-04):** (5) ✅ brand filter options come from `carsApi.listBrands()` via `getCarBrands()` instead of `/mock/` paths in `CarFilters` / `CityFilters`, and a lint rule keeps `/mock/…` literals inside `services/mocks`. (6) ✅ removed the duplicate `src/assets/images/logo.png` and unused `brand/logo.svg` (`src/assets/` is now `fonts/` + `animations/`); the image import ban moved to `no-restricted-syntax` so the per-folder lint overrides no longer drop it, and it now covers every image extension. (7) Not pursued (user decision): `payment/wallet.svg` (62 KB) and `payment/tamara.svg` (259 KB) wrap raster images but stay SVG, not WebP. Step 6 (narrow `remotePatterns`, delete `public/mock/`) waits for the API phase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 8. Styles compiled from SCSS  | Historical; superseded by Tailwind          | [Doc 8](08-styles-and-scss.md): drift check done (0 rules differ in meaning between `main.scss` and the committed `main.css`). (1) ✅ Sass pinned to exactly `1.105.0` (the lockfile already resolved it; emitted CSS byte-identical). (2) ✅ the layout imports `main.scss`; Next now compiles all styles. Emitted CSS: 0 rules differ in meaning, 60 differ only in notation, 5 legacy prefixes dropped ([doc 8 step 2 results](08-styles-and-scss.md#step-2-results-2026-10-04)); dev style reload ~1.4 s → ~5 s until step 4. (3) ✅ deleted `main.css`, `main.css.map`, `scripts/sync-office-css.mjs`, and the `css:sync-office` script; `.gitignore` ignores `src/styles/**/*.css` and `*.css.map`; the root plans that pointed at the sync script now point at doc 8. Emitted CSS byte-identical to fraction 2. (4) ✅ Bootstrap is its own stylesheet (`styles/vendor/bootstrap.scss`), loaded before `main.scss`; dev reload after a style edit back to ~1.4 s. 114 app rules lost a `.hN` / `.small` copy that Bootstrap's `@extend` used to add; no visible effect found ([doc 8 step 4 results](08-styles-and-scss.md#step-4-results-2026-10-04)). (5) ✅ Bootstrap trimmed to the partials and 14 of 97 utility groups the markup uses: 228 KB → 62 KB (31 → 10 KB gzip), no remaining rule changed ([doc 8 step 5 results](08-styles-and-scss.md#step-5-results-2026-10-04)). Fix: `.visually-hidden` (loading-screen label) was missed by the inventory and is restored. (6.1) ✅ the global layer (reset, layout, buttons, loader, typography) moved from `main.scss` into `styles/base/`; emitted CSS byte-identical ([doc 8 step 6](08-styles-and-scss.md#step-6-progress)). Plan for the rest of step 6 agreed ([doc 8 step 6 plan](08-styles-and-scss.md#step-6-plan-agreed-2026-10-04)): (step 1) ✅ `shared/ui` normalized to `<Name>/<Name>.tsx` + `.scss` + `.test.tsx` + `index.ts` with named exports and props types (doc 4 §4.4); (step 2) ✅ every `shared/ui` component has tests (43 new, 107 in total); (step 3) ✅ `Form`, `DateTimePicker`, `PhoneField`, `Loader`, `SectionTitle` styles live next to the component (computed styles unchanged in headless Chrome); (step 4) ✅ shared legacy dialog styles in `styles/legacy/_dialogs.scss`, styles of the old `src/components/*` in `styles/legacy/_components.scss`; (5) one `features/<x>/<x>.scss` per feature: ✅ `cities`, ✅ `home`, ✅ `layout`, ✅ `rental-search`, ✅ `cars`, ✅ `car-details`, ✅ `booking`, ✅ `auth`, ✅ `account`, ✅ `bank-accounts`, ✅ `wallet`, ✅ `my-bookings`; (6) ✅ `main.scss` is the `@use` lines plus the not-found and legal page styles (kept there by decision), tokens via `@use`, not-found keyframes moved out of `base/_reset`; (7) ✅ `npm run check:css` (first in `npm run check`) fails when git tracks a `.css` under `src/` or any `.css.map`. Optional stage 2 (each feature's components import their own stylesheet) is not started. Component styles from phase 1 already compile from SCSS |

Home data integration follow-up (2026-11-04): the hero background now reads the
ordered, public `GET /sliders` response through `features/home`; the existing
static artwork remains only as an empty-response fallback.

Home offers integration follow-up (2026-11-04): the home offers rail reads
`GET /offer-cars` through the validated cars mapper rather than the cars mock.
It sends `page`, `per_page`, and the saved browser location only when the whole
region/latitude/longitude tuple is available, and starts the same
availability-constrained booking flow as city-company cars.
Browser-side car list requests are grouped in `features/cars/client/`.
Offer pagination is user-driven; car rails do not autoplay into later pages.

Home curated-cars integration follow-up (2026-11-04): the “Selected just for
you” rail reads paginated `GET /carfully-choises-cars` through the same
validated car mapper. It sends `page`, `per_page`, and the complete saved
location tuple when available, never a delivery type; its cards use the shared
availability-constrained booking flow and show only the airport pickup badge.

Filter lookup follow-up (2026-11-04): the home hero drawer and `/cars` filter
read their localized brands, car types, additional services, and companies from
the cars feature's public lookup endpoints rather than mock values.
The offers rail's “Show all” link carries an `offers` source, so the cars page
uses the localized offers heading instead of its default available-cars title.

Rental-search lookup integration follow-up (2026-11-04): airport, train-station,
and country dialogs read the public `/airports`, `/train-stations`, and
`/countries` endpoints through `features/rental-search/api.ts`. Their differing
DTOs are mapped to the shared modal models; the old server mock is removed.
The browser lookup proxy now sends debounced `search`, `page`, and `per_page`
parameters, uses the shared infinite-list skeleton, empty, and retry states,
and clears a dialog's transient search and selected choice when it closes.

Cars-listing integration follow-up (2026-11-04): `/cars` reads grouped public
`/cars-listing` results after browser-only guest location hydration, then each
company row appends its own `/company-cars` page 2 onward horizontally. Offers
and carefully chosen Show All links select `offer` and `careful_chooses`; all
other entries select `general`. The endpoint integration deliberately omits
`booking_type` and `delivery_type` when absent, pending the confirmed backend
change that removes their current validation requirement and returns car
availability for general company-row results. Its client-side booking-flow
coordinator lives in `features/cars/components/CarsListingSection.tsx`; the
route page remains server composition only.

Cars-listing empty-state follow-up (2026-11-05): the listing's no-results
state uses the static `public/images/illustrations/not-fount.svg` artwork;
the existing animated empty illustration remains the default for other shared
empty states.

**Tailwind replacement status (2026-10-25):** The SCSS architecture described
above is the historical baseline. The Tailwind 4.3 migration has completed
fractions 1–9 and migrated `layout`, `home`, `rental-search`, `cars`, `cities`,
`car-details`, and `booking`. Their feature SCSS stylesheets have been removed.
Shared UI primitives have also moved to Tailwind utilities; see
[09-tailwind-migration.md](09-tailwind-migration.md) for the fraction details.

The `account`, `wallet`, `bank-accounts`, and `points` surfaces are now
migrated, and their feature SCSS files and imports are removed. The temporary
`.account-panel` compatibility rule is gone. The `my-bookings` and `auth`
surfaces have now moved to Tailwind utilities, including the account phone edit
and verification dialogs that share those auth styles. Their protected routes
return the expected localized login redirects. Fraction 9 converted the legal
pages, not-found illustration, and remaining live legacy dialogs to Tailwind,
removed Sass configuration and all `src/**/*.scss`. Tailwind is now the only
styling source; see [doc 9](09-tailwind-migration.md) for verification details.

### Features

**Wallet API contract fraction W0 (2026-10-29), done:** Recorded the live GET
and top-up 200 responses, wallet POST 422 responses, GET/POST 401 responses,
Bruno request DTO, and transaction enums in [wallet-api.md](api/wallet-api.md).

**Wallet API fraction W1 (2026-10-29), done:** Added the transaction/status
model types, strict `GET /wallet` DTO guards, response mapper, and focused
tests. Typecheck, lint, build, and protected-route smoke pass. The full test
suite has 14 failures in unrelated auth/account/layout/shared UI tests; wallet
tests pass. No HTTP integration has started. Backend follow-ups: resolve
withdrawal's `amount` validation response and add wallet pagination.

**Wallet API fraction W2 (2026-10-29), done:** Moved the wallet API interface
and stateful mock from `services/` into `features/wallet/` without changing
behavior. The wallet hook now imports its API from the feature. The mock still
uses the existing bank-accounts service until that feature API migration.

**Wallet API fraction W3 (2026-10-29), preparation done:** Documented the
authenticated read boundary and acceptance criteria before the live read was
implemented in W4. Pagination will wait until the backend returns pagination
data.

**Wallet API fraction W4 (2026-10-29), done:** Added a server-only authenticated
wallet read using `serverHttp`, validated the response with the existing DTO
mapper, and passed the wallet data from the server page into the client screen.
The browser token is never exposed; wallet balances and history now come from
`GET /wallet`. Bank-account choices and writes still use their existing paths.

**Wallet API fraction W7 (2026-11-01), done:** Top-up posts `{ amount }` to
`POST /wallet` through `walletApi.topUp` and `topUpAction` (`ActionResult`);
`account_id` is omitted for top-up pending backend confirmation. The API returns
a payment request (`payment_url`, `success_url`, `fail_url`): the client toasts
the backend message and opens `payment_url` in a new tab. The backend's result
page posts `'payment-success'` / `'payment-failed'` to `window.opener`;
`usePaymentWindow` (`shared/hooks`, shared with the booking payment since O6) accepts it only from that tab and the API's origins, closes
the tab, shows the result dialog, and re-reads `GET /wallet`. A backend 422 is
toast-only and keeps the sheet open. A blocked pop-up falls back to a same-tab
redirect. The mock balance
transition for top-up is gone; withdrawal (W8, blocked on the backend) and bank
choices (W5) still use their mock paths. W6 is covered by W4.

**Shared infinite list (2026-11-01):** `shared/lib/pagination.ts` (`Page<T>`,
`isPaginationDto`, `toPage`, `hasNextPage`), `shared/hooks/usePaginatedList`
(pages appended on demand, stale responses dropped, retry of the failed page),
and the compound `shared/ui/InfiniteList` (`Items`, `Item`, `Loading` with the
caller's card skeleton, `Error`, `Empty`; the root watches the list's end with
an `IntersectionObserver`; usage is documented at the top of `InfiniteList.tsx`).
`shared/ui/BankCard` (compound: `Details`, `Bank`, `Number`, `Actions`, `Action`;
variants `option` for the picker and `listed` for the bank accounts tab)
replaces both hand-written bank cards. Feature skeletons live in
`features/<x>/components/loading/` (e.g. `BankAccountCardSkeleton`, built on the
`BankCard` frame). `PhoneField` still has its own
sentinel loading and can move onto it later.

**Wallet API fraction W5 (2026-11-01), done:** The withdrawal bank choices come
from `GET /bank-accounts?page=n&per_page=10` through the new server-only
`features/bank-accounts/api.ts` and `getBankAccountsAction(page)`. The picker
moved into the feature as `BankAccountPicker` (exported from its index, so the
wallet stays within the import boundaries): it reads page 1 each time it opens
and the next page on scroll with `usePaginatedList` + `InfiniteList`, showing
account-card skeletons, an inline error with retry, and the empty state. The
wallet's `BankSelectModal` and the browser mock read are gone. The bank accounts
tab still runs on the mock (`features/bank-accounts/api.mock.ts` since B1) until
its own integration.

**Wallet API fraction W8 (2026-11-01), done:** Withdrawal posts
`{ amount, account_id }` (the picker's account ID as a number) to
`POST /wallet/withdraw` through `walletApi.withdraw` and `withdrawAction`
(`ActionResult`). Success returns the new `pending` transaction (same DTO as a
`GET /wallet` row, mapped by the shared `toWalletTransaction`); the client
toasts the backend message, shows the result dialog, and re-reads the wallet.
A backend 422 (e.g. balance) is toast-only and keeps the sheet open. The
balance, account ownership, and limits are the API's; the server action keeps
only the minimum amount and a required account. `useWallet` no longer holds a
local copy of the wallet: no write changes the balance in the browser.

**Wallet API fraction W9 (2026-11-01), done; wallet integration complete:** The
top-up limit is the confirmed product value, `MAX_TOP_UP = 100000` (SAR): the
sheet shows it and blocks a larger amount, and the server action rechecks it; a
backend rejection is still a toasted 422. `WalletTab`
lost its unused `loading` / `error` / `onRetry` props: the account section's
`loading.tsx` and `error.tsx` cover the wallet read. No production path uses the
wallet mock (`api.mock.ts` is for tests). Open backend follow-ups are listed in
`docs/api/wallet-api.md` §7: top-up without `account_id`, the payment pages'
`postMessage` target origin and `Cross-Origin-Opener-Policy`, and `GET /wallet`
pagination.

**Bank accounts API fraction B1 (2026-11-01), done:** Contract in
`docs/api/bank-accounts-api.md` (B0: all five endpoints probed; fractions
B1–B7 in §6). The tab's API moved into the feature with no behavior change:
`features/bank-accounts/api.ts` holds the `BankAccountsTabApi` interface next
to the live read, and `services/mocks/bankAccounts.ts` became
`features/bank-accounts/api.mock.ts`. `services/bankAccounts.api.ts` is gone.
`useBankAccounts` still reads the browser mock, and the add / edit / delete
actions still use `MOCK_BANKS` and the client-side `current` transitions, until
B2–B6 move them to `GET /banks`, `GET /bank-accounts`, and the write endpoints.

**Bank accounts API fraction B2 (2026-11-01), done:** The bank lookup is read
from `GET /banks` through `bankAccountsApi.getBanks({ page, search })` on
`publicServerHttp` (the endpoint is public, so no token is sent), and
`getBanksAction(page, search?)` serves it without a session. Both bank-accounts
mappers now accept body code 200 or 201. The UI is unchanged: the form keeps
the mock bank list until B3 switches the tab's accounts and banks to the API
together, because the mock actions only know the mock bank ids.

**Bank accounts API fraction B3 (2026-11-01), done:** The bank accounts tab
reads the customer's accounts from `GET /bank-accounts` page by page
(`getBankAccountsAction` + `usePaginatedList` + `InfiniteList`, with card
skeletons, an inline error with retry, and the empty state). The add / edit
form's bank field is its own component, `BankSelect`: a combobox whose panel
reads `GET /banks` (`getBanksAction`) when it opens, searches the API by title
300 ms after typing pauses (from page 1 again), loads the next page on scroll,
and shows option skeletons, an inline error with retry, and "no banks" / "no
results" messages (`bankAccounts.form.{searchBank,noBanks,noBankResults}`). The
panel is a Radix popover in a portal (like `PhoneField`'s country list): it
floats over the sheet instead of growing it, flips above the field near the
bottom of the screen, and an outside click or Escape closes only the panel. An
edited account shows its own bank without reading the list. Accounts load 5 per
page (`BANK_ACCOUNTS_PER_PAGE`, also used by the wallet picker). Shared fix:
`usePaginatedList` reports `loading` while enabled until page 1 arrives or
fails, so the server HTML and the first render show skeletons instead of the
empty state (the tab showed "empty" on refresh; the wallet picker flashed it
on open).

**Bank accounts API fraction B4 (2026-11-01), done:** Adding an account posts
`{ bank_id, iban_number }` as JSON to `POST /bank-accounts` through
`bankAccountsApi.addBankAccount` and `addBankAccountAction` (`ActionResult`).
Success (body code 201, or 200) returns the new account with an integer
`bank_id`; the result dialog shows the backend message (no toast),
and the tab re-reads the list. A backend 422 is a toast only and keeps the form
open. A bank ID that is not a positive integer is refused without a request.
The IBAN rule now matches the API: `SA` and 22 digits. No duplicates: an IBAN
already in the loaded accounts is refused inline before the request
(`errors.bankAccounts.duplicateIban`); the API accepts duplicates, so accounts
on pages not loaded yet are not checked.

**Bank accounts API fraction B5 (2026-11-01), done:** Editing posts
`{ bank_id, iban_number }` as JSON to `POST /update-bank-accounts/{id}` through
`bankAccountsApi.updateBankAccount` and `updateBankAccountAction` (changing the
bank is supported, Q3). Add and edit share the body and the response check.
The result dialog shows the backend message; a backend 422 is a toast only and
keeps the form open. An account ID that is not a positive integer is
`not_found` without a request; the API's body code 404 (an unknown account, or
another customer's) becomes `not_found` with `errors.bankAccounts.notFound`,
closes the form into the error result dialog, and re-reads the list. The
duplicate check skips the edited account, so it may keep its own IBAN.

**Bank accounts API fraction B6 (2026-11-01), done:** Deleting calls
`DELETE /bank-accounts/{id}` through `bankAccountsApi.deleteBankAccount` and
`deleteBankAccountAction` after the confirmation, which is now `AlertDialog`
(like account deletion) instead of `ConfirmDialog`; its button spinner replaces
the `bankAccounts.deleting` label, which is removed. The result dialog
shows the backend message and the tab re-reads the list. Edit and delete share
the account-ID check (a non-positive-integer ID is `not_found` without a
request) and the 404 mapping to `errors.bankAccounts.notFound`, which also
re-reads the list. Every bank-account read and write now uses the API; the
local `run` / `toAccountId` helpers in `actions.ts` are gone.

**Bank accounts API fraction B7 (2026-11-01), done; bank-accounts integration
complete:** `api.mock.ts` is now a test double of the live `BankAccountsApi`
(pages, `Result`s with the backend messages, numeric IDs), stateless and with
no production caller or mock flag. Its failure rules: a bank ID outside
`MOCK_BANKS` is the API's 422 ("The selected bank does not exist."), and an
account ID outside `MOCK_BANK_ACCOUNTS` is `not_found`. The old
`BankAccountsTabApi` contract is removed. Open backend follow-ups are in
`docs/api/bank-accounts-api.md` §7 (integer `bank_id` on multipart writes, the
IBAN message example, duplicate IBANs accepted by the API, Q5: deleting an
account used by a pending withdrawal).

**Contact Us / Join Us API fraction C1 (2026-11-02), done:** Contract in
`docs/api/contact-join-us-api.md` (C0: both endpoints probed; product decisions
in §6; fractions C1–C4 in §7). The contact API moved into the feature with no
behavior change: `services/contact.api.ts` became `features/home/api.ts`
(server-only, `ContactApi`) and `services/mocks/contact.ts` became
`features/home/api.mock.ts`; `sendContactMessageAction` still runs on the mock
until C2. Join Us still has no submit (C3).

**Contact Us / Join Us API fraction C2 (2026-11-02), done:** The contact form
sends to `POST /contact-us` through `contactApi.sendMessage` on
`publicServerHttp` (public endpoint, no token; Q1) and
`sendContactMessageAction` (`ActionResult<null>` with the backend message).
`contactReason` → `reason` and `bookingNumber` → `order_number`, left out when
blank. The reason is now an optional free-text field (Q2) instead of the fixed
select; the schema uses the API's limits (name and reason 255, booking number
255, message 5000). The backend's success message is a toast (`useNotify`) and
the form clears; a backend 422 is a toast and keeps the input; other failures
stay inline. Removed: `contact.reasons.*`, `contact.sent`, and
`errors.contact.{reasonRequired,invalidReason,required}`. `api.mock.ts` is the
test double of the live `ContactApi` (failure rule: an email without "@" is a
422).

**Contact Us / Join Us API fraction C3 (2026-11-02), done (send blocked on the
backend):** The Join Us dialog is a real form (RHF + Zod, `joinUsSchema`): name
2–100, phone through the shared `phoneValueSchema` (every country kept, Q4; the
national number is sent), company name, email, and a company size. It posts to
`POST /join-us` through `joinUsApi.sendJoinRequest` on `publicServerHttp` with
`company_size_id` (Bruno's `size` is rejected) and `sendJoinRequestAction`.
Success is a toast and the dialog closes; a backend 422 is a toast and keeps
the dialog and the input; other failures are inline. The sizes come from the new
shared **`features/settings`** feature (`GET /settings`, guest-capable): `api.ts`
(server-only `settingsApi`, maps only the fields in use: `companySizes`),
`queries.ts` (`getSettings`, React `cache`, for server components),
`actions.ts` (`getSettingsAction`, for client components), and `index.ts`
(the action and the `AppSettings` / `CompanySize` types); other features read
the settings through it and add the fields they need to `AppSettings`. The size
select loads them when the dialog opens, with a loading status and an inline
error with retry. Every valid Join Us is an HTTP 500 on the backend today
(`JoinUsController.php` line 18), shown as the inline server error.

**Contact Us / Join Us API fraction C4 (2026-11-02), done:** The placeholder
`/contact` page is removed (and its sitemap entry); the nav already points to
the home Contact section (`/#contact`). T-Car's contact details come from
`GET /settings` through the settings feature: `AppSettings.contact` (email,
phone, Facebook / Instagram / X links; an unusable field is left out instead of
failing the settings) and `getContactSettings()` in `queries.ts`, which never
throws (it reports the error and returns no details). The root layout passes
them to the footer and the home page to the Contact section; React `cache`
reads `/settings` once per request. The Contact card and the footer show the
email (`mailto:`) and phone (`tel:`, left-to-right) as links and the social
icons with the API's URLs, hiding what the API does not send; the address stays
the translated text (the API has none). Removed: the hard-coded
`contact.{phoneValue,emailValue}` and `footer.{phoneValue,emailValue}`. The
contact form validates on change since C3; its test follows.
Backend pages: the app's `/terms`, `/privacy`, and `/why` pages (and their
sitemap entries and the `legalContent` / `terms` / `privacy` messages) are
removed; the backend's pages are used instead. `AppSettings.links` (`SiteLinks`:
`about_us_url`, `terms_url`, `privacy_policy_url`, already in the request's
language) comes with the contact details from `getSiteSettings()` (never
throws). The root layout passes them to the footer as props and, for client
components, to a Zustand store (`zustand` 5.0.15, the app's first store):
`SiteLinksSync` writes them into `useSiteLinksStore` in an effect, so only the
browser writes it and the module store on the server stays empty (never
shared between requests); `useSiteLinks()` reads them (settings index).
The footer links to terms and privacy and adds an "About us" quick link
(`footer.about`) to the about page; the register form's consent text links to
terms and privacy. All open in a new tab (the register dialog keeps its input).
An unknown link is hidden in the footer and plain text in the form. The nav's
"Why choose us" still scrolls to the home section, which stays.

**Settings API expansion, booking-type fraction (2026-11-02):** `AppSettings`
and `mapSettings` map the observed booking-type switches, price bounds (5–55),
and default map coordinates from `GET /settings`. Missing or invalid optional
values do not fail the settings read. The home rental tabs now hide types that
the settings disable; missing flags or a failed settings read keep all options
available. Direct `/cars` and `/cities/[slug]` searches for a disabled type call
`notFound()`. Price-filter UI wiring was tracked as the next fraction; map
coordinates are currently unused by the application.

**Settings API expansion, price-filter fraction (2026-11-02):** `/cars`,
`/cities/[slug]`, and the home filter drawer receive the server-read range from
`getSiteSettings()`. The 5–55 bounds apply to URL parsing and filtering, and the
range inputs show the shared SAR mark. A missing value or settings read failure
uses the observed 5–55 default.

**Settings API expansion, VIP data fraction (2026-11-26, branch
`feature/rewards-tiers`), done:** `GET /settings` now uses the
server HTTP client: guests send no bearer token, while signed-in customers send
their session token. The read uses `no-store` because the response can contain
customer-specific VIP data. `AppSettings` maps `is_vip`, `vip_packages`, and
`whatsapp_number`; absent or malformed flags default to false, and an unusable
number becomes null. TEST currently returns `false`, `null`, and `null`, so the
non-null package shape was subsequently supplied by product as a localized
string. The account banner and coupon flow are separate fractions. Settings
tests (11), typecheck, lint (one existing warning), production build, and guest
HTML smoke in both locales pass; the
account profile redirects guests to sign-in and an unknown car ID renders
`NEXT_NOT_FOUND`. Authenticated VIP response rendering remains unverified.

**Settings API DTO tolerance fraction (2026-11-26, branch `development`):**
Removed the endpoint's response-envelope, status-code, and company-size DTO
guards. The mapper now defaults missing settings data and company sizes, while
field-level mapping continues to omit unusable optional values. Focused settings
API tests pass; the full suite and production build were not run by request.

**App-wide API DTO tolerance fraction (2026-11-26, branch `development`,
prepared; commit pending):** Removed runtime response-envelope and DTO-shape guards from
feature API mappers, retaining field-specific sanitization and write/business
validation. Includes auth, account, bank accounts, car details, cars, cities,
home, notifications, orders, phone countries, rental search, and wallet;
points, referrals, and rewards already use tolerant field mappers. Focused API
tests pass (210 tests across 16 API test files); no full suite or build run.

**My Account VIP banner fraction (2026-11-26, branch `feature/rewards-tiers`,
commit `cb7bf07`), done:** The account sections read personalized VIP
settings on the server and show the reference banner above their navigation when
`is_vip` is true. The localized package name appears in the subtitle. A usable
`whatsapp_number` makes the whole banner a `wa.me` link without a prefilled
message; otherwise the banner remains informational. The Arabic element order
starts with the support icon on the right, followed by the text and the left
chevron; English mirrors it. Focused tests (16), typecheck, lint (one existing
warning), and production build pass. Guest account routes redirect to sign-in
in both locales, and an unknown car ID renders `NEXT_NOT_FOUND`. Signed-in
rendering still needs a TEST customer with `is_vip: true`.

**Phase 1 import-boundary remediation (2026-10-20):** The account shell now receives points data from its App Router section layout and imports the summary card through `features/points/index.ts`. The root layout now supplies the authenticated notifications count to the layout feature. `MapLocationModal` and `LocationData` now live in `shared/ui` and `shared/lib`, respectively, with every caller using that shared API. Rental search now consumes the cars feature only through its public index; that index no longer exposes the server-only `getOffices` read, which the home route imports directly. The initial lint audit is reduced from nine to two boundary errors; both remaining violations are in wallet's bank-account action dependency.

**Phone field replacement follow-up (2026-10-26), fraction 1:** Added the
client-safe phone/country value and pagination contracts plus a stateless,
searchable, cursor-paginated country service mock. The real country endpoint
remains a separate integration after its backend contract is approved.

**Auth API integration (branch `feature/auth-api`), fraction A0 (2026-10-27):**
Added `sonner` with one `<Toaster />` (`shared/ui/Toaster`) in the locale
layout, bottom on the inline-end side and above the mobile navigation, and the
`useNotify()` hook for backend success and validation messages, with
`common.success` / `errors.validation` fallbacks (doc 3 §6). No caller uses it
yet; the envelope-aware HTTP client is next (A1).

**Auth API integration, fraction A1 (2026-10-27):** `services/http/client.ts`
reads the backend envelope (`services/http/envelope.ts`): HTTP 401 and 5xx
decide by status, everything else by the body `code` (validation is HTTP 200
with `code: 422`). `AppError.serverMessage` and the `Result` /
`ActionResult` success `message` carry the backend text to the client for
toasts, and both HTTP clients send `Accept-Language` (doc 3 §6). Every
service is still on its mock; countries are next (A2).

**Auth API integration, fraction A2 (2026-10-27):** Phone countries are their
own feature, `features/phone-countries` (first feature to own its data access,
doc 1 §1.5 item 9): `api.ts` calls the public `GET /countries` from the
browser and maps it to `PhoneCountry`; `api.mock.ts` (moved from
`services/mocks`) is used by tests only. `LoginForm`, `EditPhoneModal`, and
`JoinUsForm` use `loadPhoneCountries`. The backend searches titles only, so a
calling-code search (how `PhoneField` finds the selected flag) is filtered
locally. `parsePhoneFieldValue` now knows all 9 API calling codes. A missing
flag uses `IMAGES.flagPlaceholder`.

**Auth API integration, fraction A3 (2026-10-27):** Auth data access moved
into the feature with no behavior change: `services/auth.api.ts` →
`features/auth/api.ts` and `services/mocks/auth.ts` →
`features/auth/api.mock.ts` (doc 1 §1.5 item 9). The app still signs in
through the mock until A4–A7 wire the endpoints. The account mock keeps its
own copy of the fixed OTP code, since `services` may not import a feature's
mock.

**Auth API integration, fraction A4 (2026-10-27):** OTP request and resend are
live (`POST /auth/request-otp`, `otp_type: login`) through
`publicServerHttp`, a server client without the session token.
`features/auth/api.ts` is `server-only`; verification and registration still
run on the mock (A5, A6). The login form keeps the calling code and the
national number apart (`PhoneFieldValue`); the schema normalizes the number
to digits without the trunk `0` and checks the backend's 8–15 digits.
`AuthModal` toasts the backend's success and validation messages and keeps
the form's input. The two stale `LoginForm` tests are updated to the
separated value and pass.

**Auth API integration, fraction A5 (2026-10-27):** OTP verification is live
(`POST /auth/verify-otp`). The backend creates the account and issues the
token at verification, so every verified number is signed in; the JWT holds
the token and `onboardingStep` (`register` / `location` / `completed`, with
`current_step: null` read from the name), and the browser session exposes
the step but never the token. `OtpSignInError` carries the whole `AppError`,
so a wrong code is toasted with the backend's message. The dialog flow moved
to `useAuthFlow` (one state per step); `AuthModal` only renders. Open until
A6: registration still signs in through the mock, and `register` sessions are
not yet kept out of the account pages; `location` counts as signed in until
the product decides (Auth-API.md Q2).
Also in A5: going back from the code (or "Edit number") returns to the
phone step with the number and country kept. The register form submits
again: its terms checkbox had been replaced by a consent sentence while the
schema still required `acceptTerms`; consent is now implied by continuing
(product decision) and the sentence is translated with its links. Message
fixes: `auth.otp.resendIn` had a `{seconds}` placeholder the form never
passed (English formatting error), `layout.location.locationIconAlt` was
missing, and the back buttons get their `backLabel` names. Vitest now
processes `next-intl`, so the `OtpForm` and `RegisterForm` tests load
again, and `messages.test.tsx` renders the three auth forms in both locales
and fails on any missing or broken message.

**Auth API integration, fraction A6 (2026-10-27):** Profile completion is live
(`POST /complete-profile` with the session's token through `serverHttp`);
every auth call now uses the API and `features/auth/api.mock.ts` is for tests
only. `completeProfileAction` replaces the mock registration and then updates
the session (name, email, step) with `updateSessionProfile()`, an
`unstable_update` that only the server can apply: browser updates through
`POST /api/auth/session` lack a per-process marker and are ignored. The form
also requires the backend's minimum age of 18 (`errors.auth.underAge`). A
session still on `register` is not signed in for the UI: the layout passes
`profilePending`, the header's button opens the dialog on the profile, and
the middleware sends `/account/*` to `?auth=register&next=…`.
The location step is live too (product decision, Auth-API.md Q2): after the
profile is saved the auth dialog closes and a separate success dialog shows;
closing it opens `MapLocationModal` ("Set your location"); confirming calls
`assignLocationAction` (`POST /assign-location`, region from the geocoder's
first-level area, or the address when it has none) and finishes sign-in.
Signing in with `location` left opens the map directly; closing the map skips
the step and keeps the session signed in. `LocationData` gains an optional
`region`, filled by `MapLocationModal`.

**Auth API integration, fraction A7 (2026-10-27):** Logout calls
`POST /logout` with the session token before clearing the NextAuth session.
A revoked token (401) is treated as success. Other backend failures are
reported and shown to the user while local sign-out still proceeds; successful
backend messages are toasted. Live token-revocation verification remains
pending: the TEST server's TLS handshake failed during the probe. Dead-token
handling elsewhere remains A8.

**Auth API integration, fraction A8 (2026-10-27):** A backend 401 now ends the
session everywhere (tokens do not expire and are revoked on logout and account
deletion, Auth-API.md Q4/Q5). In a Server Action, `serverHttp` clears the
session cookie (and its chunks) before returning `unauthorized`, and the page
re-renders signed out. Protected reads (profile, points, notifications,
bookings, booking details) go through `protectedRead`
(`services/http/session.ts`): `unauthorized` redirects to
`?auth=expired&proof=…&next=…`, where the middleware clears the cookie and
opens the sign-in dialog, which returns to `next`. The proof (an HMAC of the
session's backend token with `AUTH_SECRET`) locks the link to that session: a
crafted link loses its parameters and signs nobody out. The middleware sets
`next` in the `x-tcar-next` request header. Account reads are still mocks, so the live 401
path was checked with a temporary page that forces one.

**Auth API integration, fraction A11 (2026-10-27):** The session starts after
the register step, not at verification (product decision; replaces A6's
session at verification). `verifyOtpAction` calls the API itself: an existing
customer is signed in through the `grant` provider (`signInWithGrant`, which
only accepts a grant sealed with `AUTH_SECRET`, `features/auth/sealed-grant.ts`);
a new number's token waits in the encrypted, httpOnly pending-registration
cookie (`features/auth/registration.ts`, 30 minutes) and `/complete-profile`
sends it (`tokenServerHttp`). A saved profile clears the cookie and starts the
session. Closing the form or going back discards the registration; an expired
one returns to the phone with `errors.unauthorized`. `profilePending`, the
`?auth=register` redirect, and the dialog's `initialStep` are gone; a session
still on `register` from before is ended by the `jwt` callback.

**Guest location (2026-10-27):** A visitor without a session is asked for the
browser location once per browser (`GuestLocationRequest` in the root layout).
There is no IP fallback (product decision). On consent the coordinates, then
the address and region from the Geocoding REST API in the site's language
(`shared/lib/geocode.ts`, which now also holds `MapLocationModal`'s
`regionOf`), are kept in localStorage (`shared/lib/guest-location.ts`,
`readGuestLocation()`). A rejection is stored and not asked again; a timeout
is asked again next visit, and a failed lookup is retried without a prompt.
For a guest the header's `LocationPicker` shows the stored address (updated
when the lookup finishes, `subscribeGuestLocation`) and opens the map there; a
place the guest picks on the map replaces the stored location.
`POST /assign-location` needs a token (Auth-API.md §3.5), so nothing is sent
yet: the endpoints that need the guest's location send it once they exist.
localStorage is browser only, so a server read cannot use it; the client
passes it to the Server Action. The Maps key must allow the Geocoding API.

**Signed-in location (2026-11-15):** the guest location above is for guests
only. For a signed-in customer every public request, location URL, and map
starting point uses the account's saved location (`GET /profile`, read by the
root layout into the `features/location` store; `readCurrentLocation()`), never
the browser's; without a saved location nothing is sent and the backend uses
its default. Only the header picker saves (`POST /assign-location`, Auth-API.md
§3.5) besides the onboarding step; every other map (rental flows, daily and
monthly booking) is a one-time input that is not saved. `region` is always the
geocoder's Arabic name, sent unchanged, because the backend matches Arabic
regions only. Older entries below that mention the "saved browser location"
describe the guest case.

| Feature                            | Moved to `features/` |                                                   Data behind queries / api                                                   |                                                    Actions return `Result`                                                    | Remaining                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------- | :------------------: | :---------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wallet`, `bank-accounts`          |         Yes          | Yes: live API (wallet W0–W9, bank accounts B0–B7); reads through `queries.ts` / Server Actions, writes through Server Actions |                                                              Yes                                                              | Fractions 1–3 complete: wallet and bank-account form, confirmation, and result states use shared dialogs. User-scoped reads and writes are on the live API (docs/api/wallet-api.md, docs/api/bank-accounts-api.md); left: the backend follow-ups listed there. Form validation fractions 4–5 add RHF + Zod amount and bank-account rules, re-parsed by the actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `my-bookings`                      |         Yes          |                                                              Yes                                                              |                                                     Yes (Server Actions)                                                      | Fraction 4 complete: extend, cancel, review, and result dialogs use shared Dialog primitives. Form-validation fraction 8 adds RHF + Zod to review, extend, and edit. Data and actions now live in `orders` (booking API O1). Left: `router.refresh()` after an action once the API keeps state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `car-details`, `booking`           |         Yes          |                                                              Yes                                                              |                                                        Yes (checkout)                                                         | Fraction 5 complete: daily booking, confirmation, payment, and booking result dialogs use shared primitives. Booking data and the checkout action now live in `orders` (booking API O1). Left: keep a failed edit request open inside `BookingDailyModal` and migrate remaining booking-flow details                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `orders` (booking data)            |         Yes          |          List (E6) and details (E7): live API; writes: mock until their fraction; reads through `orders/queries.ts`           |                                                     Yes (Server Actions)                                                      | Booking API O1–O7 (`docs/api/booking-api.md`): owns every booking read and write for `booking` and `my-bookings`. The active/past list reads the live paginated `GET /booking`; booking details read `GET /booking/{id}`, including the API price rows, locations, terms, and action rules; checkout step 1 reads live availability and step 2 creates the live draft and renders its confirmation data; the card labels monthly prices "/ month" and asks a customer without a driving license to upload one before booking. Checkout step 3 reads E3 (methods, wallet balance) and pays with E5: the wallet alone, one method, or both; a gateway opens in a new tab watched by the shared `usePaymentWindow`. Cancel reads E8 with `is_quote=1`, confirms with `is_quote=0`, refreshes the details page, and shows the backend success message in its result dialog; its confirmed-cancellation response is validated separately because it omits the detail-only `branch` field. API 422s keep the dialog open. Left: O8–O12 (O9a in progress) Coupon code and discount are mapped from the order DTO; E4 applies a coupon to the draft, updates server-priced totals in confirmation and payment, shows the field above price details, and sends the applied `code` with E5 payment. |
| `cars`, `cities`                   |         Yes          |                                                              Yes                                                              |                                                              n/a                                                              | Fraction 6 complete: the same `CarFilters` surface serves the hero drawer, `/cars`, and city listings. It preserves the hero's selected URL filters when navigating to `/cars`; `/cars` and each city listing keep independent, URL-backed state on their own routes. City listings use the same office-grouped `CarOfficeRow` swipers as `/cars`. City API integration ([cities API](api/cities-api.md)) is complete through C7: city pages route by id; after hydration their first city-car request reads the saved guest location, shows row skeletons, and sends `region`, `latitude`, and `longitude` only as a complete tuple. `/city-cars` currently requests one company per page. The city filter uses live brand, type, service, and company lookups, sending indexed ID arrays through the browser proxy. A city car with its per-car `availability` opens the shared booking and delivery flow, then its details with the selected context; swipes do not open that flow. On `/cars` reached through the rental tabs flow (a complete `type` + choice + location in the URL, `readRentalContext` in `rental-search/model.ts`), a car that offers that booking and delivery type opens its details directly with the same context instead of running the flow again; a car that does not offer it still opens the flow. Remaining follow-ups: integrate the `/cars` and home filter surfaces with their own real listing contracts, and confirm TEST's zero car-price records with the backend. |
| `home`, `rental-search`            |         Yes          |                                                  Yes (FAQs, search options)                                                   |                                               Yes (Server Action: contact form)                                               | Fraction 7 complete: pickup type, branch, airport, station, map, and country dialogs use shared `Dialog`. FAQ content comes from public `GET /faqs`; the Hero, partners, support, apps, contacts, join-us, and footer copy come from localized public `GET /home` through `features/home/queries.ts`; the partner logos come from public `GET /partners` (replacing the cars-mock offices); the Why Us copy and background come from `GET /home` (`data.why_us`) and its cards from public `GET /why-us`. Contact details still come from `/settings`; FAQ entries and car/city lists keep their dedicated sources.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `auth`                             |         Yes          |                                                Live API (NextAuth + `authApi`)                                                |                                                     Yes (Server Actions)                                                      | Live API, A0–A8 and A11 ([Auth-API.md](api/Auth-API.md) §5): OTP request and verification, profile completion, location, and logout call the backend; the session starts after the register step; the mock (`features/auth/api.mock.ts`) is for tests only. The forms use RHF + Zod with server re-parse. A rejected token (401) clears the session and reopens sign-in with `next`. Left: verify logout revocation live (the TEST server's TLS handshake failed); the dead-token redirect on account pages is verified with a forced 401 only, because account reads are still mocks; open backend questions Q1, Q3, Q6, Q7, Q9–Q11 (HTTP status for errors, `current_step: null`, field errors, untranslated keys, OTP limits, countries, phone normalization) and the backend record of terms consent (Q8)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `account` (profile, notifications) |         Yes          |                                               Yes (scoped to the session user)                                                | Yes (Server Actions: save, phone change send and verify, license upload, delete, notification read/delete/token registration) | Profile reads, edits, and phone OTP requests use the live API; phone verification is unavailable until P5, and license and delete writes remain mocked. The profile tab composes separate profile, phone, license, and deletion flows with shared pending-action coordination. Routes per section with a shared layout and `AccountNav`; the loyalty points summary is shown in the account layout and `/account/points` owns the points history view. Notifications now own their live API in `features/notifications`: typed `GET /notifications` and `/notifications/unread-count`, read/read-all/delete/delete-all actions, and `POST /firebase-token`. The server layout reads only the lightweight count for the header badge. The browser registers the Firebase service worker, stores its web FCM token after permission, and refreshes on foreground messages; background delivery needs Firebase's web-push/VAPID configuration in the deployed project. Common success/failure results now use `shared/ui/Dialog`. Profile save and change/verify phone use RHF + Zod (`validation.ts`) with the schemas re-parsed in the actions (doc 9 fraction 2). License upload uses RHF + Zod (doc 9 fraction 3); left: opening the license details is still a TODO, and remaining dialogs                                                                                                                                                                                                                |
| `layout`                           |         Yes          |                                                              n/a                                                              |                                                              n/a                                                              | The header shell and footer render on the server; mobile navigation uses a fixed bottom bar for account, bookings, rewards, and More (Figma account, booking, and gift icons); More opens an accessible modal side drawer with header links and language control; NAV_LINKS marks the current home-page hash with aria-current. The user menu uses `Menu`. Left: trimming the client messages (doc 2 step 7), the language switcher on `Menu`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `settings` (VIP data)              |         Yes          | Yes: `GET /settings` sends the token when signed in and maps the VIP fields |                                                              n/a                                                              | Data fraction done (5f4e944); the account banner uses the personalized package name and WhatsApp number when `is_vip` is true. |
| Feature API response handling      |         Yes          | Feature API mappers use declared response types without runtime envelope or DTO-shape guards |                                                              n/a                                                              | Prepared as one app-wide fraction on `development`; focused API tests pass (210 tests across 16 API test files). Field-specific sanitization and write/business validation remain. |
| `rewards` (tier details)           |         Yes          | Yes: tier detail data through `features/rewards/queries.ts` |                                                              n/a                                                              | Earning guidance is in a dialog opened from the bottom of every tier detail page; this UI fraction is done. Opening a `booking_closed` notification (toast "Open", system-notification tap, or a notifications row) shows `BookingRewardDialog` once per booking with E13 points (R11): `useNotificationRouter` asks `bookingRewardStore`, and `BookingRewardHost` in the root layout reads `getBookingRewardAction` (also for 0 points; no dialog for 404 or a failure) and remembers shown bookings in `localStorage` (`tcar.bookingRewardShown`). `booking_closed_with_refund` does not show it. Live E7 feature perks use `key` and `title`; any backend `code` is ignored (2026-11-26 follow-up, awaiting commit). |

**Rewards API (branch `feature/rewards-api`), fraction R0 (2026-11-25), done:**
The referral, points, tier (package), and discount-card endpoints are probed on
TEST and recorded in [rewards-api.md](api/rewards-api.md) with the integration
fractions R1–R12. TEST was seeded from the design through the admin dashboard
(four packages, four discount cards, a 500-point referral reward). Product
decisions: tiers become fully dynamic API packages (routes by package id), and
the referral code at sign-up and the booking-complete points are in scope.
`replace-points` (a GET that spends points) was not called. No code changed;
every rewards, points, and referrals read still uses its mock.

**Rewards API, fraction R1 (2026-11-25), done:** The points, referrals, and
rewards APIs and their mocks moved from `services/` into their features
(`features/<x>/api.ts`, `features/<x>/api.mock.ts`) with no behavior change;
every read and the redemption still use the mocks. `services/` now holds only
`http/` and the cars API with its mocks.

**Rewards API, fraction R2 (2026-11-25), done:** The referral program reads
live `GET /referal-info` through `serverHttp`, validating the code and reward
before mapping them to `ReferralProgram`. Referral history and code checks
remain mocked for R3 and R4. Typecheck, lint, tests, and build pass; the
referrals page shows the live code and reward in `ar` and `en`.

**Rewards API, fraction R3 (2026-11-25), done:** Referral history reads
`GET /referal-rewords` with the first page on the server and later pages through
a Server Action and `InfiniteList`. The API supplies the invite and completed
counts and total points. Typecheck, lint, tests, and build pass; the history
page lists the live TEST invites in `ar` and `en`.

**Rewards API, fraction R4 (2026-11-25), done:** Sign-up checks an invite code
through the public `POST /auth/verify-referal-code` without a session token.
Invalid codes show the existing invalid state; a valid code with no referrer
name shows a dedicated hint and banner. The profile submit sends the checked
code as optional `referal_code` to `POST /complete-profile`. Typecheck, lint,
tests, and build pass; on `next start` the code check returns valid for the
live code and invalid for unknown or malformed codes. Whether `/complete-profile`
re-validates the code is open (backend ask B11).

**Rewards API, referral terms (2026-11-29), done:** The invite reward terms
dialog reads `GET /referal-reword-condition` (`data.content`, HTML) through
`serverHttp`, sanitized on the server with `sanitizeBackendHtml`, and renders
it with `HtmlContent`. When the content is empty the dialog keeps the static
`termsDialog.items` list. Typecheck, lint, tests, and build pass.

**Rewards API, fraction R5 (2026-11-25), done:** The points page reads live
`GET /points` with an API filter and ten-item pages. The URL selects all,
earned, or used activity; later pages load on scroll. Transaction titles come
from the API, and the account shell reads balances from the same endpoint with
`per_page=1`. The mapper treats offset-free dates as Riyadh time (backend ask
B12). Typecheck, lint (one existing warning), all 1,103 tests, and the
production build pass. On `next start`, unauthenticated requests for all three
filters in `ar` and `en` redirect to sign-in with the filter preserved. A
signed-in HTML check remains open because no authenticated session was available.

**Rewards API, fraction R6 (2026-11-25, branch `feature/rewards-tiers`),
done in `43ca0d7`:** The rewards model and mock now use API-shaped packages:
string IDs, backend-owned names and icon URLs, three colours, start/end points,
and perks keyed by the API. Tier badges and heroes use the package icon and
colour gradient; perk icons come from the key with a fallback for new keys.
Tier links use `/account/rewards/tiers/[id]`, and the tier navigation and road
allow more than four packages. Perk descriptions were removed because E6–E8 do
not supply them. The rewards API remains on the mock until R7. Typecheck, lint
(one existing warning), and 49 focused tests pass, including an arbitrary fifth
package and an unknown-id `NEXT_NOT_FOUND` route test. The production build and
`next start` smoke check were skipped at the user's direction after a stale
`.next` cache blocked page-data collection; a full test suite is reserved for
before merge.

**Rewards API, fraction R7 (2026-11-25, branch `feature/rewards-tiers`),
done in `f631352`:** The rewards overview reads only `GET /packages/current`:
its full `current_package` supplies the hero and perks, while `other_packages`
supplies the tier road. TEST includes the current tier in `other_packages`, so
the mapper deduplicates it; a missing colour triplet uses a neutral badge
gradient. The account section layout no longer makes an unused `/points`
summary request; points history still reads `/points` on its own page. The
all-tiers page reads E6 `/packages` plus E7 balances, and the
detail page also reads E8 `/packages/{id}` (`404` → `notFound()`). The existing
rule still shows the first tier as current below its start points. Cards,
catalog, and redemption stay on their mocks for R8–R10. Typecheck, lint (one
existing warning), and 65 rewards-focused tests pass, including API-shaped
colours driving both gradients. A live TEST probe confirmed E6, E7, E8, and
E8's 404 in `ar` and `en`; TEST package thresholds have changed since the
design seed (backend/product ask B13).
Production build and signed-in route smoke remain pending after the user's
instruction to skip the build while the `.next` cache issue is unresolved.
R7 follow-up (2026-11-26, awaiting commit approval): live E7 features can omit
`code`; the rewards perk model now uses only `key` and `title`. The shared
package guard ignores any API feature `code` across rewards home, all-tiers
summary, and tier details.

**Rewards API, fraction R8 (2026-11-25, branch `feature/rewards-tiers`),
done in `df1cffe`:** The catalog reads E9 `GET /discount-cards` for its
four cards and redeemable balance in one request. IDs, discount values, point
costs, and the per-card `can_replace` flag come from the API (the flag controls
the redeem button); the documented 90-day validity remains fixed.
The TEST response has four cards costing 1,000–6,000 points and a zero balance,
so none is redeemable for that customer. My cards and redemption remain on
  their mocks for R9–R10. Typecheck, lint (one existing warning), and 68
rewards-focused tests pass. Production build and signed-in route smoke remain
pending under the user's skip-build instruction; the full suite is reserved
for before merge.

Rewards API fraction R10 (in progress, 2026-11-26): the catalog confirmation
loads the redemption quote and submits redemption through a Server Action;
validation errors keep the dialog open. Points and referrals pagination now
expect the top-level shape described in the backend response to B2. Typecheck,
lint (one existing warning), 180 focused tests, and production build pass.
Unauthenticated catalog, points, and referral-history routes redirect to sign-in
in both locales. Signed-in route smoke and live redemption remain pending; the
POST redemption and revised pagination contracts still require live verification.

Rewards API fraction R11: the booking-completion points dialog has been prepared
as an isolated design from the supplied reference. It is not connected to a
route or API; integration is deferred at the user's request. Typecheck, lint
(one existing warning), two dialog tests, and production build pass. The
unauthenticated booking route redirects to sign-in in both locales.

Rewards API fraction R12: the rewards, points, and referrals production APIs
already use their live implementations. A source audit found no production
imports of their mocks; the rewards mock remains referenced by its tests and
the points and referrals mocks have no callers. Signed-in route smoke remains
open, as does the separate R11 integration. Typecheck, lint (one existing
warning), all 1,143 tests, and production build pass; unauthenticated affected
routes redirect to sign-in in both locales.

Rewards API DTO tolerance (one fraction, 2026-11-26, branch `development`,
awaiting commit approval): referral, points, and rewards reads map the fields
their screens use without rejecting a whole response for missing or changed DTO
fields. Lists, counts, dates, icons, and pagination receive safe fallbacks.
Unknown catalog costs disable redemption; a quote without a positive cost or a
redemption without an issued card still returns an error rather than presenting
a misleading successful purchase. Transport errors, including 401 and backend
validation, retain their existing handling. Typecheck, lint (one pre-existing
booking-modal warning), all 1,158 tests, and production build pass. On
`next start`, unauthenticated referral, points, rewards, cards, catalog, and tier
routes redirect to sign-in with `next` preserved in both locales. Signed-in
HTML and an unknown tier's `NEXT_NOT_FOUND` remain untested without a session;
the existing API test covers a backend 404 for an unknown tier.

**Rewards API, fraction R9 (2026-11-25, branch `feature/rewards-tiers`),
implementation ready:** My Cards reads E10 `GET /my-discount-cards` with a
server filter and page size 10; the filter is kept in the URL and later pages
load through a Server Action and `InfiniteList`. The page obtains the
redeemable balance from E9, since E10 does not include it. The E10 mapper
validates card states, dates, and top-level pagination. TEST returned an empty
list for all, active, used, and expired filters. The populated card shape is
still based on Bruno because that account has no redeemed cards. The same
fraction corrected R8: a fresh E9 response carries `can_replace` per card, and
that backend flag now decides whether each catalog card can be redeemed.
Typecheck, lint (one existing warning), and 74 rewards-focused tests pass.
Production build and signed-in route smoke remain pending under the user's
skip-build instruction.

Notifications API integration (2026-11-12): `features/notifications` now owns
the live paginated `GET /notifications` read and uses `InfiniteList` for later
pages. Its Server Actions cover read/read-all, delete/delete-all, and browser
FCM token registration; the header uses only `GET /notifications/unread-count`.
The shared account heading now reflects the active section; the notifications
section keeps only its existing read-all action above the list, without a
duplicated title or back button.
Notification taps are classified by a client-safe router: booking lifecycle
actions open their order, payment-required actions add `?focus=payment`, wallet
and refund actions open the wallet, and malformed/unknown payloads fall back to
the notifications page. The same router is used by list rows and Firebase
service-worker clicks (open, background, and cold-start paths).

Car-details API fractions D1-D7 are complete (`docs/api/car-details-api.md`).
The backend now requires `booking_type` and `delivery_type`, so `/cars/{id}`
without them (sitemap, shared links) requests `daily` / `from_branch`
(`withDefaultRentalContext`, an interim exception to rule R3). Open backend
requests: make both optional (then remove the default), and confirm the
station-ID validation (G3). Its warranties and policies now use the shared,
server-sanitized `shared/ui/HtmlContent` renderer introduced in booking O3.

Booking API (`docs/api/booking-api.md`): O0 done 2026-11-08 (all 16 user
booking endpoints probed on TEST; one unpaid draft, 226, created). O1 is done:
`features/orders` now owns all booking data access, actions, queries, and data
models. O2 is done: the active and past tabs read `GET /booking` from the live
API, map its 11 statuses strictly, and load later pages through `InfiniteList`.
The app does not show active/past count badges. O3 is done:
booking details read live E7 data, strictly map the order, sanitize terms on
the server, and render the API's price rows and action availability. On 2026-11-09 the user
removed the draft concept (no `isDraft`; status and the `canX` rules decide),
kept a body 404 and a body 422 (another customer's booking) on the details
read as the not-found page, and the
response `delivery_type` accepts any string (`from_location` is ignored). Action-menu policy (2026-11-11): `coming` shows cancel and modification; `current` and `late` show extension; `complete` shows no action menu. O4
daily availability is done: the daily and monthly date flows load live E1
slots, handle empty/error states, and block booking without a usable location.
O5 is done (2026-11-10): E2 draft creation and API-backed confirmation are
wired; the confirmation renders the draft's prices, locations, terms, and
selected add-ons; monthly prices are labelled per month; and a signed-in
customer without a driving license gets the license upload dialog before the
dates step. O6 is done (2026-11-10): the payment sheet reads E3 and pays with
E5 (wallet alone when the balance covers `final_price`, a method alone, or
both); a gateway payment opens in a new tab watched by `usePaymentWindow`,
now in `shared/hooks` and also used by the wallet top-up. O7 (cancel) is done; O8 (extend) and O10 (modification request) are in progress. O9a is also in progress: monthly
context now selects the feature-owned monthly modal and sends E1 `count`; its
draft and payment wiring remains behind O5/O6. The remaining plan integrates
checkout, cancel, extend, and rate (O4–O12).
Coupon work (2026-11-26, branch `feature/rewards-tiers`), awaiting commit
approval: P5 is reopened. The read fraction retains `coupon_code` and
`coupon_discount` from the live order DTO. The E4 write and confirmation UI
fraction applies a code to an unpaid draft, maps the returned pricing fields,
shows an applied state until the code is edited, and updates the confirmation
and payment amounts. TEST draft 405 confirmed
E4 success; its response omits `branch`, so the existing draft retains its
other details. E5 sends the applied coupon as multipart `code`. These fractions require separate commits.
Airport and station flow follow-up (2026-11-10): choosing the pickup point now
opens the matching car results without a customer-map step; the car-details
read omits a stale customer location so the backend selects the airport or
station branch, while "Book now" still requires that a branch was returned.
The grouped `/cars-listing` and `/company-cars` reads now forward the selected
flow type as `booking_type`. The car-details read always sends `region`,
`latitude`, and `longitude` when a complete location is available. Airport and
station use `delivery_type=from_airport` / `from_station`; their location comes
from the saved browser location, and when local storage has no usable location,
all location parameters are omitted.
The user answered Q1–Q6, Q9, Q11 and P1–P6, P8 on 2026-11-08 (§8.1: all
booking types, no points, wallet with or without one method; coupons reopened 2026-11-26). Open
items are listed in §8.2 / §8.3 with the fraction that settles each. Booking
writes and checkout reads still run on the mock in
`features/orders/api.mock.ts` until their named fractions.

Other feature `*.api.ts` files remain backed by mocks; auth and phone countries
use the live API, and their mocks (`features/<x>/api.mock.ts`) are for tests
only.
Mock rules that make failures reproducible (top-ups over 10,000, extensions over
30 days, and so on) are documented in each `services/mocks/*.ts`; the account
mock keeps its own OTP code `1234` for the phone change.

**Referrals fraction R1 (2026-11-23, branch `feature/referrals`), done:** New
`features/referrals` and the `/account/referrals` section ("Invite a friend",
Figma section 10 adapted for the web): invite code with copy, a share dialog
(WhatsApp link, copy message, and the Web Share sheet where the browser has
one), the three reward steps, and the terms dialog. Data is read through
`features/referrals/queries.ts` from `services/referrals.api.ts`, still on its
stateless mock (failure rule: user id `referrals-failure`); no backend endpoint
exists yet. A failed load shows the design's card (Figma `Ref/NetworkError`):
the new `shared/ui/StateCard` (line icon from `STATE_ICONS`, title, help text,
action below the card) through `SectionLoadError` in the account sections'
private `_components`. Production hides server error details from the
browser, so it always shows the design's "check your connection and try again"
copy, with a retry.

**Referrals fraction R2 (2026-11-23), done:** "My invites" at
`/account/referrals/history` (Figma `referrals/history` and `history-empty`):
the points earned from invites, invited/completed counts, and each friend's
join date, first booking, and reward status, as columns on desktop and labelled
cards on mobile; the empty state (`StateCard`, gift icon) links back to
inviting, and a failed load has its own `error.tsx`. Read through
`getReferralHistory()` on the same mock (`referrals-empty` user id returns no
invites). Next: R3, the invite code at sign-up and the `?ref=` invite link;
the UI is built now, and the code is sent once `/complete-profile` accepts it.

**Points history redesign P1 (2026-11-23), done:** `/account/points` follows
Figma `rewards/points-history` (node 7717:29113), on `feature/referrals` by
decision: three balances (tier points, available to redeem, last redemption),
a segmented All / Earned / Used filter (Used includes expired points), the three
newest movements under "Latest activity" and the rest by month, and a source
title per movement (booking balance, invite, discount-card redemption,
expiry); booking and invite rows link to the booking and the invite history.
Times and month groups use Saudi time (`POINTS_TIME_ZONE`). Empty filters and
a failed load use `StateCard`. The points model changed (`PointsSummary` lost
`expiresAt`, gained `tierPoints` and `lastRedemption`; each transaction has a
`source`); still on the mock. `POINTS_ICONS.earned/spent/expired` are no
longer used.

**Rewards fraction RW1 (2026-11-23, branch `feature/rewards`), done:** New `features/rewards` and the `/account/rewards` overview
adapt Figma `rewards/overview` for the account web layout: current tier and
progress, separate redeemable balance, quick actions, the four-stop tier road,
conversion banner, current-tier perks, and the points note. Reads go through
`features/rewards/queries.ts` and `services/rewards.api.ts`, still on the
stateless localized mock (failure rule: user id `rewards-failure`); no backend
contract or endpoint was chosen. The mock takes the balances from the points
mock (same customer) and localizes perks itself, so the interface has no locale
(the real API reads `Accept-Language`). Tier rules sit in one
`rewardsOverview()` (sorted tiers, reached/current/locked, progress against the
next threshold, road position); below the first threshold the customer shows as
Bronze (product to confirm). The road car marker sits midway between the current
and next package, and the active bar ends at the car. Rewards is a direct mobile
bottom-navigation destination; the bar uses the Figma account, bookings, and gift
icons. The hero gradient is per tier:
Figma's copper for bronze and silver, its gold for gold; diamond's blue is our
own pick (no design).
Links to `/account/rewards/{catalog,cards}` are implemented by RW3 and RW4.
RW5 added redemption. Move points history under
`/account/rewards/history`, and add the
booking-complete points screen, in later fractions.

**Account page titles (2026-11-23), done:** the account header (`AccountPageTitle`)
shows a sub-page's own title instead of the section or "My account": "Points
history" on `/account/points` and "My invites" on `/account/referrals/history`.
Those pages dropped their duplicate h2, and their group headings moved up to h2.

**Rewards fraction RW2 (2026-11-24, branch `feature/rewards`), done:**
`/account/rewards/tiers` shows all four tier states and links to the merged
detail/perks page at `/account/rewards/tiers/[tier]` (Figma screens 03 and 04
are tabs on one web page). Perks follow the product owner's list rather than
Figma's mixed screens; Bronze has a welcome perk. Perks have localized title,
optional description, and icon data in the stateless rewards mock. Silver
cashback and Gold delivery descriptions use the owner's "every four bookings,
the fifth…" rule. Diamond descriptions are our own because Figma has none. The
earning rules are static localized copy pending an API contract. The
`AccountPageTitle`
names `/account/rewards/tiers` and `/account/rewards/tiers/[tier]` from their
own route titles.

**Rewards tier earning dialog fraction (2026-11-26, branch
`feature/rewards-tiers`), done:** The static
"How to earn points?" rows moved from the locked-tier page into a shared
dialog. Its underlined info trigger sits at the bottom of every tier detail
page, regardless of whether the tier is reached, current, or locked. The
dialog uses the existing three localized `PerkRow` designs and closes by
Escape, close button, or backdrop. Focused tier tests, typecheck, lint (one
existing warning), production build, and signed-out route smoke pass; a
signed-in visual check remains open.

**Rewards earning values from settings (2026-11-26, branch `development`),
awaiting commit approval:** `GET /settings` now maps `points_to_currency`,
`referal_reword_value`, and `rate_reword_point` into `AppSettings.rewards`
(`pointsToCurrency`, `referralRewardPoints`, `rateRewardPoints`), defaulting to
1/500/50 when a value is missing or not a positive integer. The "How to earn
points?" dialog on every tier detail page and the invite hero, steps, and terms
dialog on `/account/referrals` read those values instead of hardcoded points.
Focused tests, typecheck, and lint (one pre-existing booking-modal warning)
pass; build and route smoke are pending.

**Rewards fraction RW3 (2026-11-24, branch `feature/rewards`), done:**
`/account/rewards/cards` shows the points balance, history link, and discount
tickets filtered by All / Active / Used / Expired. Only active cards allow copying
their code. A stateless `getCards` mock returns the three Figma card states and
the same balance as points; `features/rewards/queries.ts` keeps the read on the
server. The clipboard hook is shared with referrals. The My cards screenshot
captured earlier was used because the Figma MCP reached its Starter-plan call
limit; a fresh high-fidelity design context and signed-in visual check are still
pending. RW5 added redemption (see below).

**Rewards fraction RW4 (2026-11-24, branch `feature/rewards`), UI implemented:**
`/account/rewards/catalog` lists the 50, 100 and 200 SAR discount cards for
1,000, 1,900 and 3,800 points. The read-only page uses the same points balance
as the overview and My cards; cards over that balance are visibly unavailable.
The discount amount uses the existing SAR icon in the card art and title.
The plus markers became the redeem action in RW5. The catalog comes from the
stateless rewards mock via `services/rewards.api.ts` and a protected server
query. The saved catalog screenshot was used because Figma's Starter-plan MCP
call limit still prevents fresh design context; signed-in visual comparison
remains open. RW5 added a fourth, unaffordable 300 SAR card to the mock.

**Rewards fraction RW5 (2026-11-24, branch `feature/rewards`), done:** the
plus on an affordable catalog card opens the confirmation (Figma
`rewards/redemption-confirmation-sheet`, the shared `Dialog` as a bottom
sheet): card preview with the item's validity, balance before, cost and
balance after, the tier-points note, Confirm and Cancel; unaffordable cards
stay disabled (`canAffordReward`). Confirm calls `redeemRewardAction(itemId)`
(only the id crosses; cost, balances and the card come from the server), which
returns an `ActionResult` via `toActionResult`; the client uses
`fromActionResult` and `useErrorMessage()`. A failure keeps the dialog open
with the error (`errors.rewards.cardUnavailable`, `insufficientPoints`,
`unavailable`); Escape, backdrop and Cancel are ignored while pending, and a
double click sends one request. Success closes the confirmation and opens a
success dialog over the catalog (Figma `rewards/redemption-success`, user
decision: a modal, not a page): X close (back to the catalog), CSS burst, the
new card with its code, the balance after and the unchanged tier, and links to
`/account/rewards/cards` and `/account/rewards`; `router.refresh()` re-reads
server data, and focus returns to the card's plus button. One `RewardTicket`
serves My cards, the confirmation (`variant="preview"`: no code, validity
text) and the success dialog, with the SAR icon in the title and stub.
`RewardCatalogItem` gained `validityDays`, `RewardRedemption` carries `tierId`.
The mock `redeem` is stateless: it validates the item and the balance and
returns a new card, but stores nothing, so a reload shows the old balance and
the new card is not in My cards. Failure rules: user id `rewards-failure`
(every read and `redeem`), item id `discount-failure` (`redeem` always fails
with a network error; not listed, tests only), and the listed 300 SAR card for
6,000 points, above the 4,000 mock balance, so the catalog always shows a
disabled card and `redeem` answers it with `rewards.insufficientPoints`.
Follow-up: a real redeem endpoint that persists the card and the balance
together.

**Referrals fraction R3 (2026-11-23), UI done; API connected in rewards R4:** the sign-up
profile has an optional invite code field (`ReferralCodeField`, Figma
`Auth/Referral-*`): empty, entered, checking, valid (names the friend; "Change
code"), invalid, and no-connection states, plus "Continue without an invite
code". A typed code must be checked or dropped before the account is created.
An invite link (`/<locale>?auth=login&ref=CODE`, now in the share message)
opens sign-in with the code checked and filled in, and a valid code shows
"Invite from … · Your code is ready" on the phone and OTP steps. The code lives
in `features/referrals/referralCodeStore.ts` (Zustand, browser only) and is
checked by `checkReferralCodeAction` → `referralsApi.checkCode` (live since
rewards R4). A checked valid code is sent as `referal_code` to
`/complete-profile` since rewards R4 (Auth-API.md Q12).

### What remains

- Form validation ([doc 9](09-form-validation.md)), 8 of 8 fractions done, one
  commit each: (1) ✅ auth sign-in and registration; (2) ✅ profile save and
  change/verify phone; (3) license upload, complete (JPG/JPEG/PNG, 15 MB); (4) wallet top-up / withdrawal, complete; (5) bank-account add / edit, complete; (6) contact message, complete (RHF + Zod with server re-parse); (7) daily booking and checkout terms / payment, complete; (8) booking
  review, extend, and edit, complete. Join-us stays blocked until it has a write contract.
- Form validation fraction 1 (auth):
  Registration shows localized messages for names shorter than 2 characters or longer than 100 characters.
  `zod` 4 and `@hookform/resolvers` 5 added; `features/auth/validation.ts` holds
  the phone, OTP, and registration schemas (messages are `errors.auth.*` keys,
  five new in both locales); the login, OTP, and registration forms use React
  Hook Form + `zodResolver` (`mode: 'onBlur'`, `reValidateMode: 'onChange'`,
  `noValidate`, Enter submits); `requestOtpAction`, `verifyOtpAction`, and
  `registerAction` parse the same schemas before calling the service and return
  `ActionResult` field errors (`shared/lib/validation/common.ts`: `toValidationError`,
  and `applyFieldErrors` for RHF `setError`); provider codes `auth.invalidCode` /
  `auth.invalidPhone` / `auth.nameRequired` now carry their field. A failed
  submit keeps the dialog step and its values. **Shared form controls are the
  standard for every migrated form:** `FormInput`, `FormSelect`, `FormTextarea`,
  the new `FormCheckbox`, `PhoneField`, and `OtpInput` take an already
  translated `error`, render it, and link it with `aria-invalid` /
  `aria-describedby`; the Form components forward `ref` (for `register`) and
  announce `required` as `aria-required` with an `aria-hidden` asterisk (native
  `required` is not passed, so the contact and join-us forms keep their current
  submit behavior until their own fractions). The three submit buttons use the
  shared `Button` (`size="lg"`, `loading` gives the spinner, `disabled`, and
  `aria-busy`); the auth-only `.auth_btn--whatsapp` and register `.auth_btn`
  rules are gone, and the WhatsApp icon chip keeps its own rule. The step-back
  arrows stay native: `BackButton` calls `router.back()`, not a dialog step.
  The registration terms checkbox is
  checked by the action only; the auth contract has no field for it.
  Assumptions to confirm (doc 9 §9.4): phone is 8–15 digits, any country, sent
  as entered (no canonical format); birth date is a real date not in the
  future (no minimum age); no name/email length limits.
- Form validation fraction 2 (profile and phone, branch
  `refactor/form-validation-profile`): `isPhoneNumber` and `isPastIsoDate` moved
  to `shared/lib/validation/common.ts` (a second feature needed them, doc 9 §9.1) and
  auth imports them; `features/account/validation.ts` holds the profile, phone,
  and code schemas with `errors.account.*` keys (six new in both locales).
  `saveProfileAction`, `sendPhoneCodeAction`, and `verifyPhoneAction` check the
  session, then parse their input; profile save takes only `fullName`, `email`,
  and `birthDate` and merges them into the stored profile, so the phone and
  license status stay server-managed. `ProfileTab` uses RHF with `FormInput`
  (new optional decorative `icon`, used for the calendar) and a submit `Button`;
  its form closes before the dialogs, because React submit events bubble
  through portals, and uses `display: contents` so the panel layout is
  unchanged. A failed save maps field errors (e.g. `account.profileRejected` on
  the email) and keeps the input; a successful save resets the form to the
  saved values. `EditPhoneModal` and `VerifyPhoneModal` use RHF with
  `PhoneField` / `OtpInput` `error` props and `Button`; their handlers resolve
  with the error, so the three error states in `ProfileTab` are gone. The phone
  input now has a localized accessible name. Removed as dead: the account
  `.form_field`, `.input_wrapper`, `.save_btn` rules and the `.auth_btn` rules
  in `auth.scss`. `%auth_btn` stays only for `.license_modal .primary_btn` until
  fraction 3. Design follow-up (same fraction, checked in headless Chrome, en
  and ar, desktop and 390 px): the change-phone and verify dialogs use the
  auth dialog layout (`auth_modal_wrapper` / `auth_modal`, `login_form` and
  `otp_form` with the back arrow, the number inside the sentence in `<bdi>`,
  centered digits, the resend row), so the buttons get the auth spacing; the
  old `phone_modal` / `verify_modal` styles were removed as dead.
  `account.editPhone` gained `description` and `countrySearchPlaceholder` in
  both locales. The profile rows have 12 px between them, their chevrons point
  forward (`FiChevronRight` + `mirror-in-rtl`), the phone value is isolated LTR,
  and the license warning icon is red again (the success color won on equal
  specificity). `FormInput`'s icon follows the input's `dir`, and a date input's
  native picker button becomes an invisible hit area over it (one icon).
  `.login_form p` now styles only direct children, so `PhoneField`'s error
  keeps its style in both phone forms. Left: an unused `.auth_btn` rule remains
  in `styles/legacy/_components.scss` for the legacy cleanup.
- Profile API fraction P1 (2026-10-28): `AccountApi` and its stateless mock now
  live in `features/account/{api.ts,api.mock.ts}`; account actions and queries
  import the feature-owned API. The mock stays active until each live profile
  endpoint is integrated. License validation accepts declared JPG/JPEG/PNG files
  up to 15 MiB; the picker and both locale messages state the same rule.
- Profile API fraction P2 (2026-10-28): the account profile route reads the live
  authenticated `GET /profile` response through `features/account/api.ts` and
  maps the documented `data.user` fields into `UserProfile`; malformed payloads
  are server errors and a 401 follows the existing session-clear/sign-in path.
  Account writes remain on the mock until their dedicated fractions.
- Profile API fraction P3 (2026-10-29): profile edits use authenticated `PUT /update-profile`, with shared registration validation, backend success and validation toasts, and a session update. The response omits license; the form preserves its existing phone and license state. Authenticated same-values update and profile form smoke passed with a completed test account.
- Profile API fraction P4 (2026-10-29): send and resend use authenticated
  `/auth/request-otp` with `otp_type: "change_phone"` and a structured,
  normalized phone number. Backend messages use toasts.
- Profile API fraction P5 (2026-10-29): verification uses authenticated
  `/auth/verify-otp`, keeps the country code separate, and updates the
  displayed and session phone from the verified backend response. The production
  build and authenticated profile read passed; live verification smoke remains pending.
- Profile API fraction P6 (2026-10-29): license upload uses the
  authenticated multipart endpoint with the selected file bytes and a server
  action body-size limit that accommodates the 15 MiB client limit. Production
  build and profile-route smoke passed; live upload smoke remains pending.
- Profile API fraction P7 (2026-10-29): account deletion uses authenticated
  `DELETE /delete-account`, keeps the confirmation open on failure, then ends
  the local session only after the backend confirms deletion. Focused tests,
  TypeScript, lint, production build, and profile-route smoke passed; live
  deletion smoke remains pending.
- Profile API fraction P8 (2026-10-29): the migration status now records all
  integrated Profile API operations. Live mutation smoke checks remain pending
  for phone verification, license upload, and account deletion.
- Profile API live smoke (2026-10-29): the backend accepted authenticated
  change-phone OTP requests and returned validation errors in the documented
  envelope. An initial profile read had null name, email, and birth date; the
  current profile read guard requires strings, and an artificial completed
  session rendered a streamed error. With the profile completed later, a
  same-values update succeeded and preserved the license. The profile form
  save and phone OTP request succeeded in the development app using a session
  created from the supplied token. The OTP verification step was not submitted.
- Profile flow separation (2026-10-29): `ProfileTab` composes profile, phone,
  license, and account-deletion sections. Each section owns its handlers and
  dialog state; pending-action coordination and API behavior are unchanged.
- Profile API phone-flow preparation (2026-10-28): `PhoneChangeModal` now owns
  one dialog and switches between standalone `PhoneChangeForm` and
  `PhoneVerificationForm` steps. The verification step has the login flow's
  back control, OTP input, and 30-second resend timer. Live phone OTP endpoint
  integration remains in P4 and P5.
- Form validation fraction 3 (license upload): the dialog now uses RHF +
  Zod with a single selected-file schema. It accepts declared JPG/JPEG/PNG files
  up to 15 MB and keeps a failed submission open with the file and a localized
  inline error. The Server Action parses the same schema from FormData before
  calling the mock service, which rechecks declared type and size; actual image
  inspection, scanning, and retention remain backend contract follow-ups.
- Form validation fraction 4 (wallet top-up and withdrawal): the wallet validation module defines the shared finite amount schemas. The amount sheet uses RHF + Zod and keeps returned errors inline with its value. Both Server Actions re-parse the schema; top-up uses the current mock maximum (10,000 SAR), and withdrawal uses the current withdrawable balance. Bank-account ownership remains an action check. The mock/API contract still owns daily limits and a future persisted balance check.
- Form validation fraction 5 (bank-account add / edit): `features/bank-accounts/validation.ts` normalizes Saudi IBAN input (spaces removed, upper-cased) and checks the `SA` prefix, two check digits, and 24-character length. The form uses RHF + Zod with the shared `FormInput` and `Button`; its custom bank picker maps local and returned field errors accessibly. Add and edit actions re-parse the payload before applying the stateless mock transition. Unknown bank availability remains an action check, while ownership, duplicates, and checksum verification remain backend contract follow-ups. A rejected submit remains open with its selected bank and IBAN.
- Form validation fraction 6 (contact message): `features/home/validation.ts` trims name, email, reason, booking number, and message; accepts the supplied reason enum and treats a blank booking number as absent. The contact form uses RHF + Zod with shared controls, keyboard submission, pending state, localized field errors, and preserved values after a failed send. `sendContactMessageAction` re-parses the normalized payload before calling the mock. Booking numbers currently have a client-side 50-character bound pending the product length, moderation, and abuse/rate-limit contract.
- Form validation fraction 7 (daily booking and checkout): `features/booking/validation.ts` validates future ordered dates, known time slots, normalized bounded notes and addresses, finite price fields, accepted payment methods, and explicit terms acceptance. `BookingDailyModal` uses RHF + Zod for calendar, time, location, and notes input; `BookingConfirmModal` blocks payment until the eligibility terms are accepted; and the booking action re-parses the request before the mock service. The 500-character notes and 200-character address bounds are provisional until the product contract sets final limits; availability, price, wallet/provider eligibility, and payment results remain server rules.

- Form validation fraction 8 (booking review, extend, and edit): my-bookings/validation.ts defines separate 1–5 showroom and driver ratings, positive integer extension days, and the shared booking-details edit schema. The review dialog uses the shared star-rating control and submits both ratings; the extension dialog uses RHF + Zod with pending states; edit reuses the daily booking form and keeps its values open with inline field errors when the request fails. The three Server Actions re-parse their payloads before calling the mock service. Completion, authorization, availability, extension limits, and review eligibility remain server rules.
- Shared `Button` adoption (decision 2026-10-18): every text action button uses
  `shared/ui/Button` (with `loading` for pending submits) for a consistent look
  and pending state. Icon-only, tab, chip, toggle, and filter-option buttons are
  out of scope (they stay native or use their own shared component). At the
  decision, 103 native `<button>`s remained in 49 files outside `shared/ui`.
  Fractions, one commit each: (1) ✅ auth forms (with doc 9 fraction 1);
  (2) submit buttons move with each later doc 9 form fraction: ✅ profile save,
  change phone, and verify phone; then license, wallet, bank accounts, contact,
  booking, reviews; (3) remaining action buttons per feature: `account` (only
  `LicenseModal` is left, with fraction 3), `my-bookings` (details header, cancel, extend,
  review), `booking` (daily, confirm, payment, booking card), `bank-accounts`,
  `wallet`, `rental-search` dialogs and hero, `cars` / `cities`, `layout`,
  `points` / `notifications`; (4) `global-error.tsx` only if the shared button
  styles load outside the locale layout. The three product-held modals
  (`BookingModal`, `BookingMonthlyModal`, `InsufficientBalanceModal`) are left
  until product decides.
- Phase 2 routing and Phase 3 Server Action fractions are complete. Wallet and
  bank-account reads still use browser-only stateful mocks until user-scoped
  persistence/API contracts are available.
- Phase 4 feature and dialog migration is complete. Wallet and bank-account reads
  still await a user-scoped persistence/API contract.
- Phase 5 is complete apart from the Bootstrap/SCSS work tracked in phase 8.
  Swiper is intentionally retained for the existing car rails, hero, and
  partners carousels.
- Phase 6 is complete with ten fractions covering feature copy, static/legal pages, common controls, date picking, city index copy, and auth success copy. The global error remains intentionally fixed and bilingual because it renders outside the locale layout.
- Follow-up decision (2026-10-13): audit and fix remaining user-facing messages across the application as ongoing i18n cleanup; this is separate from the completed Phase 6 fractions. Fraction 1 (`contact` and `join-us`) is complete: contact-us uses localized full name, email, contact reason, optional booking number, and message fields; join-us is a localized shared dialog opened by the home CTA, with first name, phone, company name, company size, and email. There is no standalone `/join-us` page.
- Rental-search follow-up (2026-10-13): the home hero now has a localized car search field and a filter action that opens the shared details-page car filters in a responsive drawer; submitting the search or filters navigates to `/cars` with URL-backed criteria.
- Rental-search behavior follow-up (2026-11-10): cars reached from the home hero rental tabs now carry an `entry=hero` marker and open details directly on selection, without reopening the rental flow, even when the selected car does not support the original context or the context is incomplete. The hero's free-text search and filters keep their existing behavior. Details reads now send `region`, `latitude`, and `longitude` for every rental type when available; airport and station use `from_airport` / `from_station`, while missing local storage leaves location parameters out.
- Rental-search visual follow-up (2026-10-13): the hero now has localized title and subtitle content, a dedicated cinematic overlay, responsive glass search controls, and reduced-motion-aware entrance animations.
- Layout follow-up (2026-10-13): the signed-in header now exposes a notifications icon with an unread counter, an ISO-code language control backed by the shared Radix menu, a location picker beside the logo, and a fluid logo width for narrower desktop viewports.
- Navigation-feedback follow-up (2026-11-12): programmatic car-card and car-selection navigations explicitly start `NextTopLoader`; a browser-only layout gate replaces the complete application with the existing full-screen `Loader` before a locale change's required document reload.
- User-location fraction 1 (2026-11-15, `feature/user-location`): public requests now send the *current location*: the signed-in customer's saved location from `GET /profile` (`getSavedLocation` in `features/account/queries.ts`, read by the root layout and put into the `features/location` store by `UserLocationSync`), else the guest's browser location in `localStorage`. A signed-in customer without a saved location, or with an incomplete `region` / coordinates tuple, sends no location and the backend applies its default; the browser location is never used for them and is kept untouched for after sign-out. Listings, `CarCard`, airport / station flow URLs, and the starting point of every booking or flow map read `readCurrentLocation()`; maps other than the header picker remain one-time inputs that are not saved. `region` is always the geocoder's Arabic name, sent as it is (the backend matches Arabic regions only). `POST /assign-location` was verified on TEST on 2026-11-15 to update a completed account's location without changing `current_step`.
- User-location fraction 2 (2026-11-15): the header `LocationPicker` saves a signed-in customer's pick with `assignLocationAction` (`POST /assign-location`) and leaves the browser location untouched; on success it updates the `features/location` store (`setUserLocation`), toasts the backend message, and calls `router.refresh()` so the layout re-reads `/profile` (an equal location is ignored by the store, so listings do not refetch twice). A failure toasts the error and keeps the map open with the pick. A customer without a saved location sees "Choose your location". Guests keep the `localStorage` behavior.
- User-location fraction 3 (2026-11-15): documentation only. Auth-API.md §3.5 records `/assign-location` as the update for a completed account and its `region` 422; Profile-API.md §4.3 records the profile's location fields and `getSavedLocation`; cities-api.md R6 reads the current location; the "Signed-in location" note above states the rules. The user-location work is complete.
- Phase 8 decision (2026-10-13): the optional stage 2 component-level SCSS import split will not be pursued.
- Phase 7 is complete: the four planned fractions plus two follow-ups from an
  audit on 2026-10-04. Done: (5) brand filter logos behind the cars API, with
  a lint guard for `/mock/` literals; (6) duplicate logo files deleted and the
  image import ban enforced in every folder. Not pursued (user decision):
  converting the `wallet` and `tamara` payment SVGs to WebP. Mock image fixtures are temporary and
  will be deleted after backend image URL integration. `cta.png` and
  `notlogin.png` remain pending design confirmation. Integration follow-up:
  the brand filter's label comes from `cars.brands.<slug>`; the API will
  probably send a localized name instead.
- Phase 8 (SCSS styling) is historical and has been superseded by the Tailwind 4.3 migration. Fraction 9 removed Sass configuration, the remaining SCSS files, and the obsolete compiled-CSS check. See [doc 9](09-tailwind-migration.md).
- Bug found during phase 8 (not fixed): `app/[locale]/not-found.tsx` (`.not-found-page`) is
  practically unreachable. The cars, cities and booking segments have their own not-found
  screens, and an unknown URL such as `/en/no-such-page` gets Next's default 404 without the
  app layout (there is no root `app/not-found.tsx` and no catch-all route).
- Fixed (2026-10-13): `features/home/components/ContactInfo.tsx` now uses the
  `contact` namespace for its labels and values; the home contact block no longer
  throws `MISSING_MESSAGE` for `phoneValue`, `emailValue`, or `addressValue`.
- Result dialog follow-up (2026-10-14): `shared/ui/ResultDialog` now uses the
  success/error GIF animations, has an optional action, closes on backdrop or
  after a default two-second delay, and has no close button. The GIFs are served
  from `public/animations/`; `BookingDetailsHeader` and the remaining result
  callers use it directly without local success/failure wrappers, and it has
  no visible title. Account deletion keeps the old failure/confirmation surface
  under the clearer `shared/ui/AlertDialog` name; bank-account deletion uses
  `ConfirmDialog`. `JoinUsForm` now lives in `features/home/components` beside
  its only caller.
- Formatting (2026-10-04): the existing, consistent formatting is kept (no
  repo-wide Prettier pass). Prettier formatted only the 8 genuinely unformatted
  files: `CityHero`, `FormSelect`, the `cities` / `privacy` / `terms` pages
  (components on one line), `CheckboxGroup` and `FilterPanel` (packed JSX), and
  `ConfirmDialog.scss` (one-line rule blocks). Left as is: long translation
  strings, SVG path data, a data URI, and `BookingMonthlyModal` (waiting on
  product). `.prettierrc` gained `endOfLine: auto`; `.prettierignore` skips
  markdown, Lottie JSON, `public/`, the lockfile, `next-env.d.ts`;
  `npm run format -- <files>` formats only the files named.
- `shared/ui` bugs found while writing tests (not fixed; the tests do not assert
  the wrong behavior): ~~`FormInput` / `FormSelect` / `FormTextarea` show `*` for
  `required` but never pass `required` to the control, and do not link the error
  to it~~ (fixed in doc 9 fraction 1: `aria-required`, `aria-invalid`,
  `aria-describedby`); `ResourceNotFound` labels its link
  "Browse Cities" for cars and bookings too; `DateTimePicker` parses
  `YYYY-MM-DD` as UTC, so west of UTC `minDate` allows one day early, and it
  formats the chosen date with a fixed `ar-SA` locale; `ResourceNotFound`'s
  `.not-found-eyebrow` is only styled inside `.not-found-page`, so its eyebrow
  is unstyled.
- Bug found (not fixed): an unknown URL such as `/en/this-page-does-not-exist`
  returns 404 but renders Next's built-in "This page could not be found" page,
  without the site header, footer or the designed `app/[locale]/not-found.tsx`.
  That file only runs when a page calls `notFound()`; unmatched URLs need a
  catch-all `app/[locale]/[...rest]/page.tsx` that calls `notFound()` (the
  next-intl pattern).
- Possibly dead (to check): `legacy/_dialogs.scss` styles `.modal_overlay
.pickup_modal`, but the pickup dialog now renders through `shared/ui/Dialog`.
- Download-app section fix (2026-10-05): the text column sat on top of the phone
  image in both locales. Commit `d97439e` switched the section to logical
  properties but dropped `margin-left: auto` on the text column, and a
  `body:dir(ltr)` override in `base/_reset` could not help. The text now has
  `margin-inline-end: auto` and `text-align: start`, the phones
  `inset-inline-end: 70px`: Arabic matches the original design (phones left, text
  right), English is its mirror; the stacked layout at ≤ 992 px is unchanged.
- FAQ design fix (2026-10-05): the chevron of every FAQ item was stretched into
  a wide blue bar. Since the move to native `<details>` (commit `4a8d196`) the
  icon is a `<span>`, and the old `.faqs .faq-question span { flex: 1 }` rule
  for the question text hit it too. The text span now has `.faq-question-text`
  and the rule targets it; the icon is its designed 34 px (30 px on mobile).
  Follow-up resolved (2026-11-02): FAQ items now come from localized public
  `GET /faqs` through `features/home/queries.ts`; the request sends the active
  locale and maps the API envelope to the display model.
- Dead CSS (2026-10-05): removed 795 lines (57 blocks) whose classes no code
  uses, after proving none can match (doc 8, ownership map). App stylesheet
  −11.7 KB minified.
- `BookingModal`, `BookingMonthlyModal` and `InsufficientBalanceModal` are kept
  (product decision, 2026-10-13). Update 2026-11-10: `InsufficientBalanceModal`
  moved to `features/booking/components` and is used by the checkout payment
  sheet (booking API O6) with the `low-balance.svg` illustration;
  `BookingMonthlyModal` moved to `features/booking` in O9a. They render in
  the shared `Dialog` (role, accessible name, focus trap, scroll lock, Escape and
  backdrop dismissal; the monthly map dialog mounts only while open), and their
  copy is in both locale files: `booking.daily` (shared with `BookingDailyModal`,
  plus `pickupTime`), `booking.monthly`, `wallet.insufficient`. The booking
  dialogs are as wide as their form with a sticky footer, the calendar month
  arrows follow the reading direction, and the monthly picker's styles live in
  `styles/legacy/_components.scss` (all 2026-10-13). Left: at 12 months the
  picker's slider thumb is partly clipped at the end of the track.

### Where the code differs from these documents

Decisions taken during the migration, for review:

1. **`AppError` lives in `shared/lib/errors.ts`** ([doc 3](03-error-handling.md)), not
   `services/http/errors.ts` ([doc 1](01-architecture-layers.md)), because the UI needs the type too.
2. **Pages import reads from `@/features/<x>/queries`, not from `index.ts`.** A client
   component importing a feature's `index.ts` pulled its `'server-only'` queries into
   the client bundle and failed the build. `index.ts` is the client-safe API
   (components, types, pure rules). See [doc 1 §1.5](01-architecture-layers.md#15-as-built-notes).
3. **Server Actions return `ActionResult`, not `Result`.** An `AppError` instance does not
   survive the trip to the client, so the error travels as plain data and
   `fromActionResult()` rebuilds it. See [doc 3](03-error-handling.md#34-migration-steps).
4. **Auth uses NextAuth v5** (`5.0.0-beta.32`, pinned) instead of a hand-built cookie
   session, because the backend does not set an `httpOnly` cookie. See [doc 2](02-server-client-boundary.md#23-auth-across-the-boundary).
5. **No mock flag.** Each `services/<domain>.api.ts` exports an interface and, until
   its feature is integrated, only the mock. An integrated feature owns its data
   access instead (`features/<x>/api.ts`, with `api.mock.ts` for tests only), as
   `auth` and `phone-countries` do; only `services/http/` stays shared
   ([doc 1 §1.5](01-architecture-layers.md#15-as-built-notes) item 9).
6. **Wallet, bank-account, booking, checkout, and contact writes use Server Actions**
   that return `ActionResult`; `fromActionResult()` rebuilds the client-side
   `Result`. Wallet and bank-account reads still use browser-only stateful mocks
   until a user-scoped persistence/API contract exists.
7. **Import-rule adjustments:** `services` may import `shared/config` (for `env.ts`) and
   `features/*/model` (types and pure rules). See [doc 1 §1.5](01-architecture-layers.md#15-as-built-notes).

---

## Feature "definition of done" checklist

- [ ] Lives in `features/<name>/` with a public `index.ts`, and no deep imports from other features.
- [ ] The page is a server component. `'use client'` appears only on interactive leaves.
- [ ] Reads go through `queries.ts` and writes through `actions.ts` (or a service), both returning typed data or a `Result`.
- [ ] No mock data in pages or components. Mocks sit behind the query or service functions.
- [ ] `loading.tsx` skeleton, `error.tsx`, and (for resources) `notFound()` handling.
- [ ] Every list or data view has explicit loading, empty, and error states, built from shared components.
- [ ] Dialogs use `shared/ui/Dialog`, and choices use `RadioCards` or `Tabs`, not custom markup.
- [ ] No hardcoded user-facing strings. All text comes from `messages/*.json`.
- [ ] No `console.log`. Errors go through `reportError`.
- [ ] Links and router calls use `@/i18n/navigation`.
