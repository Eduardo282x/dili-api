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

1. Copiá `.env.example` a `.env` y ajustá `DATABASE_URL`, `JWT_ACCESS_SECRET` (mínimo 32 caracteres) y, si vas a usar login social, `GOOGLE_CLIENT_IDS` y `APPLE_CLIENT_IDS`. El archivo `.env` no se versiona.
2. Creá la base `dili` (por ejemplo con `CREATE DATABASE dili;`). Todavía no hay migraciones en el repositorio; cuando exista la primera, ejecutá `pnpm prisma:migrate --create-only --name init`, agregá los índices parciales/CHECKs indicados abajo, aplicá la migración y luego ejecutá `pnpm prisma:seed` para crear el admin inicial.
3. Iniciá el servidor:

```bash
pnpm start:dev
```

- API: `http://localhost:3000/api`
- Health check: `GET http://localhost:3000/api/health`
- Socket.IO: `http://localhost:3000` (namespace por defecto, path `/socket.io`)

El servidor valida el entorno al arrancar y se conecta a PostgreSQL al iniciar, por lo que la base debe existir y ser accesible.

## Variables de entorno

| Variable                 | Requerida      | Descripción                                                                                                                                                    |
| ------------------------ | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`               | No             | `development` (por defecto), `test` o `production`.                                                                                                            |
| `PORT`                   | No             | Puerto HTTP, por defecto `3000`.                                                                                                                               |
| `DATABASE_URL`           | Sí             | URL de PostgreSQL, por ejemplo `postgresql://postgres:postgres@localhost:5432/dili`.                                                                           |
| `CORS_ORIGINS`           | En prod        | Orígenes permitidos separados por coma, sin path ni comodines. En development/test, si falta, se usan `localhost` y `127.0.0.1` en puertos `5173`, `4173` y `8081`. En production es obligatorio. |
| `JWT_ACCESS_SECRET`      | Sí             | Secreto de firma de access tokens y tokens temporales de registro. Mínimo 32 caracteres.                                                                       |
| `JWT_ISSUER`             | No             | Issuer de los JWT, por defecto `dili-api`.                                                                                                                     |
| `JWT_AUDIENCE`           | No             | Audience de los JWT, por defecto `dili-clients`.                                                                                                               |
| `JWT_ACCESS_TTL_MINUTES` | No             | Vigencia del access token en minutos, por defecto `15`.                                                                                                        |
| `REFRESH_TOKEN_TTL_DAYS` | No             | Vigencia absoluta de la sesión/refresh token en días, por defecto `30`.                                                                                        |
| `BCRYPT_ROUNDS`          | No             | Rondas de bcrypt, por defecto `12` (rango `10–15`).                                                                                                            |
| `GOOGLE_CLIENT_IDS`      | En prod        | IDs de cliente de Google permitidos como `aud`, separados por coma. Si falta en development, el endpoint Google responde `503`.                                 |
| `APPLE_CLIENT_IDS`       | En prod        | Bundle ID / service IDs de Apple permitidos como `aud`, separados por coma. Si falta en development, el endpoint Apple responde `503`.                          |
| `ADMIN_*`                | Solo seed      | `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`, `ADMIN_NATIONAL_ID`, `ADMIN_PHONE`: datos del admin que crea/actualiza `pnpm prisma:seed`. |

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
| `pnpm prisma:seed`      | Crea o actualiza el admin inicial con los datos `ADMIN_*` (bcrypt).        |
| `pnpm prisma:studio`    | Abre Prisma Studio.                                                      |

## Prisma y base de datos

- Esquema: `prisma/schema.prisma`.
- Configuración del CLI: `prisma.config.ts` (lee `.env` con `dotenv/config`).
- **No hay migraciones creadas todavía.** Cuando definas la base, generá la primera con:

```bash
pnpm prisma:migrate --create-only --name init
```

Antes de aplicarla, agregá al SQL los índices únicos parciales (dirección principal, método de pago por defecto, vehículo principal) y los CHECKs de coordenadas, fechas, importes, `passengerId <> driverId` y reglas de `Conversation`. Después aplicá con `pnpm prisma:migrate` y ejecutá `pnpm prisma:seed` para crear el administrador inicial.

- El cliente se genera automáticamente en `pnpm install` y `pnpm build`. En producción/CI, aplicá `pnpm prisma:deploy` antes de iniciar la app.
- El seed usa `ADMIN_*` y `BCRYPT_ROUNDS`. Nunca usa credenciales por defecto: si faltan variables, falla. Si el email ya pertenece a un usuario no-admin, también falla para no promover cuentas por accidente.

### Modelo de datos

