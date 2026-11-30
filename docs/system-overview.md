# T-Car front end: how the system works

Last checked against the code: 2026-11-30 (branch `development`).

This is the map a new developer reads first. It shows the parts of the system,
who talks to whom, and what happens on a page load, a form submit, and a
sign-in. The numbered docs in this folder (start at [README.md](README.md))
give the rules and reasons for each area. This page shows how they fit together.

## 1. The big picture

T-Car is a car rental website. The browser never calls the backend API
directly for customer data: every call goes through the Next.js server, which
holds the customer's backend token in an encrypted cookie.

```mermaid
flowchart LR
    subgraph Browser
        UI["React UI<br/>client components, Zustand stores"]
        SW["Firebase service worker<br/>push notifications"]
    end

    subgraph Next["Next.js server (this repo)"]
        MW["middleware.ts<br/>locale + sign-in gate"]
        RSC["Pages and layouts<br/>server components"]
        SA["Server Actions<br/>features/*/actions.ts"]
        RH["Route handlers<br/>app/api/*"]
        HTTP["services/http<br/>serverHttp + token from cookie"]
    end

    API["T-Car backend API<br/>(Laravel, TEST server)"]
    WA["WhatsApp<br/>OTP codes"]
    PAY["Payment gateway<br/>new tab"]
    FCM["Firebase Cloud Messaging"]

    UI -- "page request" --> MW --> RSC
    UI -- "form submit" --> SA
    UI -- "fetch car lists" --> RH
    RSC --> HTTP
    SA --> HTTP
    RH --> HTTP
    HTTP -- "Bearer token, Accept-Language" --> API
    API --> WA
    UI -- "opens payment URL" --> PAY
    PAY -- "postMessage to opener" --> UI
    FCM --> SW --> UI
```

| Part | Talks to | Why |
| --- | --- | --- |
| Browser (React UI) | Next.js server only | It never holds the backend token. Writes go through Server Actions, page data comes rendered from the server. |
| Middleware | Every page request | Adds the locale (`/en`, `/ar`), sends signed-out visitors away from `/account/...`, ends dead sessions. |
| Server components (pages, layouts) | Backend, via `features/*/queries.ts` | Read the data a page needs and render HTML. |
| Server Actions | Backend, via `features/*/api.ts` | Every write: sign-in, top-up, booking, profile edits. |
| Route handlers (`app/api/*`) | Backend | Proxies for car lists the browser pages through (infinite scroll), and the NextAuth endpoint. |
| `services/http` | Backend API | The one HTTP client: base URL, token, language, timeout, error mapping. |
| Backend API | WhatsApp, payment gateway, FCM | Sends OTP codes, creates payment links, pushes notifications. |

## 2. Tech stack

The app is a Next.js 15 App Router project that renders on the server by
default. The libraries below each have one job.

| Library | Version | What it does here | Where to look |
| --- | --- | --- | --- |
| Next.js (App Router) | 15.0.8 | Routing, server rendering, Server Actions, route handlers | `src/app/` |
| React | 19 | UI | everywhere |
| next-intl | 4 | Two locales, `en` (default) and `ar`, in the URL (`/en/...`, `/ar/...`) | `src/i18n/`, `messages/*.json` |
| NextAuth (Auth.js) | 5 beta | Session in an encrypted JWT cookie; holds the backend token | `src/auth.ts` |
| Zod + React Hook Form | 4 / 7 | Form validation in the browser, the same schema checked again in the Server Action | `features/*/validation.ts` |
| Zustand | 5 | A few small app-wide client stores | `features/*/*Store.ts` |
| Radix UI | 1.x | Accessible primitives (Dialog, Tabs, Menu...) behind `shared/ui` | `src/shared/ui/` |
| Tailwind CSS | 4.3 | Styling, with some feature SCSS still being migrated | `src/styles/` |
| sonner | 2 | Toasts (`useNotify`) | `shared/ui/Toaster` |
| Firebase Messaging | 13 | Browser push notifications | `features/notifications/firebase.ts` |
| Google Maps | - | Location picker on the map | `shared/ui/MapLocationModal` |
| Vitest + Testing Library | - | Unit and component tests (`npm run test`) | `*.test.ts(x)` next to the code |

## 3. Folder map

