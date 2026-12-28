# AGENTS.md

## Project

Dili API is the NestJS 12 backend for the Dili transport app (passengers and drivers). It lives in `dili-api`, a separate project from the `dili-web-mobile` monorepo, and serves the web and mobile clients.

- Use pnpm only. Do not run npm, yarn, or bun, and do not commit other lockfiles.
- The project uses CommonJS (`nest new --type cjs`), Jest for unit/e2e tests, and oxlint for linting.
- Runtime versions: Node 24 is used locally; NestJS 12 and Prisma 7 require Node 20.19+ (or 22.12+ / 24+).

## Current foundation

- Global HTTP prefix: `api`. Local base URL: `http://localhost:3000/api`.
- CORS is configured from `CORS_ORIGINS` (comma-separated `http(s)` origins). Development/test fall back to local Vite/Expo web origins (`localhost` and `127.0.0.1` on ports `5173`, `4173`, `8081`); production requires explicit origins. Wildcards are rejected. Socket.IO uses the same allowlist.
- `class-validator` + `class-transformer` are installed. `AppModule` registers a global `ValidationPipe` through `APP_PIPE` with `whitelist`, `forbidNonWhitelisted`, and `transform` enabled. Auth DTOs exist; DTOs for other domain modules are still pending.
- Every HTTP response uses the envelope `{ success, message, statusCode, data }` via `ResponseEnvelopeInterceptor` and `AllExceptionsFilter` (`src/common/http/`). Error `data` may contain `{ errors: [...] }` for validation; otherwise `{}`. The fallback 404 outside `/api` in `app.setup.ts` must keep using `createErrorResponse`. 204 responses have no body. The shared frontend Axios client unwraps `data`.
- PostgreSQL is configured through Prisma 7 with the `pg` driver adapter (`@prisma/adapter-pg`). Versions are pinned to a compatible 7.10.1 set; do not mix in Prisma CLI 8.
- `prisma/schema.prisma` defines the full initial data model; no migration is committed yet and the database/first migration are pending. Domains: identity/access (`User`, `UserCredential`, `OAuthAccount`, `UserSession`, `UserAddress`, `PassengerPreference`, `PassengerContact`), driver payment methods, vehicles/modalities (`VehicleType`, `Vehicle`, `DriverVehicle`, `TransportModality`, `ModalityVehicleType`), trips, payments/BCV rates (`BcvExchangeRate`, `Payment`, `PaymentTransaction`), messaging (`Conversation`, `ConversationParticipant`, `Message`) and ads (`Advertisement`).
- Ride preferences: `PassengerPreference` (`passenger_preferences`, one row per passenger, JSONB `preferences`), `Vehicle.preferences` (JSONB features), and `Trip.passengerPreferences` (JSONB snapshot of the preferences used for that trip). A trip request may send per-trip preferences; otherwise the service must copy the passenger's saved profile. Both drivers and admins may edit vehicle preferences once the vehicle module exists. Known keys: passenger `airConditioning`, `quietRide`, `music`, `musicVolume` (`soft|moderate|high`), `musicGenre`, `petFriendly`, `childSeat`; vehicle `airConditioning`, `music`, `petFriendly`, `childSeat`. `quietRide` means no conversation and can coexist with music. Validate/whitelist keys in DTOs; do not add reference tables until the catalog becomes dynamic.
- Passenger contacts: `PassengerContact` (`passenger_contacts`) stores third-party people (family/friends) a passenger can book trips for. They are not `User` accounts. Fields: `userId` (owner), `firstName`, `lastName`, `phone`, optional `relationship`, timestamps, `deletedAt`. Only users with role `passenger` may own contacts, and services must scope every read/write to the owning `userId`. A trip for someone else keeps `passengerId` as the account holder (payer/requester), sets `passengerContactId`, and snapshots `bookedForFirstName`, `bookedForLastName`, `bookedForPhone`; validate the contact belongs to `passengerId`, and leave all four null when the trip is for the account holder. The FK is `onDelete: SetNull`; chat/payment remain with the account holder. Use `deletedAt` for hiding contacts instead of hard deletes.
- Constraints Prisma cannot model (partial unique indexes for one primary address / default payment method / primary vehicle, and CHECKs for coordinates, dates, amounts, `passengerId <> driverId`, and conversation type/trip rules) must be added as raw SQL in the first migration. Add a GIN index on `vehicles.preferences` if vehicles will be filtered by JSON feature.
- Identity rules: one role per user; cedula (`nationalId`), first/last names, email and phone are mandatory; email and nationalId are unique. Admin login uses a bcrypt hash in `UserCredential` and does not use OAuth. Google and Apple (Sign in with Apple) use `OAuthAccount`. `UserSession.userId` is unique so each user has at most one current device session; access tokens carry `sid` and the global guard checks the session on every request, so a new login immediately invalidates the previous device.
- Auth implementation (`src/auth/`): `POST /api/auth/login` (admin email+password), `POST /api/auth/google` and `/apple` (provider ID tokens, verified with `jose` against provider JWKS), `POST /api/auth/social/complete` (10-minute registration token + required profile + role passenger/driver), `POST /api/auth/refresh` (opaque `sessionId.secret`, SHA-256 hash stored, rotated), `POST /api/auth/logout`, `GET /api/auth/me`. Refresh tokens are returned in JSON, not cookies.
- Every login deletes the existing `UserSession` and inserts a new one with a **new UUID**, so old `sid` access tokens are rejected immediately. Never change login to update the existing session row in place.
- JWT access tokens and registration tokens use the same secret with different `type` claims (`access` vs `registration`) and are verified against issuer/audience. `JWT_ACCESS_SECRET` is required at boot. Access token payload: `sub`, `sid`, `role`, `type`.
- Rate limiting: `ThrottlerModule` + global `ThrottlerGuard`; auth routes have stricter `@Throttle` limits. `/api/health` and public auth routes use `@Public()`; everything else requires a Bearer token unless marked otherwise.
- Seed: `prisma/seed.ts` (`pnpm prisma:seed`) creates/updates the initial admin from `ADMIN_*` env vars with bcrypt; it fails on missing vars or when the email belongs to a non-admin user.
- Payments: one `Payment` per trip; methods are `cash | zelle | bank_transfer | mobile_payment | binance`. All accounting amounts are USD; BCV rate and VES equivalent are reference snapshots. `BcvExchangeRate` has one row per rate date from dolar-bcv.
- Messaging: one `trip` conversation per trip (`tripId` unique) plus flexible `support` conversations (`tripId` null); messages can be `text`, `image` or `system`. Real-time events are still undefined.
- Ads: `Advertisement` stores the main ad data; placement/targeting is intentionally flexible for the frontend stage (`placement` is an optional string).
- `GET /api/health` is public, checks the app and database and returns the response envelope (`200` or `503`).
- Socket.IO server packages (`@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io`) are installed. `RealtimeModule` exposes a connection-only gateway on the default namespace at `/socket.io`; no application events or handshake auth are defined yet.
- Deployment and Socket.IO handshake authentication are still pending decisions. Do not introduce conventions for them without confirming.