- **Identidad y acceso:** `User` (rol único `passenger | driver | admin`, nombres, apellidos, cédula única, email único, teléfono, estado), `UserCredential` (hash de contraseña solo para admin), `OAuthAccount` (`google`/`apple`), `UserSession` (una fila por usuario para impedir dos sesiones activas), `UserAddress` (direcciones guardadas, con una principal), `PassengerPreference` (preferencias de viaje del pasajero) y `PassengerContact` (familiares/amigos para los que el pasajero puede pedir viajes).
- **Conductores:** `DriverPaymentMethod` con datos de cobro por método (`cash`, `zelle`, `bank_transfer`, `mobile_payment`, `binance`), `VehicleType` (Moto, Carro…), `Vehicle` (incluye `preferences` JSONB con características como aire acondicionado, música, `petFriendly` y `childSeat`), `DriverVehicle` (relación conductor-vehículo) y `TransportModality` + `ModalityVehicleType` (tipo de servicio `passenger`/`delivery` y cobro `standard`/`taximeter`).
- **Viajes:** `Trip` con pasajero (`passengerId`, siempre el titular que solicita y paga), contacto beneficiario opcional (`passengerContactId`) y snapshot de sus datos (`bookedForFirstName`, `bookedForLastName`, `bookedForPhone`), conductor, modalidad, vehículo, origen/destino (dirección y coordenadas), distancia/duración estimada y real, precio estimado y pagado, estado, marcas de tiempo y snapshot de preferencias (`passengerPreferences`).
- **Pagos:** `BcvExchangeRate` (una tasa VES/USD por fecha desde dolar-bcv), `Payment` (un pago por viaje; métodos `cash`, `zelle`, `bank_transfer`, `mobile_payment`, `binance`; tasa BCV y equivalente en VES como referencia) y `PaymentTransaction` (cargos, reembolsos y ajustes). Toda la contabilidad es en USD.
- **Mensajería:** `Conversation` (`trip` o `support`; las de viaje son únicas por `tripId`), `ConversationParticipant` y `Message` (`text`, `image` o `system`).
- **Anuncios:** `Advertisement` con título, imagen, URL de redirección, duración, vigencia, prioridad, estado y un `placement` opcional para la etapa de frontend.
- Restricciones que Prisma no expresa en el esquema (índices únicos parciales para dirección principal, método de pago por defecto y vehículo principal; CHECKs de coordenadas, fechas, importes, `passengerId <> driverId` y reglas de `Conversation`) deben agregarse en el SQL de la primera migración. Si se van a filtrar vehículos por características JSON, agregar también un índice GIN sobre `vehicles.preferences`.

### Preferencias de viaje

- `passenger_preferences` guarda **una fila por pasajero** (`user_id` único) con sus preferencias por defecto en `preferences` (JSONB). Solo aplica a usuarios con rol `passenger`.
- `vehicles.preferences` (JSONB) guarda las características del vehículo; pueden editarlo tanto el conductor como un administrador cuando exista el módulo de vehículos.
- `trips.passenger_preferences` (JSONB) guarda el snapshot usado en el viaje: si al solicitar se envían preferencias puntuales se usa ese override; si no, se copian las preferencias guardadas del pasajero. Editar el perfil después no altera viajes anteriores.

Claves conocidas por ahora (se validan en DTOs; el JSONB permite agregar claves nuevas sin migrar):

```json
// Pasajero
{
  "airConditioning": true,
  "quietRide": false,
  "music": true,
  "musicVolume": "moderate",
  "musicGenre": "salsa",
  "petFriendly": true,
  "childSeat": false
}
```

```json
// Vehículo
{
  "airConditioning": true,
  "music": true,
  "petFriendly": true,
  "childSeat": false
}
```

- `musicVolume`: `soft | moderate | high` (solo aplica si `music` es `true`).
- `quietRide` significa sin conversación; puede combinarse con música.
- Claves desconocidas deben rechazarse en los DTOs hasta que exista el catálogo dinámico y las tablas de referencia.

### Contactos para reservar viajes (`passenger_contacts`)

- `PassengerContact` guarda personas sin cuenta propia (familiares, amistades) para las que un pasajero puede solicitar un viaje. Campos: `userId` (dueño de la agenda), `firstName`, `lastName`, `phone`, `relationship` opcional (`familiar`, `amigo`, `otro`, etc.), `deletedAt` para ocultarlo sin romper historial.
- Solo los usuarios con rol `passenger` pueden tener contactos; cada usuario solo ve y usa los suyos.
- `Trip.passengerId` sigue siendo el titular que solicita y paga. Si el viaje es para otra persona, se envía `passengerContactId` y el servicio valida que el contacto pertenezca a ese `passengerId`; además copia `firstName`, `lastName` y `phone` a `bookedForFirstName`, `bookedForLastName` y `bookedForPhone` como snapshot para el conductor.
- Si `passengerContactId` es `null`, el viaje es para el propio titular. Si el contacto se edita o elimina después, el viaje conserva el snapshot; la FK usa `onDelete: SetNull`.
- La conversación y el pago pertenecen al titular, no al contacto.

## Autenticación y respuestas

Todas las respuestas HTTP (éxito y error) usan el mismo sobre:

```json
{ "success": true, "message": "OK", "statusCode": 200, "data": {} }
```