Code is grouped by business feature, not by file type. A page in `app/` is
thin: it reads data through a feature's `queries.ts` and renders that feature's
components. Imports only point down: `app` → `features` → `services` / `shared`.

| Folder | What lives there | May import |
| --- | --- | --- |
| `src/app/[locale]/` | Routes: `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`. No business logic. | features, shared |
| `src/app/api/` | Route handlers the browser calls: the NextAuth endpoint, and proxies for car lists (`cars-listing`, `city-cars`, `offer-cars`...) | features, shared |
| `src/features/<x>/` | One business area (wallet, auth, orders, cars...), see the table below | other features' public `index.ts`, services, shared |
| `src/services/http/` | The one HTTP client to the backend, the session token reader, the response envelope | shared |
| `src/services/*.api.ts`, `services/mocks/` | Old-style data access still on mock data (only `cars.api.ts` is left) | features' `model`, shared |
| `src/shared/ui/` | Reusable UI components (Button, Dialog, Form, Tabs, PhoneField, OtpInput...), one folder each | shared/lib, shared/config |
| `src/shared/lib/` | Pure helpers: `errors.ts`, `result.ts`, formatting, validation, pagination, payment window | shared/config |
| `src/shared/hooks/` | Client hooks: `useNotify`, `useErrorMessage`, `usePaginatedList`, `usePaymentWindow`... | shared |
| `src/shared/config/` | Env variables (`env.ts`), session cookie names, languages | nothing |
| `src/i18n/` | Locales, `Link` / `useRouter` that add the locale | - |
| `messages/` | `en.json` and `ar.json`, every user-facing string | - |
| `src/auth.ts`, `src/middleware.ts` | Session setup, and the gate in front of every page | - |

### Inside a feature

A full feature such as `features/wallet/` has the same files every time.
Knowing these names is most of knowing the codebase.

| File | Runs on | Role |
| --- | --- | --- |
| `model.ts` | both | Types and pure rules. No React, no I/O. |
| `api.ts` | server | Calls the backend through `serverHttp`, maps the backend DTO (snake_case) to the model. Reads throw `AppError`, writes return `Result`. |
| `api.mock.ts` | tests | Same interface as `api.ts`, fake data. Used by tests, and still in production for a few unfinished writes (section 9). |
| `queries.ts` | server | Reads for pages (`import 'server-only'`). Checks the session, wraps protected reads in `protectedRead`. |
| `actions.ts` | server | Server Actions (`'use server'`) for writes. Validate with Zod, call `api.ts`, return `ActionResult`. |
| `validation.ts` | both | Zod schemas shared by the form and the action. |
| `hooks/` | browser | Client hooks that call actions and hold UI state, e.g. `useWallet`. |
| `components/` | both | The feature's UI. Client components start with `'use client'`. |
| `*Store.ts` | browser | Zustand store when state must be shared across the page. |
| `index.ts` | both | The public API: components, types, pure rules. Safe for client code to import. |

## 4. Life of a page request

Example: a signed-in customer opens `/ar/account/wallet`.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant MW as middleware.ts
    participant L as [locale]/layout.tsx
    participant P as wallet/page.tsx
    participant Q as wallet/queries.ts
    participant H as serverHttp
    participant API as Backend API

    B->>MW: GET /ar/account/wallet
    MW->>MW: session cookie present? (else redirect to /ar?auth=login&next=...)
    MW->>L: next-intl sets locale "ar"
    L->>API: auth(), site settings, unread count, saved location (in parallel)
    L->>P: render children
    P->>Q: getWallet()
    Q->>H: protectedRead(() => walletApi.getWallet())
    H->>H: readAccessToken() from the encrypted cookie
    H->>API: GET /wallet (Bearer token, Accept-Language: ar)
    API-->>H: { data, message, code }
    H-->>Q: envelope, mapped DTO → WalletData
    Q-->>P: WalletData
    P-->>B: HTML + props for <WalletSection initialData>
