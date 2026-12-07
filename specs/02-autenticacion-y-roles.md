# SPEC 02 — Autenticación con JWT, guards y roles

> **Estado:** Implementado
> **Depende de:** SPEC 00, SPEC 01
> **Fecha:** 2026-12-07
> **Objetivo:** Agregar a la API `POST /auth/login` con JWT firmado solo por el servidor, y guards globales que exigen el token en todos los endpoints y restringen por rol (HU-03 en la API y HU-04 #4).

## Por qué existe esta spec

La SPEC 00 ya fijó lo grande: secreto solo en el servidor (decisión 1), mensaje único de credenciales (3),
expiración de `8h` (4), `POST` con body y `GET` que responde `405` (5), `Authorization: Bearer` (6) y CORS
por `CORS_ORIGIN` (12). Esta spec decide **cómo se implementa**: el contrato exacto del login, cómo se aplican
los guards, de dónde sale el rol y cómo se prueban el 401 y el 403 antes de que existan los endpoints de
productos (SPEC 03). También agrega dos protecciones que la SPEC 00 no menciona: un límite de intentos de login
y la igualación de tiempos entre "usuario inexistente" y "clave incorrecta".

## Alcance

**Dentro:**

- `POST /auth/login` con body `{ username, password }`. Responde el token y los datos del usuario.
- `GET /auth/login`: responde `405` con el header `Allow: POST` y un mensaje que remite al README (decisión 5).
- `GET /auth/me`: devuelve el usuario del token. Es el primer endpoint protegido y le sirve al Front para validar
  la sesión.
- `JwtAuthGuard` y `RolesGuard` globales (`APP_GUARD`), con los decoradores `@Public()`, `@Roles()` y
  `@CurrentUser()`.
- Límite de intentos con `@nestjs/throttler`, **solo** en `POST /auth/login`: 5 por minuto por IP.
- `ValidationPipe` global con `class-validator`, y CORS con `CORS_ORIGIN`, en una función `configureApp` que
  comparten `main.ts` y las pruebas e2e.
- `UsersModule` con `UsersService.findByEmail`.
- Borrar el `GET /` del andamiaje de Nest (`AppController`, `AppService` y sus pruebas).
- `.env` y `.env.example`: `JWT_EXPIRES_IN=8h` (el valor de la decisión 4) y `CORS_ORIGIN`.
- Pruebas: unitarias de `AuthService` y e2e de login, guards y roles **sin base de datos**.
- `README.md`: sección "Autenticación" con un ejemplo de login, y las desviaciones en "Supuestos y decisiones".
- Actualizar la SPEC 00: `GET /auth/me` en la tabla de endpoints y `429` en los códigos de respuesta.

**Fuera (para specs futuras):**

- Endpoints de productos y de categorías, con sus `@Roles` (SPEC 03). Aquí el 403 se prueba con un controlador de
  prueba que solo existe en el e2e.
- El filtro global de errores con `requestId` (SPEC 03). Aquí los errores usan el formato por defecto de Nest.
- Login, logout, sesión en `localStorage` y ocultar acciones en el Front (SPEC 04).
- Refresh tokens, revocación de tokens y logout del lado del servidor. El logout es borrar el token en el Front.
- Registro de usuarios, cambio y recuperación de contraseña, y administración de usuarios.
- El `/health` público (SPEC 06).
- Límite de tasa en endpoints distintos del login.

## Modelo de datos

No hay tablas ni migraciones nuevas: se usa la tabla `users` de la SPEC 01 (`email`, `password_hash`, `role`).

Contrato del login:

```
POST /auth/login
Content-Type: application/json
{ "username": "admin@prueba.local", "password": "Admin123!" }

200
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "expiresIn": "8h",
  "user": { "id": 1, "email": "admin@prueba.local", "role": "admin" }
}
```

- `username` lleva el email. Conserva el nombre del parámetro del PDF.
- Antes de buscar al usuario, el `username` pasa por `trim` y minúsculas. La contraseña nunca se toca.
- `expiresIn` es el valor de `JWT_EXPIRES_IN`, tal cual.

Tipos nuevos en `api/src/auth/auth-user.ts`:

```ts
interface JwtPayload { sub: number; email: string; role: UserRole }  // lo que se firma
interface AuthUser   { id: number;  email: string; role: UserRole }  // lo que queda en request.user
```

El token se firma con `HS256` y `JWT_SECRET` del `.env` de la API. Al verificar, solo se acepta `HS256`. El
header `X-Jwt-Secret` del PDF se ignora (decisión 1). El rol sale del token y no se consulta la BD en cada
petición.

Respuestas de error (cuerpo por defecto de Nest: `statusCode`, `message` y `error`):

| Caso | Código | `message` |
|---|---|---|
| Body sin `username` o sin `password`, o con campos extra | 400 | Mensajes de `class-validator` en español |
| Usuario inexistente o contraseña incorrecta | 401 | `Usuario o contraseña incorrectos` |
| Sin header, sin `Bearer`, token mal formado o con firma inválida | 401 | `No autenticado` |
| Token expirado | 401 | `La sesión expiró, inicia sesión de nuevo` |
| Rol sin permiso | 403 | `No tienes permiso para realizar esta acción` |
| `GET /auth/login` | 405 | `El login se hace con POST /auth/login y las credenciales en el body (JSON), no en la URL. Ver README, "Supuestos y decisiones".` |
| Sexto intento de login en un minuto desde la misma IP | 429 | `Demasiados intentos de inicio de sesión, espera un minuto` |

Reglas de `LoginDto`: `username` y `password` son `string`, no vacíos, con un máximo de 255 y 128 caracteres.
Los límites evitan que alguien mande a bcrypt un string de megabytes.

Archivos nuevos en `api/src/`:

| Archivo | Contenido |
|---|---|
| `app.setup.ts` | `configureApp(app)`: `ValidationPipe` global y `enableCors` |
| `users/users.module.ts`, `users/users.service.ts` | `findByEmail(email)` |
| `auth/auth.module.ts` | `JwtModule`, `ThrottlerModule` y los dos `APP_GUARD` |
| `auth/auth.controller.ts` | `POST /auth/login`, `GET /auth/login` (405) y `GET /auth/me` |
| `auth/auth.service.ts`, `auth/auth.service.spec.ts` | `login(username, password)` y sus pruebas |
| `auth/dto/login.dto.ts` | `LoginDto` |
| `auth/auth-user.ts` | `JwtPayload` y `AuthUser` |
| `auth/guards/jwt-auth.guard.ts` | Lee `Authorization: Bearer`, verifica y llena `request.user` |
| `auth/guards/roles.guard.ts` | Compara `request.user.role` con `@Roles()` |
| `common/decorators/public.decorator.ts` | `@Public()` |
| `common/decorators/roles.decorator.ts` | `@Roles(...roles: UserRole[])` |
| `common/decorators/current-user.decorator.ts` | `@CurrentUser()`, que devuelve el `AuthUser` |
| `../test/auth.e2e-spec.ts` | Pruebas e2e de login, guards, roles, 405 y 429 |

Se borran `app.controller.ts`, `app.service.ts`, `app.controller.spec.ts` y `test/app.e2e-spec.ts`.

Variables en `.env` y `.env.example` (versionados):

```
JWT_EXPIRES_IN=8h                    # antes 1h (decisión 4 de la SPEC 00)
CORS_ORIGIN=http://localhost:3001
```

## Plan de implementación

Todos los comandos se ejecutan en `api/`, salvo que se indique otra cosa. Un commit por paso.

1. **Actualizar la SPEC 00.** Agregar `GET /auth/me` (admin, manager) a la tabla de endpoints y `429` (límite de
   intentos de login) a "Códigos de respuesta". Así esta spec no contradice a la 00.
2. **Dependencias y variables.** Instalar `@nestjs/jwt`, `@nestjs/throttler`, `class-validator` y
   `class-transformer`. En `.env` y `.env.example`: `JWT_EXPIRES_IN=8h` y `CORS_ORIGIN=http://localhost:3001`.
   Prueba: `npm run build` compila.
3. **`configureApp` y limpieza del andamiaje.** Crear `app.setup.ts` con
   `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` y
   `enableCors({ origin: CORS_ORIGIN ?? 'http://localhost:3001' })`, y llamarla desde `main.ts`. Borrar
   `AppController`, `AppService`, `app.controller.spec.ts` y `test/app.e2e-spec.ts`. Prueba: `npm run start:dev`
   arranca, `GET /` responde 404 y un preflight `OPTIONS` con `Origin: http://localhost:3001` devuelve
   `Access-Control-Allow-Origin: http://localhost:3001`.
4. **`UsersModule`.** `UsersService.findByEmail(email)` con `Repository<User>`. Exporta el servicio. Prueba:
   `npm run build` compila.
5. **Decoradores y tipos.** `@Public()`, `@Roles()` y `@CurrentUser()` en `common/decorators/`, y `JwtPayload` y
   `AuthUser` en `auth/auth-user.ts`. Prueba: `npm run build` compila.
6. **`AuthService.login`.** Crear `AuthModule` con `JwtModule.registerAsync`: secreto `JWT_SECRET`, `HS256` al firmar
   y al verificar, y `expiresIn` desde `JWT_EXPIRES_IN`. Si `JWT_SECRET` falta o está vacío, la API no arranca y
   el error lo nombra. `login` normaliza el `username` y busca al usuario. Si no existe, corre `bcrypt.compare`
   contra un hash ficticio fijo de costo 10 y descarta el resultado (mismo tiempo que una clave incorrecta).
   Ambos casos lanzan `UnauthorizedException('Usuario o contraseña incorrectos')`. Si la clave es correcta, firma
   `{ sub, email, role }` y devuelve el contrato de arriba. `auth.service.spec.ts` con un repositorio simulado:
   credenciales correctas, clave incorrecta, usuario inexistente (mismo mensaje y `compare` llamado igual),
   `username` con espacios y mayúsculas, y que el payload no lleva el hash. Prueba: `npm test` en verde.
7. **Guards globales y `GET /auth/me`.** `JwtAuthGuard`: si la ruta es `@Public()`, deja pasar. Si no, exige
   `Authorization: Bearer <token>`, lo verifica con `JwtService.verifyAsync`, distingue `TokenExpiredError` y llena
   `request.user` con un `AuthUser`. `RolesGuard`: sin `@Roles()` deja pasar a cualquier usuario autenticado. Con
   `@Roles()`, responde 403 si el rol no está en la lista. Registrarlos como `APP_GUARD` en `AuthModule`, en ese
   orden. Agregar `AuthController` con `GET /auth/me`, que devuelve `@CurrentUser()`. Prueba: `curl` a
   `/auth/me` sin token responde 401 `No autenticado`.
8. **`POST /auth/login` y `GET /auth/login`.** `POST` con `@Public()`, `LoginDto` y `@HttpCode(200)`. `GET` con
   `@Public()`, `@Header('Allow', 'POST')`, que lanza un `HttpException` 405 con el mensaje de la tabla sin leer
   la query. Prueba: el `curl` del README devuelve el token y `/auth/me` con ese token responde 200.
9. **Límite de intentos.** `ThrottlerModule.forRoot` con `ttl` de 60 000 ms, `limit` 5 y el mensaje en español
   (`errorMessage`). `ThrottlerGuard` **solo** en `POST /auth/login` (`@UseGuards`), no global. Prueba: el sexto
   `POST` seguido desde la misma IP responde 429.
10. **Pruebas e2e.** `test/auth.e2e-spec.ts` levanta `ConfigModule`, `AuthModule` y un `TestController`
    (`GET /test/any` sin `@Roles` y `GET /test/admin` con `@Roles(UserRole.Admin)`), y aplica `configureApp`.
    El repositorio de `User` se sustituye por uno en memoria con `admin` y `manager` (hashes bcrypt reales), así
    no necesita BD. Los tokens para probar los guards se firman con `JwtService` y no con el login, para no
    gastar intentos. La prueba del 429 levanta su propia app, así no comparte el contador. Cubre todos los
    códigos de la tabla de errores. Prueba: `npm run test:e2e` en verde con la BD apagada.
11. **README.** Agregar la sección "Autenticación": el `curl` de login, el uso de `Authorization: Bearer`,
    `GET /auth/me`, la expiración de `8h` y el límite de 5 intentos por minuto. En "Supuestos y decisiones", una
    entrada por cada desviación con el qué, el riesgo y la alternativa: secreto solo en el servidor
    (`X-Jwt-Secret` ignorado), mensaje único y tiempos igualados, expiración, `POST` en lugar de `GET` (405),
    token en `Authorization` y no en el body, CORS por `CORS_ORIGIN`, rol leído del token y límite de intentos.

## Criterios de aceptación

- [x] `curl -X POST localhost:3000/auth/login -H 'Content-Type: application/json' -d '{"username":"admin@prueba.local","password":"Admin123!"}'`
      responde 200 con `accessToken`, `expiresIn: "8h"` y `user.role: "admin"`.
- [x] El payload del token decodificado tiene `sub`, `email`, `role`, `iat` y `exp`, con `exp - iat = 28800`. Su
      header dice `"alg":"HS256"`. No contiene el hash ni la contraseña.
- [x] El login de `manager@prueba.local` / `Manager123!` devuelve `user.role: "manager"`.
- [x] Una clave incorrecta y un usuario inexistente responden 401 con el **mismo** cuerpo exacto:
      `Usuario o contraseña incorrectos`.
- [x] En `auth.service.spec.ts`, con un usuario inexistente se llama a `bcrypt.compare` una vez.
- [x] `"username": "  ADMIN@Prueba.local "` con la clave correcta responde 200.
- [x] Un body sin `password` responde 400, y un body con un campo extra (`"role":"admin"`) también responde 400.
- [x] `GET /auth/login?username=admin@prueba.local&password=Admin123!` responde 405, con el header `Allow: POST`
      y el mensaje que remite al README. No devuelve token aunque las credenciales sean correctas.
- [x] El sexto `POST /auth/login` en menos de un minuto desde la misma IP responde 429 con
      `Demasiados intentos de inicio de sesión, espera un minuto`, aunque las credenciales sean correctas.
- [x] `GET /auth/me` sin token responde 401 `No autenticado`. Con `Authorization: Basic …` o con un token
      alterado, también.
- [x] `GET /auth/me` con un token válido responde 200 con `{ id, email, role }`.
- [x] Un token firmado con otro secreto y enviado junto con `X-Jwt-Secret: <ese secreto>` responde 401.
- [x] Un token expirado responde 401 `La sesión expiró, inicia sesión de nuevo`.
- [x] En el e2e, un token de `manager` en `GET /test/admin` responde 403 con
      `No tienes permiso para realizar esta acción`. Uno de `admin` responde 200, y uno de `manager` en
      `GET /test/any` también.
- [x] `GET /` responde 404: el endpoint del andamiaje ya no existe.
- [x] Un preflight `OPTIONS /auth/login` con `Origin: http://localhost:3001` devuelve
      `Access-Control-Allow-Origin: http://localhost:3001`. Con `Origin: http://evil.example` no devuelve ese header.
- [x] Con `JWT_SECRET=` (vacío) en el entorno, `npm run start` termina con un error que nombra `JWT_SECRET`.
- [x] `.env` y `.env.example` tienen `JWT_EXPIRES_IN=8h` y `CORS_ORIGIN=http://localhost:3001`.
- [x] `npm test` pasa, y `npm run test:e2e` pasa con la BD apagada (`docker compose stop`).
- [x] `npm run build` y `npm run lint` pasan sin errores.
- [x] El `README.md` tiene la sección "Autenticación" con el `curl` de login, y una entrada en "Supuestos y
      decisiones" por cada desviación del paso 11.
- [x] La SPEC 00 incluye `GET /auth/me` y el código `429`.

## Decisiones tomadas y descartadas

- **Sí:** body `{ username, password }`, donde `username` es el email. Conserva el nombre del parámetro del PDF.
- **No:** `{ email, password }`. Es más fiel a la BD, pero aleja el contrato del enunciado sin ganar nada.
- **Sí:** la respuesta incluye `expiresIn` y `user` (`id`, `email`, `role`). El Front oculta acciones por rol sin
  decodificar el JWT.
- **No:** responder solo `{ accessToken }`. Obligaría al Front a decodificar el payload.
- **Sí:** guards globales con `APP_GUARD` y `@Public()` para lo público. Si se olvida un decorador, el endpoint
  queda cerrado, no abierto.
- **No:** `@UseGuards` en cada controlador. Si se olvida, el endpoint queda abierto.
- **Sí:** `@nestjs/jwt` y un guard propio de unas 25 líneas. Es una sola dependencia, es fácil de explicar en vivo
  y es el enfoque principal de la documentación de Nest.
- **No:** Passport (`@nestjs/passport` y `passport-jwt`). Suma tres dependencias y más indirección para defender.
- **Sí:** el rol sale del token. Es stateless y no hace una consulta por petición. Un cambio de rol o un usuario
  borrado se aplica en el siguiente login, con un máximo de 8 h de desfase. Queda documentado.
- **No:** buscar al usuario en la BD en cada petición. Detecta cambios al instante, pero no hay administración de
  usuarios en la app (está fuera del alcance del PDF), así que el caso no se da.
- **Sí:** `HS256` fijo al firmar y al verificar. Un token con otro algoritmo (`none`, por ejemplo) se rechaza.
- **Sí:** `GET /auth/me`. Da un endpoint protegido real para probar el 401 con `curl`, y el Front lo usa para
  validar la sesión al cargar.
- **Sí:** pruebas e2e sin BD, con el repositorio de usuarios en memoria y un controlador de prueba con
  `@Roles(admin)`. El 403 se prueba de punta a punta sin esperar a la SPEC 03.
- **No:** solo pruebas unitarias de los guards con un `ExecutionContext` simulado. No prueban el orden de los
  guards ni el registro global.
- **Sí:** `ValidationPipe` global y CORS en esta spec, dentro de `configureApp`. El login es el primer endpoint
  que los necesita, y el e2e usa la misma configuración que `main.ts`.
- **Sí:** `forbidNonWhitelisted`. Un campo extra en el body (`role`, `addedBy`) es un 400 y no se descarta en
  silencio. Así un cliente no cree que mandó algo que la API ignoró.
- **Sí:** límite de 5 intentos por minuto por IP, solo en `POST /auth/login`. Frena la fuerza bruta contra las
  contraseñas. Cuenta también los logins correctos, porque el guard actúa antes de validar las credenciales.
- **No:** un límite global. El CRUD podría responder 429 durante la defensa.
- **No:** los valores del límite en el `.env`. Son constantes en el código: menos configuración que explicar.
- **Sí:** con un usuario inexistente se corre `bcrypt.compare` contra un hash ficticio. El tiempo de respuesta no
  revela si el usuario existe, y eso completa el mensaje único de la decisión 3.
- **Sí:** el 401 distingue "token expirado" del resto. El Front puede decir "tu sesión expiró" al redirigir a
  `/login`, y el mensaje no le sirve a un atacante.
- **Sí:** `username` con `trim` y en minúsculas. Un espacio o una mayúscula al escribir el email no deben dar
  "Usuario o contraseña incorrectos".
- **Sí:** se borra el `GET /` del andamiaje. Con los guards globales respondería 401 y es código de plantilla. La
  SPEC 06 agrega `/health` como endpoint público.
- **Sí:** la API no arranca sin `JWT_SECRET`. Un secreto vacío firmaría tokens que cualquiera puede falsificar.
- **Sí:** `JWT_SECRET` sigue versionado en el `.env`, porque el PDF pide levantar sin configurar nada. El README
  aclara que en producción el secreto se inyecta como variable de entorno y no se versiona.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El evaluador prueba el contrato literal (`GET` con query, `X-Jwt-Secret`, `token` en el body) | El `GET` responde 405 con la explicación, y cada desviación está en "Supuestos y decisiones" con su riesgo |
| El evaluador prueba el login a mano y se topa con el 429 | El mensaje dice que espere un minuto y el README documenta el límite. El contador vive en memoria, así que reiniciar la API lo borra |
| Detrás de un proxy todos los clientes comparten IP y se bloquean entre sí | Fuera del alcance: la prueba corre en local. El README lo anota como límite conocido (`trust proxy` lo resolvería) |
| El tipo de `expiresIn` en `@nestjs/jwt` 11 no acepta un `string` cualquiera | Convertir el valor del `.env` al tipo `StringValue` de `ms` en un solo lugar (`AuthModule`) |
| Sustituir el repositorio de `User` en el e2e no alcanza y TypeORM pide una conexión | Sustituir también `UsersService`. Si aun así falla, el e2e corre contra la BD real después de `npm run seed`, y el criterio "con la BD apagada" se cambia en esta spec |
| El hash ficticio tiene otro costo que los hashes reales y el tiempo vuelve a delatar | El hash ficticio se genera con costo 10, el mismo que usa el seed (SPEC 01). Una constante con un comentario lo explica |

## Lo que **no** está en esta spec

- Endpoints de productos y categorías, con sus roles (SPEC 03).
- El filtro global de errores con `requestId` (SPEC 03).
- Todo el Front: login, logout, sesión y ocultar acciones (SPEC 04).
- Refresh tokens, revocación y logout del lado del servidor.
- Registro, cambio o recuperación de contraseña, y administración de usuarios.
- `/health` (SPEC 06).
- Límite de tasa fuera del login.

Cada una de esas cosas tiene su propia spec en la hoja de ruta de la SPEC 00, o queda fuera del alcance del PDF.