## Environment and database workflow

- Copy `.env.example` to `.env` (ignored, never commit it) and set the local PostgreSQL credentials plus `JWT_ACCESS_SECRET` (min 32 chars). Required at boot: `DATABASE_URL`, `JWT_ACCESS_SECRET`; in production also `CORS_ORIGINS`, `GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS`. Optional/defaulted: `PORT` (3000), `NODE_ENV`, `JWT_ISSUER` (`dili-api`), `JWT_AUDIENCE` (`dili-clients`), `JWT_ACCESS_TTL_MINUTES` (15), `REFRESH_TOKEN_TTL_DAYS` (30), `BCRYPT_ROUNDS` (12, range 10–15). Env is validated at startup with `class-validator`.
- In development/test, empty OAuth client IDs are allowed and the corresponding social endpoint responds `503`; production requires both.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`, `ADMIN_NATIONAL_ID`, `ADMIN_PHONE` are used only by the seed, not by app startup.
- `pnpm install` and `pnpm build` run `prisma generate`; the generated client lives in `src/generated/prisma` and is ignored by git. Regenerate with `pnpm prisma:generate` after schema changes.
- First migration once the database exists: `pnpm prisma:migrate --create-only --name init`, add the partial unique indexes/CHECKs listed above to the generated SQL, apply it with `pnpm prisma:migrate`, then run `pnpm prisma:seed` to create the initial admin. Production/CI migrations: `pnpm prisma:deploy`. Never run `migrate dev` against production. No migration has been applied yet.
- Prisma CLI reads `.env` through `prisma.config.ts` (`dotenv/config`); the Nest app reads it through `ConfigModule`.

## API contract with the frontend

The frontend consumes this API through Axios from `packages/shared` in `dili-web-mobile`. Domain names, field names, role values, and validation rules must stay aligned with `dili-web-mobile/packages/shared/src/services/users/users.interfaces.ts`.

Users endpoints expected by the clients (not implemented yet). The HTTP body is always the envelope; the domain payload described below goes inside `data`:

- `GET /api/users?search=&role=` returns `User[]` in `data`; `role` is omitted by the client when filtering by `all`.
- `GET /api/users/:id` returns `User` in `data`.
- `POST /api/users` accepts `UserFormValues` and returns the created `User` in `data`.
- `PATCH /api/users/:id` accepts a partial `UserFormValues` and returns the updated `User` in `data`.
- `DELETE /api/users/:id` returns no content (204, no body).

Contract rules:

- `User` JSON fields: `id` (string), `firstName` (2–100), `lastName` (2–100), `nationalId` (5–30, unique), `email` (valid email, max 320), `phone` (7–30), `role`, `status` (`pending | active | suspended`).
- `UserFormValues` fields: `firstName`, `lastName`, `nationalId`, `email`, `phone`, `role`.
- `role` values are exactly `passenger | driver | admin`; each user has one role.
- The legacy `name` field was removed from the frontend contract in favor of `firstName` + `lastName`. Do not reintroduce shortcuts such as `userType` or `rider`.
- Keep `id` as a string in JSON responses.
- Error responses must be JSON with an HTTP error status and the error envelope (`success: false`, `message`, `statusCode`, `data`); do not return HTML error pages.
- The shared frontend Axios client unwraps `data` from the envelope, so its services keep returning/accepting domain types. Do not remove that unwrapping without updating every service.

Auth JSON payloads:

- Login/social existing user/complete registration `data`: `{ user, session, accessToken, refreshToken, tokenType: 'Bearer', expiresIn }`.
- Social login that needs registration `data`: `{ registrationRequired: true, registrationToken, expiresIn }`.
- Refresh `data`: `{ accessToken, refreshToken, tokenType: 'Bearer', expiresIn }`.
- `/auth/me` `data`: `{ user, session }`.
- `user` is always the safe shape `{ id, email, firstName, lastName, nationalId, phone, role, status }`; never return credentials, password hashes, refresh hashes or full Prisma rows.

## Realtime

- Both clients use `socket.io-client`, not raw WebSockets. Keep realtime on the NestJS Socket.IO gateway; do not add raw `ws` endpoints for client-facing realtime.
- The gateway currently only logs connections/disconnections. Location and chat event names and payloads are not defined yet: define and document them before adding handlers, and keep matching types in the frontend shared package when available.
- Chat history is persisted in `Conversation`, `ConversationParticipant` and `Message`; Socket.IO is only the real-time transport. Trip conversations are unique per trip; support conversations have no trip. Both support text and image messages (`attachmentUrl` stores a URL, not binary data).
- Socket.IO connects to the HTTP server origin (`http://localhost:3000`, default path `/socket.io`), not under `/api`. There is no handshake auth yet.