```

1. **Middleware** (`src/middleware.ts`) runs first on every page. It redirects
   signed-out visitors away from `/account/...` to the home page with the
   sign-in dialog open (`?auth=login&next=...`). It stores the current path in
   a header so a later "token expired" redirect knows where to come back. Then
   next-intl picks the locale.
2. **Root layout** (`src/app/[locale]/layout.tsx`) reads the session and, in
   parallel, the site settings, the unread notification count, the saved
   location, and the footer text. It sets `<html lang dir>` (`rtl` for Arabic)
   and renders the header, footer, toaster, and the always-on hosts
   (notifications listener, booking reward dialog).
3. **Page** (`account/(sections)/wallet/page.tsx`) is a server component of a
   few lines: call the query, pass the result to the feature component.
4. **Query** (`features/wallet/queries.ts`) checks the session and calls
   `api.ts` inside `protectedRead`, which turns a 401 into a sign-in redirect.
5. **API + HTTP** (`features/wallet/api.ts`, `services/http/client.ts`) send
   the request and map the snake_case DTO to the model the UI uses.
6. **Rendering.** The HTML streams to the browser. While it waits, the
   nearest `loading.tsx` shows a skeleton. If the read throws, the nearest
   `error.tsx` shows. Client components then hydrate and become interactive.

Every backend response has the same envelope, `{ data, message, code }`
(`services/http/envelope.ts`). The client decides success by `code`, not only
the HTTP status: a validation error comes back as HTTP 200 with `code: 422`.

## 5. Life of a user action (a write)

Every write goes browser → Server Action → backend, never browser → backend
directly. The browser never sees the backend token. Example: topping up the
wallet.

1. **Form** (`WalletAmountModal`, client). React Hook Form validates the
   amount with the Zod schema from `features/wallet/validation.ts`.
2. **Hook** (`features/wallet/hooks/useWallet.ts`). Calls the Server Action
   `topUpAction(amount)` and converts the answer with `fromActionResult(...)`
   into a `Result`.
3. **Server Action** (`features/wallet/actions.ts`, `'use server'`). Runs on
   the Next.js server. It checks the session with `auth()`, validates the
   input again with the same schema (the browser cannot be trusted), then
   calls `walletApi.topUp`.
4. **API layer** (`features/wallet/api.ts`). `serverHttp.post('/wallet', ...)`
   adds `Authorization: Bearer <token>` (read from the session cookie) and
   `Accept-Language`. It maps the response DTO to the model and returns
   `ok(data, message)` or `fail(error)`.
5. **Back to the browser.** The action returns an `ActionResult`: plain data,
   because an `AppError` class instance cannot cross the server/client
   boundary. Any thrown error is turned into `{ ok: false, error }` and logged
   with `reportError`.
6. **UI.** On success, the backend's own message is toasted with
   `useNotify()`. On failure, the dialog stays open with the input and shows
   `useErrorMessage()(error)`: a translated `errors.*` string, or the
   backend's message for a 422.

**Payments** (wallet top-up, booking payment, extensions) add one step. The
action returns three links (`paymentUrl`, `successUrl`, `failUrl`).
`usePaymentWindow` opens the gateway in a new tab. The backend's success/fail
page then posts `payment-success` or `payment-failed` to `window.opener`, and
the app refreshes (`shared/lib/paymentWindow.ts`).

After a successful write, the hook usually calls `router.refresh()`. The server
components then re-run their queries and send fresh data, so there is no client
cache to keep in sync.

## 6. Auth: sign-in, session, sign-out

Customers sign in with their phone number and a one-time code sent over
WhatsApp; there is no password. The backend issues a token, and NextAuth keeps
it in an encrypted cookie that only the Next.js server can read. This runs
against the real TEST backend: a new number creates a real account.

### Sign-in flow

```mermaid
flowchart TD
    A["?auth=login in the URL<br/>sign-in dialog opens"] --> B["Phone → requestOtpAction<br/>backend sends a WhatsApp code"]
    B --> C["Code → verifyOtpAction<br/>backend returns a grant"]
    C -->|existing customer| S["signInWithGrant<br/>NextAuth writes the session cookie"]
    C -->|"new number (onboardingStep = register)"| R["token kept in a pending-registration cookie<br/>RegisterForm"]
    R --> P["completeProfileAction<br/>saves the profile"]
    P --> S
    S --> LOC{"location step left?"}
    LOC -->|yes| AL["assignLocationAction<br/>updateSessionProfile"]
    LOC -->|no| F["router.refresh(), go to ?next"]
    AL --> F
