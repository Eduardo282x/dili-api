# Dili API

Backend de Dili (app de transporte para pasajeros y conductores), construido con **NestJS 12 + Prisma 7 + PostgreSQL**, con validación de entrada mediante `class-validator` y Socket.IO para tiempo real.

## Requisitos

- Node.js 24 (NestJS 12 y Prisma 7 requieren Node 20.19+)
- pnpm 11
- PostgreSQL local (no se usa Docker)

## Puesta en marcha

```bash
pnpm install
```

1. Copiá `.env.example` a `.env` y ajustá `DATABASE_URL` con las credenciales de tu PostgreSQL local. El archivo `.env` no se versiona.
2. Creá la base `dili` (por ejemplo con `CREATE DATABASE dili;`). Todavía no hay migraciones en el repositorio; cuando exista la primera, ejecutá `pnpm prisma:migrate`.
3. Iniciá el servidor:

```bash
pnpm start:dev
```

- API: `http://localhost:3000/api`
- Health check: `GET http://localhost:3000/api/health`
- Socket.IO: `http://localhost:3000` (namespace por defecto, path `/socket.io`)

El servidor valida el entorno al arrancar y se conecta a PostgreSQL al iniciar, por lo que la base debe existir y ser accesible.

## Variables de entorno

| Variable        | Requerida | Descripción                                                                                                                                                    |
| --------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`      | No        | `development` (por defecto), `test` o `production`.                                                                                                            |
| `PORT`          | No        | Puerto HTTP, por defecto `3000`.                                                                                                                               |
| `DATABASE_URL`  | Sí        | URL de PostgreSQL, por ejemplo `postgresql://postgres:postgres@localhost:5432/dili`.                                                                           |
| `CORS_ORIGINS`  | En prod   | Orígenes permitidos separados por coma, sin path ni comodines. En development/test, si falta, se usan `localhost` y `127.0.0.1` en puertos `5173`, `4173` y `8081`. En production es obligatorio. |

## Scripts

| Comando                 | Descripción                                                              |
| ----------------------- | ------------------------------------------------------------------------ |
| `pnpm start:dev`        | Servidor en modo watch.                                                  |
| `pnpm build`            | Genera Prisma Client y compila a `dist/`.                                |
| `pnpm start:prod`       | Ejecuta la build (`node dist/main`).                                     |
| `pnpm lint`             | oxlint con chequeo de tipos.                                             |
| `pnpm test`             | Tests unitarios (Jest).                                                  |
| `pnpm test:e2e`         | Tests e2e con Prisma mockeado; no requieren base de datos.               |
| `pnpm test -- <nombre>` | Ejecuta un test unitario puntual.                                        |
| `pnpm format`           | Formatea `src/`, `test/` y `prisma.config.ts` con Prettier.              |
| `pnpm prisma:generate`  | Regenera el cliente en `src/generated/prisma` (ignorado por git).        |
| `pnpm prisma:migrate`   | Crea y aplica migraciones en desarrollo (`prisma migrate dev`).           |
| `pnpm prisma:deploy`    | Aplica migraciones en producción/CI (`prisma migrate deploy`).            |
| `pnpm prisma:studio`    | Abre Prisma Studio.                                                      |

## Prisma y base de datos

- Esquema: `prisma/schema.prisma`.
- Configuración del CLI: `prisma.config.ts` (lee `.env` con `dotenv/config`).
- **No hay migraciones creadas todavía.** Cuando definas la base, generá la primera con:

```bash
pnpm prisma:migrate --name init
```

- El cliente se genera automáticamente en `pnpm install` y `pnpm build`. En producción/CI, aplicá `pnpm prisma:deploy` antes de iniciar la app.

### Modelo de datos

- **Identidad y acceso:** `User` (rol único `passenger | driver | admin`, nombres, apellidos, cédula única, email único, teléfono, estado), `UserCredential` (hash de contraseña solo para admin), `OAuthAccount` (`google`/`apple`), `UserSession` (una fila por usuario para impedir dos sesiones activas) y `UserAddress` (direcciones guardadas, con una principal).
- **Conductores:** `DriverPaymentMethod` con datos de cobro por método (`cash`, `zelle`, `bank_transfer`, `mobile_payment`, `binance`), `VehicleType` (Moto, Carro…), `Vehicle`, `DriverVehicle` (relación conductor-vehículo) y `TransportModality` + `ModalityVehicleType` (tipo de servicio `passenger`/`delivery` y cobro `standard`/`taximeter`).
- **Viajes:** `Trip` con pasajero, conductor, modalidad, vehículo, origen/destino (dirección y coordenadas), distancia/duración estimada y real, precio estimado y pagado, estado y marcas de tiempo.
- **Pagos:** `BcvExchangeRate` (una tasa VES/USD por fecha desde dolar-bcv), `Payment` (un pago por viaje; métodos `cash`, `zelle`, `bank_transfer`, `mobile_payment`, `binance`; tasa BCV y equivalente en VES como referencia) y `PaymentTransaction` (cargos, reembolsos y ajustes). Toda la contabilidad es en USD.
- **Mensajería:** `Conversation` (`trip` o `support`; las de viaje son únicas por `tripId`), `ConversationParticipant` y `Message` (`text`, `image` o `system`).
- **Anuncios:** `Advertisement` con título, imagen, URL de redirección, duración, vigencia, prioridad, estado y un `placement` opcional para la etapa de frontend.
- Restricciones que Prisma no expresa en el esquema (índices únicos parciales para dirección principal, método de pago por defecto y vehículo principal; CHECKs de coordenadas, fechas, importes, `passengerId <> driverId` y reglas de `Conversation`) deben agregarse en el SQL de la primera migración.

## Alcance actual

- `GET /api/health` verifica la aplicación y la base de datos; responde `200` con `{ "status": "ok", "database": "up" }` o `503` con `{ "status": "error", "database": "down" }`.
- CORS con allowlist explícita por entorno, prefijo global `api`, `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`) y respuestas de error siempre en JSON.
- Socket.IO conectado al mismo servidor HTTP con la misma allowlist de CORS. El gateway `RealtimeGateway` solo registra conexiones y desconexiones: **no hay eventos de negocio definidos** (por ejemplo, ubicación o mensajes) hasta que se documenten sus nombres y payloads.
- Esquema de base de datos definido en Prisma (sin migración aplicada).
- Pendientes: migración inicial, módulos de dominio (empezando por `users`) con sus DTOs, autenticación, eventos de tiempo real y despliegue.

## Estructura

```text
src/
├─ config/        # Validación de entorno y resolución de CORS
├─ health/        # GET /api/health
├─ prisma/        # PrismaModule y PrismaService (adaptador pg)
├─ realtime/      # Gateway Socket.IO y adaptador con CORS
├─ generated/     # Cliente Prisma generado (ignorado por git)
├─ app.module.ts  # ConfigModule, ValidationPipe global y módulos
├─ app.setup.ts   # Prefijo, CORS, adaptador Socket.IO, 404 JSON
└─ main.ts
```

Para el frontend web, apuntá `VITE_API_URL` a `http://localhost:3000/api` o configurá un proxy de Vite hacia esa URL. El fallback relativo `/api` no llega al backend sin proxy.