## NestJS conventions

- Organize by domain module matching the frontend domains (start with `users`, then e.g. `drivers`, `trips`):
  - `src/<domain>/<domain>.module.ts`
  - `src/<domain>/<domain>.controller.ts`
  - `src/<domain>/<domain>.service.ts`
  - `src/<domain>/dto/`
- Controllers handle transport only; business logic belongs in services/providers. Import `PrismaModule` where `PrismaService` is needed.
- Validate all input at the boundary with DTOs and `class-validator`. Keep rules in sync with the frontend Zod schemas and add tests to catch drift.
- Do not import frontend-only packages (React, Leaflet, Zustand, TanStack Query) into the API.

## Commands

Run from `dili-api/`:

- `pnpm install`
- `pnpm start:dev` — watch-mode dev server
- `pnpm build`
- `pnpm lint`
- `pnpm test` — unit tests
- `pnpm test:e2e` — API tests with a mocked Prisma provider; no database required
- Single test: `pnpm test -- <test-name>`
- `pnpm prisma:generate`, `pnpm prisma:migrate`, `pnpm prisma:deploy`, `pnpm prisma:seed`, `pnpm prisma:studio`
- Seed needs `ADMIN_*` plus `DATABASE_URL`, a migrated database and the same `BCRYPT_ROUNDS` setting.

## Testing notes

- Current tests cover env/CORS parsing, envelope responses, health, `/api` prefix and JSON 404s, the global validation pipe, Socket.IO connectivity, bcrypt, refresh-token utilities, OAuth verifier configuration, and the auth flows (admin login, errors, single session, refresh rotation/reuse, logout, Google/Apple registration/linking rules). They use a mocked `PrismaService` and overridden `OAuthVerifierService`; no PostgreSQL or provider network calls are required.
- Auth e2e tests use a stateful in-memory Prisma mock in `test/auth.e2e-spec.ts`; keep it aligned with any Prisma queries added to auth. 
- Cover the users API contract (query params, validation failures, role values, response shape) with e2e tests once the users module exists. Once migrations exist, run them against a dedicated test database, not the development one.
- Add gateway event tests and Socket.IO handshake-auth tests once realtime events/auth are defined.