```

1. **The dialog opens** when the URL has `?auth=login`. The header's sign-in
   button sets it, and so does the middleware when a signed-out visitor opens
   `/account/...` (it adds `&next=<page>` to come back later).
2. **Phone** → `requestOtpAction` → `authApi.requestOtp` (via
   `publicServerHttp`, no token). The backend sends the code over WhatsApp.
3. **Code** → `verifyOtpAction` → `authApi.verifyOtp` returns a *grant*: the
   backend token, the user, and an `onboardingStep`.
    - **Existing customer:** the session starts right away (step 5).
    - **New number** (`onboardingStep: 'register'`): no session yet. The token
      waits in a short-lived pending-registration cookie
      (`features/auth/registration.ts`) and the dialog shows `RegisterForm`.
4. **Profile** (new customers) → `completeProfileAction` saves name and email
   with the pending token, deletes that cookie, and starts the session.
5. **Session start** (`signInWithGrant` in `src/auth.ts`). The grant is sealed
   (encrypted, valid 60 s, `sealed-grant.ts`) and passed to NextAuth's
   Credentials provider `grant`, which only accepts a sealed grant. NextAuth
   writes the JWT cookie holding `accessToken`, `user`, and `onboardingStep`.
6. **Location** (last onboarding step) → `assignLocationAction`, then
   `updateSessionProfile` moves the session's step on.
7. `useAuthFlow.finish()` calls `router.refresh()`, so the header and
   protected pages render as signed in, and goes to `next` if there was one.

### Where the token is, and who can read it

| Who | Sees |
| --- | --- |
| Browser (`/api/auth/session`, `useSession`) | Only `user` and `onboardingStep`. Never the token. |
| Next.js server (`readAccessToken` in `services/http/session.ts`) | The token, decrypted from the cookie with `AUTH_SECRET`. `serverHttp` sends it as `Authorization: Bearer`. |
| Middleware | Reads the cookie to tell signed-in from signed-out, and to check the sign-out proof. |

### When the backend rejects the token (401)

Backend tokens do not expire on a timer, but they can be revoked. The app
handles a 401 in two places:

- **In a Server Action:** `serverHttp`'s `onUnauthorized` deletes the session
  cookie (`clearSession`), and the action returns `unauthorized`.
- **While a page renders** (cookies are read-only then): `protectedRead`
  catches `unauthorized` and redirects to
  `/<locale>?auth=expired&proof=...&next=...`. The middleware checks that the
  proof was made for this session's token (so a link from someone else signs
  nobody out), deletes the cookie, and opens the sign-in dialog.

**Sign-out:** `signOutAction` revokes the token on the backend first, then
clears the cookie.

## 7. Client state, languages, and navigation

**Server data is not stored on the client.** Pages read it on the server and
pass it down as props; after a write, `router.refresh()` reads it again. There
is no React Query or global data cache.

Client state lives in three places, from small to large:

| Kind | Tool | Example |
| --- | --- | --- |
| One component's UI state | `useState` | A dialog's open step, a form's pending flag |
| Shared inside one compound component | React Context | `InfiniteList`, `BankCard` |
| Shared across the page | Zustand store in the owning feature | see below |

The Zustand stores are written only in the browser (in effects or event
handlers). On the server a module-level store would be shared by all users,
so it stays empty there.

| Store | Holds |
| --- | --- |
| `settings/siteLinksStore.ts` | About, terms, and privacy links from the backend (filled by `SiteLinksSync` in the layout) |
| `notifications/notificationStore.ts` | The unread badge count, updated by push messages and reads |
| `rewards/bookingRewardStore.ts` | A request to show the "booking complete" reward dialog after a `booking_closed` push |
| `referrals/referralCodeStore.ts` | The invite code on its way to sign-up (`?ref=` link or typed) |
| `layout/localeNavigationStore.ts` | State for the full page reload when the language switches |

**Languages.** Every URL starts with the locale: `/en/...` or `/ar/...`
(`src/i18n/routing.ts`, default `en`). Strings live in `messages/en.json` and
`messages/ar.json`; components read them with `useTranslations` (client) or
`getTranslations` (server). Arabic renders right to left: the layout sets
`dir="rtl"`, and styles use logical properties (`ms-`, `pe-`, `start`, `end`)
so one stylesheet works in both directions. The backend's messages come back
in the right language because `serverHttp` sends `Accept-Language`.

**Navigation.** Always import `Link`, `useRouter`, and `redirect` from
`@/i18n/navigation` and write paths without the locale (`/account/wallet`).
The wrappers add the current locale. Importing them from `next/navigation`
drops the locale and costs a redirect.

## 8. Errors and UI states

One error type, `AppError` (`shared/lib/errors.ts`), crosses every layer. Only
`services/http` creates it from raw failures, so no other code handles `fetch`
errors directly. Its `kind` comes from the status: `validation` (400/422),
`unauthorized` (401), `forbidden`, `not_found`, `conflict` (409), `rate_limited`
(429), `server` (5xx), `network`, `timeout`, `unknown`.

| Where | Failure is | What the user sees |
| --- | --- | --- |
| Read (`queries.ts`) | thrown | The nearest `error.tsx` (header and footer stay), with a retry that re-runs the server render |
| Read of an unknown id | the query returns `null`, the page calls `notFound()` | The nearest `not-found.tsx` |
| Read with a dead token | `protectedRead` redirects | The sign-in dialog, then back to the page |
| Write (Server Action) | returned as `ActionResult` with `ok: false` | The dialog stays open with the input and the error text |
| Anything | `reportError` | Logged in development; validation and unauthorized are skipped as expected outcomes. A hook for Sentry is noted in `shared/lib/report.ts`. |

Error text: `useErrorMessage()` looks up `errors.<code>`, then
`errors.<kind>`, then `errors.unknown` in the messages files. For validation
errors (422) and successes, the backend's own message is shown as it is.

While a page loads, `loading.tsx` files show skeletons per section (home,
account sections, car details, city, booking details). Empty lists use the
shared `EmptyState`.

## 9. Live API and mocks

Almost every feature calls the real backend now. A few parts still run on mock
data in production, so a change there does not reach the backend.

| Area | Status |
| --- | --- |
| auth, account, bank accounts, wallet, notifications, points, referrals, rewards, settings, home, cities, car details, rental search, city car lists | Live (`features/<x>/api.ts` → `serverHttp`). `account/api.ts` still spreads `accountMock` first, but every method is overridden by a live one. |
| Orders / bookings (`features/orders/api.ts`) | Availability, checkout (draft, coupon, payment), list, details, extension quotes, cancellation, reviews live; `extendBooking` and `requestBookingEdit` still call `bookingsMock` (fractions O8, O10) |
| `services/cars.api.ts` (`listCars`, `listOffices`) | Mock only; used by `getOfficeCarGroups`, `getCarsForCity` (sitemap), `getOffices` |
| Phone countries | Local list, no endpoint |

`api.mock.ts` files otherwise exist for tests. The auth mock accepts code
`1234`, and `+966500000000` has an account. Endpoint notes, DTOs, and open
backend questions are in [docs/api/](api/).

Configuration comes from `src/shared/config/env.ts`: `NEXT_PUBLIC_API_URL`
(browser), `API_URL` (server, falls back to the public one), `SITE_API_URL`
(public site endpoints), and `AUTH_SECRET` (session encryption, in
`.env.local`).

## 10. Where to start

Read in this order:

1. This page, then [README.md](README.md) for the migration status.
2. One full feature from page to backend: `app/[locale]/account/(sections)/wallet/page.tsx`
   → `features/wallet/` (`queries.ts`, `api.ts`, `actions.ts`,
   `hooks/useWallet.ts`, `components/`).
3. `src/services/http/client.ts` and `shared/lib/errors.ts` + `result.ts`.
4. `src/middleware.ts` and `src/auth.ts`, then `features/auth/actions.ts`.
5. [AGENTS.md](../AGENTS.md) for the working rules (one fraction per commit,
   verification steps, conventions).

Commands:

| Command | Does |
| --- | --- |
| `npm run dev` | Dev server (Turbopack) |
| `npm run check` | Type check, lint, tests |
| `npm run test` | Vitest; run it from the uppercase path (`F:\myProjects\T-Car`), or every file fails with "no tests" |
| `npx next build` then `npx next start -p 3123` | Production build and server; stop `next dev` first, they share `.next` |

Things that surprise people:

- `notFound()` under the root streaming `loading.tsx` returns HTTP 200; the
  404 page renders in the browser.
- Source files mix CRLF and LF line endings.
- Folders starting with `_` under `app/` are private, not routes.
- `features/orders/index.ts` re-exports Server Actions, so tests that import
  it need the global mocks of `@/auth` and `server-only` in `vitest.setup.ts`.