Los errores usan `success: false`, el `message` legible y `statusCode`; `data` contiene detalles como `{ "errors": [...] }` en validaciones o `{}` si no hay datos adicionales. Los 404 fuera de `/api` y los errores no controlados también siguen esta estructura. El cliente Axios de `@dili/shared` desenvuelve `data` para que los servicios existentes sigan recibiendo sus tipos de dominio.

### Endpoints

| Endpoint                         | Acceso          | Descripción                                                                 |
| -------------------------------- | --------------- | --------------------------------------------------------------------------- |
| `POST /api/auth/login`           | Público         | Login principal de administrador con email + contraseña (bcrypt).           |
| `POST /api/auth/google`          | Público         | Valida un ID token de Google y devuelve tokens o `registrationRequired`.     |
| `POST /api/auth/apple`           | Público         | Valida un identity token de Apple y devuelve tokens o `registrationRequired`.|
| `POST /api/auth/social/complete` | Token temporal  | Completa nombres, cédula, teléfono y rol (`passenger`/`driver`) y crea la sesión. |
| `POST /api/auth/refresh`         | Refresh token   | Rota el refresh token y emite un nuevo access token.                        |
| `POST /api/auth/logout`          | Bearer          | Revoca la sesión actual.                                                    |
| `GET /api/auth/me`               | Bearer          | Devuelve el usuario seguro y el resumen de la sesión actual.                |

- **Login principal:** solo `admin`, estado `active`, con `UserCredential.passwordHash` verificado con bcrypt. Los errores de credenciales responden siempre `401 Invalid email or password`.
- **Google/Apple:** el cliente envía `{ idToken, nonce?, device }`. `idToken` es el ID token de Google o el identity token de Apple. Se verifica firma, `iss`, `aud`, `exp` y `nonce` (si el token lo incluye debe enviarse). Los administradores nunca pueden entrar por login social.
- **Registro social:** un usuario nuevo recibe `{ registrationRequired: true, registrationToken, expiresIn }`; el token dura 10 minutos. Si la cuenta OAuth ya existe, inicia sesión. Si el email verificado pertenece a un pasajero/conductor con email verificado, se vincula; si no está verificado, responde `409`. Al completar el registro se crea `User` + `OAuthAccount` y la sesión en una transacción.
- **Tokens:** access token JWT (`Bearer`, 15 minutos por defecto) con `sub`, `sid` y `role`; refresh token opaco con formato `sessionId.secreto`, guardado solo como SHA-256 en `UserSession.refreshTokenHash`. El refresh se devuelve en el JSON (no hay cookies).
- **Sesión única:** cada login elimina la sesión anterior y crea una nueva con otro `sid`. El guard global valida el JWT contra `UserSession` en cada request, por lo que el dispositivo anterior queda invalido de inmediato, tanto para access como para refresh.
- **Rate limiting:** `@nestjs/throttler` aplica límites globales y más estrictos en login, registro social y refresh.

## Alcance actual

- Autenticación completa (admin con bcrypt, Google/Apple por ID token, refresh, logout, `/me`, guards `JwtAuthGuard`/`RolesGuard`, sesión única) y sobre global de respuestas.
- `GET /api/health` verifica la aplicación y la base de datos; devuelve el mismo sobre con `data: { status: 'ok', database: 'up' }` o `503` con `data: { status: 'error', database: 'down' }`.
- CORS con allowlist explícita por entorno, prefijo global `api`, `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`) y respuestas de error siempre en JSON.
- Socket.IO conectado al mismo servidor HTTP con la misma allowlist de CORS. El gateway `RealtimeGateway` solo registra conexiones y desconexiones: **no hay eventos de negocio definidos** (por ejemplo, ubicación o mensajes) ni autenticación de handshake todavía.
- Esquema de base de datos definido en Prisma (sin migración aplicada).
- Pendientes: migración inicial, módulos de dominio (empezando por `users`) con sus DTOs, integración de login en frontend, auth del handshake Socket.IO, eventos de tiempo real y despliegue.

## Estructura

```text
src/
├─ auth/          # Login admin/OAuth, tokens, guards, decoradores y DTOs
├─ common/http/   # Sobre de respuesta, interceptor y filtro global de errores
├─ config/        # Validación de entorno y resolución de CORS
├─ health/        # GET /api/health
├─ prisma/        # PrismaModule y PrismaService (adaptador pg)
├─ realtime/      # Gateway Socket.IO y adaptador con CORS
├─ generated/     # Cliente Prisma generado (ignorado por git)
├─ app.module.ts  # ConfigModule, ValidationPipe, guards, filtros y módulos
├─ app.setup.ts   # Prefijo, CORS, adaptador Socket.IO, 404 JSON
└─ main.ts
```

Para el frontend web, apuntá `VITE_API_URL` a `http://localhost:3000/api` o configurá un proxy de Vite hacia esa URL. El fallback relativo `/api` no llega al backend sin proxy.
