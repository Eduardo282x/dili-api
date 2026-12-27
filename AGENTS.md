# AGENTS.md

## Project

Dili API is the NestJS 12 backend for the Dili transport app (passengers and drivers). It lives in `dili-api`, a separate project from the `dili-web-mobile` monorepo, and serves the web and mobile clients.

- Use pnpm only. Do not run npm, yarn, or bun, and do not commit other lockfiles.
- The project uses CommonJS (`nest new --type cjs`), Jest for unit/e2e tests, and oxlint for linting.
- Runtime versions: Node 24 is used locally; NestJS 12 and Prisma 7 require Node 20.19+ (or 22.12+ / 24+).

## Current foundation

- Global HTTP prefix: `api`. Local base URL: `http://localhost:3000/api`.
- CORS is configured from `CORS_ORIGINS` (comma-separated `http(s)` origins). Development/test fall back to local Vite/Expo web origins (`localhost` and `127.0.0.1` on ports `5173`, `4173`, `8081`); production requires explicit origins. Wildcards are rejected. Socket.IO uses the same allowlist.
- `class-validator` + `class-transformer` are installed. `AppModule` registers a global `ValidationPipe` through `APP_PIPE` with `whitelist`, `forbidNonWhitelisted`, and `transform` enabled. DTOs for domain modules are still pending.
- All unmatched routes and errors return JSON, including paths outside `/api`.
- PostgreSQL is configured through Prisma 7 with the `pg` driver adapter (`@prisma/adapter-pg`). Versions are pinned to a compatible 7.10.1 set; do not mix in Prisma CLI 8.
- `prisma/schema.prisma` contains the initial `User` model aligned with the frontend contract (`id` UUID as string, `name`, unique `email`, `phone`, `role` values `passenger | driver | admin`). No migration is committed yet; the database and first migration are pending.
- `GET /api/health` checks the app and database and returns JSON (`200` or `503`).
- Socket.IO server packages (`@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io`) are installed. `RealtimeModule` exposes a connection-only gateway on the default namespace at `/socket.io`; no application events are defined yet.
- Auth and deployment are not decided. Do not introduce conventions for them until confirmed.

## Environment and database workflow

- Copy `.env.example` to `.env` (ignored, never commit it) and set the local PostgreSQL credentials. Required at boot: `DATABASE_URL`; optional: `PORT` (default `3000`), `NODE_ENV`, `CORS_ORIGINS`. Env is validated at startup with `class-validator`.
- `pnpm install` and `pnpm build` run `prisma generate`; the generated client lives in `src/generated/prisma` and is ignored by git. Regenerate with `pnpm prisma:generate` after schema changes.
- First migration once the database exists: `pnpm prisma:migrate --name init` (development). Production/CI migrations: `pnpm prisma:deploy`. Never run `migrate dev` against production.
- Prisma CLI reads `.env` through `prisma.config.ts` (`dotenv/config`); the Nest app reads it through `ConfigModule`.

## API contract with the frontend

The frontend consumes this API through Axios from `packages/shared` in `dili-web-mobile`. Domain names, field names, role values, and validation rules must stay aligned with `dili-web-mobile/packages/shared/src/services/users/users.interfaces.ts`.

Users endpoints expected by the clients (not implemented yet):

- `GET /api/users?search=&role=` returns `User[]`; `role` is omitted by the client when filtering by `all`.
- `GET /api/users/:id` returns `User`.
- `POST /api/users` accepts `UserFormValues` and returns the created `User`.
- `PATCH /api/users/:id` accepts a partial `UserFormValues` and returns the updated `User`.
- `DELETE /api/users/:id` returns no content.

Contract rules:

- `User` JSON fields: `id` (string), `name` (min 2 chars), `email` (valid email), `phone` (min 7 chars), `role`.
- `role` values are exactly `passenger | driver | admin`.
- Keep `id` as a string in JSON responses; do not rename fields (for example `userType` or `rider`).
- Error responses must be JSON with an HTTP error status; do not return HTML error pages.

## Realtime

- Both clients use `socket.io-client`, not raw WebSockets. Keep realtime on the NestJS Socket.IO gateway; do not add raw `ws` endpoints for client-facing realtime.
- The gateway currently only logs connections/disconnections. Location event names and payloads are not defined yet: define and document them before adding handlers, and keep matching types in the frontend shared package when available.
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
- `pnpm prisma:generate`, `pnpm prisma:migrate`, `pnpm prisma:deploy`, `pnpm prisma:studio`

## Testing notes

- Current tests cover env/CORS parsing, health responses, `/api` prefix and JSON 404s, the global validation pipe, and Socket.IO connectivity. They mock `PrismaService` and do not require PostgreSQL.
- Cover the users API contract (query params, validation failures, role values, response shape) with e2e tests once the users module exists. Once migrations exist, run them against a dedicated test database, not the development one.
- Add gateway event tests once realtime events are defined.
