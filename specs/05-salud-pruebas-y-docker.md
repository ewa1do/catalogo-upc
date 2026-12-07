# SPEC 05 — Salud de la API, cierre de las pruebas y proyecto completo en Docker

> **Estado:** Implementado
> **Depende de:** SPEC 00, SPEC 01, SPEC 03, SPEC 04
> **Fecha:** 2026-12-07
> **Objetivo:** Agregar `GET /health` con Terminus, cerrar HU-E1 con una prueba unitaria del DTO de productos y
> levantar la base de datos, la carga, la API y el Front con un solo `docker compose --profile app up` (HU-E1 y HU-E2).

## Por qué existe esta spec

Lo obligatorio (HU-01 a HU-04) y HU-E3 están implementados en las SPEC 01 a 04. Quedan dos extras del PDF:

- **HU-E2:** no hay `/health`, y el `docker-compose.yml` solo tiene `db` y `adminer`. El PDF pide un endpoint
  que reporte el estado de la API y de la conexión a la BD, **usado como healthcheck en docker-compose**. Para
  eso la API tiene que correr en un contenedor.
- **HU-E1:** las pruebas de UPC único, login y roles ya existen (SPEC 02 y 03). Los campos obligatorios se
  prueban solo en el e2e (400 del `ValidationPipe`). Una prueba unitaria del DTO la deja cubierta al pie de la
  letra ("pruebas unitarias de las reglas de negocio de productos").

Ya que la API va a un contenedor, se suma el Front y la carga: así el evaluador levanta todo con un comando, lo
que suma al criterio "README y facilidad para levantar el proyecto". El flujo actual (BD en Docker, API y Front
con `npm`) no cambia.

## Alcance

**Dentro:**

- `GET /health` con `@nestjs/terminus`: indicadores `api` y `database`, público, `200` o `503`.
- `HealthController` responde él mismo el `503` sin el mensaje técnico del error (el filtro global no cambia).
- Prueba unitaria de `ProductInputDto`: campos obligatorios, formato del UPC y normalización.
- Prueba e2e de `/health` sin BD, con un doble del indicador de la BD.
- `api/Dockerfile`, `web/Dockerfile` y sus `.dockerignore`, sobre `node:22-alpine`.
- Servicios `seed`, `api` y `web` en `docker-compose.yml`, dentro del perfil `app`. La API usa `/health` como
  healthcheck.
- `README.md`: "Levantar todo con Docker" como primera opción, la sección `/health` y las decisiones nuevas en
  "Supuestos y decisiones".
- Actualizar la hoja de ruta de la SPEC 00.

**Fuera:**

- Cambios en el servicio `db` y en `adminer` del evaluador.
- Cambios en `AllExceptionsFilter` y en la decisión 10 de la SPEC 00.
- Pruebas del Front (Playwright) y pruebas e2e contra la BD real.
- Imagen mínima del Front con `output: 'standalone'`. Ver decisiones.
- Indicadores de memoria, disco o servicios externos en `/health`.
- CI (GitHub Actions), Swagger y despliegue en la nube.
- Imágenes publicadas en un registro: se construyen en la máquina del evaluador.

## Modelo de datos

No hay tablas ni migraciones nuevas. Lo nuevo es el contrato de `/health` y la configuración de los contenedores.

### `GET /health`

Público (`@Public()`), sin token y sin límite de intentos. No pasa por `RolesGuard`.

Con la BD arriba, `200`:

```json
{
  "status": "ok",
  "info": { "api": { "status": "up" }, "database": { "status": "up" } },
  "error": {},
  "details": { "api": { "status": "up" }, "database": { "status": "up" } }
}
```

Con la BD caída o sin responder en 1500 ms, `503`, con el mismo formato y sin `message` en el indicador:

```json
{
  "status": "error",
  "info": { "api": { "status": "up" } },
  "error": { "database": { "status": "down" } },
  "details": { "api": { "status": "up" }, "database": { "status": "down" } }
}
```

- `database`: `TypeOrmHealthIndicator.pingCheck('database', { timeout: 1500 })`, que corre `SELECT 1`.
- `api`: un indicador que siempre responde `up`. Que la API conteste ya lo prueba, pero el PDF pide reportar
  las dos cosas y así la respuesta lo dice sin explicarlo.
- El `503` de Terminus (`ServiceUnavailableException`) lo atrapa `HealthController`: escribe en el log el
  `requestId` y el detalle del error, y responde con `@Res()` el cuerpo de Terminus sin los `message` de los
  indicadores. El header `X-Request-Id` lo pone el middleware de la SPEC 03, como en cualquier respuesta.

Archivos: `api/src/health/health.module.ts` y `api/src/health/health.controller.ts`, registrados en `AppModule`.

### Servicios de `docker-compose.yml`

Los tres servicios nuevos llevan `profiles: ["app"]`. `docker compose up -d` sigue levantando solo `db`.

| Servicio | Imagen | Hace | Espera a |
|---|---|---|---|
| `seed` | `prueba-upc-api` (la misma de `api`) | `node dist/import/seed.js` una vez y termina. Aplica las migraciones y carga el CSV de `/data` | `db` healthy |
| `api` | `prueba-upc-api`, construida desde `./api` | `node dist/main` en el puerto 3000. Healthcheck: `wget -qO- http://127.0.0.1:3000/health` | `db` healthy y `seed` terminado con éxito |
| `web` | `prueba-upc-web`, construida desde `./web` | `npm start` (`next start -p 3001`) en el puerto 3001 | `api` healthy |

Variables de los contenedores de la API (`seed` y `api`):

- `env_file: .env`: el mismo `.env` versionado (`JWT_SECRET`, `JWT_EXPIRES_IN`, usuarios semilla).
- `environment` pisa solo lo que cambia dentro de la red de Docker:
  `DATABASE_URL=postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB}` (host `db`, no
  `localhost`) y, en `seed`, `CSV_PATH=/data/productos.csv`.
- `seed` monta `./data:/data:ro`, igual que `db`.
- En el contenedor no existe el `.env` de la raíz del repo: `data-source.ts` ya lo carga solo si existe, y
  `process.loadEnvFile` no pisa variables definidas.

El Front lee `NEXT_PUBLIC_API_URL=http://localhost:3000` de `web/.env` **al construir la imagen**. Funciona porque
quien llama a la API es el navegador del evaluador, en su máquina, donde el puerto 3000 apunta al contenedor
`api`. `CORS_ORIGIN=http://localhost:3001` del `.env` sigue siendo válido por la misma razón.

### Imágenes

- `api/Dockerfile`, en dos etapas sobre `node:22-alpine`: `build` (`npm ci` y `npm run build`) y `runtime`
  (`npm ci --omit=dev` y `dist/`). `CMD ["node", "dist/main"]`. Alpine trae `wget` (busybox) para el
  healthcheck.
- `web/Dockerfile`, en una etapa sobre `node:22-alpine`: `npm ci`, copia del código y `web/.env`,
  `npm run build` y `CMD ["npm", "start"]`. No se toca `next.config.ts`.
- `.dockerignore` en `api/` y `web/`: `node_modules`, `dist`, `.next`, `coverage` y `*.tsbuildinfo`. **No** excluye
  `web/.env`, porque el build del Front lo necesita.

## Plan de implementación

Cada paso deja el sistema funcionando y termina en un commit.

1. **Hoja de ruta.** En la SPEC 00, la fila de la 05 pasa a `05-salud-pruebas-y-docker` con HU-E1 (cierre), HU-E2
   y el compose completo, y "Arquitectura" dice que el `docker-compose.yml` se extiende con el perfil `app`.
   Commit `docs(specs): …`.
2. **Prueba unitaria del DTO.** `api/src/products/dto/product-input.dto.spec.ts` con `plainToInstance` y `validate`:
   sin `upcCode`, sin `categoryCode` y sin `subCategoryCode` dan el error de obligatorio de cada uno; un UPC de 11
   dígitos o con letras falla; `" beb "` queda en `BEB`; una descripción de solo espacios queda en `null`; un body
   válido no tiene errores. Prueba: `npm test`. Commit `test(api): …`.
3. **`/health`.** Instalar `@nestjs/terminus`. Crear `HealthModule` y `HealthController` como en el modelo de datos
   y registrarlo en `AppModule`. Prueba: con la API en `npm run start:dev`, `curl -i localhost:3000/health` da
   `200`; con `docker compose stop db`, da `503` con `database: down` en menos de 2 segundos y una línea en el log con
   el `requestId`; con `docker compose start db`, vuelve a `200`. Commit `feat(api): …`.
4. **e2e de `/health`.** `api/test/health.e2e-spec.ts`, sin BD, con un doble de `TypeOrmHealthIndicator`: arriba
   responde `200` con `api` y `database` en `up`; caído responde `503`, `database: down` y ningún `message` en el
   cuerpo; sin token no da `401`; la respuesta trae `X-Request-Id`. Prueba: `npm run test:e2e`. Commit `test(api): …`.
5. **Imagen de la API.** `api/Dockerfile` y `api/.dockerignore`. Prueba: `docker build -t prueba-upc-api ./api`
   termina, y `docker run --rm prueba-upc-api ls dist/main.js dist/import/seed.js` lista los dos. Commit
   `build(api): …`.
6. **Imagen del Front.** `web/Dockerfile` y `web/.dockerignore`. Prueba: `docker build -t prueba-upc-web ./web`
   termina sin errores de `next build`. Commit `build(web): …`.
7. **Compose.** Servicios `seed`, `api` y `web` con el perfil `app`, como en el modelo de datos. Prueba: con la API
   y el Front de `npm` apagados, `docker compose --profile app up -d --build`; `docker compose ps` muestra `db` y
   `api` healthy, `web` arriba y `seed` con `Exited (0)`; `docker compose logs seed` muestra el resumen de la
   carga; login por `curl` a `localhost:3000/auth/login` da el token; `localhost:3001` abre el login y se entra con
   el admin. Repetir `up` no duplica productos (la carga es idempotente). `docker compose up -d` sin perfil sigue
   levantando solo `db`. Commit `build: …`.
8. **README.** "Levantar todo con Docker" como primera opción de "Levantar el proyecto", con
   `docker compose --profile app up -d --build`, cómo ver el resumen de la carga (`docker compose logs seed`) y cómo
   apagar todo. El flujo actual pasa a "Desarrollo local". Sección `/health` con los ejemplos de `200` y `503`. En
   "Supuestos y decisiones": el perfil `app`, el servicio `seed`, el `503` sin mensaje técnico, la URL de la API
   fija al construir el Front y `node:22-alpine`. Commit `docs: …`.
9. **Verificación desde un clon limpio.** Bajar los contenedores del repo de trabajo (`docker compose --profile app
   down`, sin `-v`). Clonar el repo público en el scratchpad y seguir solo el README: levantar con el perfil
   `app`, entrar como admin y como manager, `GET /health` da `200`. Bajar el clon con `down -v` y volver a levantar
   la BD del repo de trabajo. Si algo falla, se corrige en el paso que corresponde.

## Criterios de aceptación

- [ ] `GET /health` sin token responde `200` con `status: "ok"` y `api` y `database` en `up`.
- [ ] Con la BD detenida, `GET /health` responde `503` con `status: "error"` y `database: down` en menos de 2 segundos,
      y el cuerpo no tiene ningún `message`.
- [ ] Con la BD detenida, el log de la API tiene una línea con el `requestId` de la respuesta y el error de la BD.
- [ ] Al volver a levantar la BD, `GET /health` vuelve a responder `200` sin reiniciar la API.
- [ ] `GET /health` responde con el header `X-Request-Id`.
- [ ] Los demás endpoints responden igual que antes: `npm run test:e2e` de las SPEC 02 y 03 pasa sin cambios.
- [ ] `product-input.dto.spec.ts` prueba que `upcCode`, `categoryCode` y `subCategoryCode` son obligatorios, el
      formato del UPC y la normalización, y pasa con `npm test`.
- [ ] `health.e2e-spec.ts` pasa con la BD apagada.
- [ ] `npm run build` y `npm run lint` pasan en `api/`, y `npm run build` y `npm run lint` pasan en `web/`.
- [ ] `docker compose up -d` (sin perfil) levanta solo `db`, como antes.
- [ ] `docker compose --profile app up -d --build` en un clon limpio deja `db` y `api` healthy, `web` arriba y `seed`
      con código de salida 0, sin configurar nada.
- [ ] `docker compose logs seed` muestra el resumen de la carga de la SPEC 01.
- [ ] Con todo en Docker, el login del Front en `localhost:3001` funciona con el admin y con el manager.
- [ ] Repetir `docker compose --profile app up -d` no duplica productos.
- [ ] El healthcheck de `api` en `docker compose ps` usa `/health`.
- [ ] El `README.md` explica primero "Levantar todo con Docker", después "Desarrollo local", tiene la sección
      `/health` y las decisiones nuevas en "Supuestos y decisiones".
- [ ] La SPEC 00 tiene la fila `05-salud-pruebas-y-docker` en la hoja de ruta.

## Decisiones tomadas y descartadas

- **Sí:** `db`, `api`, `web` y `seed` en el compose. El evaluador levanta todo con un comando, y HU-E2 necesita la
  API en un contenedor de todos modos.
- **No:** solo `db` y `api`. Dejaba al evaluador con un paso de `npm` para el Front.
- **Sí:** perfil `app`. `docker compose up -d` sigue haciendo lo que hacía con el compose del evaluador, y el
  desarrollo local no choca con los puertos 3000 y 3001.
- **No:** todo por defecto. Cambiaba los pasos del README para desarrollar y ocupaba los puertos de `npm run dev`.
- **Sí:** un servicio `seed` que corre la carga y termina, con `api` esperando `service_completed_successfully`.
  La carga sigue siendo un comando (decisión 13 de la SPEC 00), corre antes de que la API acepte peticiones y,
  como es idempotente, repetirla es seguro. Las migraciones las aplica `seed` antes que `api`: no compiten.
- **No:** `docker compose run --rm api …` como paso manual. Un paso más para el evaluador.
- **No:** que la API cargue el CSV al arrancar. Mezcla el arranque con la carga y contradice la decisión 13.
- **Sí:** `@nestjs/terminus`. Es el módulo estándar de Nest para healthchecks, con formato conocido y timeout en el
  ping. Fue elección del candidato sobre la recomendación de la IA (`SELECT 1` a mano, sin dependencia).
- **Sí:** indicadores `api` y `database`. El PDF pide reportar "el estado de la API y de la conexión a la base de
  datos": la respuesta lo dice tal cual.
- **No:** indicador de memoria. Un umbral mal calibrado marcaría la API como caída sin estarlo.
- **Sí:** `HealthController` responde el `503` sin los `message` de los indicadores, y manda el detalle al log. El
  filtro global y la decisión 10 no cambian para el resto de la API, y la respuesta no filtra el host ni el
  puerto de la BD.
- **No:** que el filtro global deje pasar el cuerpo de cualquier `5xx` de `HttpException`. Cambiaba la conducta de
  toda la API y filtraba el mensaje del error de conexión.
- **No:** dejar el `503` genérico del filtro. El healthcheck de Docker funcionaría, pero la respuesta no diría
  qué falló.
- **Sí:** `next build` y `next start` con `node_modules` completo. No toca `next.config.ts` (con `cacheComponents`
  y `partialPrefetching`), así que no hay riesgo para el flujo local. La imagen pesa más, y eso no importa aquí.
- **No:** `output: 'standalone'`. Obliga a cambiar la config y a copiar a mano `public/` y `.next/static`.
- **Sí:** `node:22-alpine` para las dos imágenes. Es una de las LTS que menciona el PDF, y trae `wget` para el
  healthcheck.
- **No:** `node:22-slim`, que no trae `wget` ni `curl`. **No:** `node:20-alpine`, más cerca del fin de soporte.
- **Sí:** `NEXT_PUBLIC_API_URL=http://localhost:3000` fija al construir la imagen del Front. Quien llama a la API
  es el navegador, en la máquina del evaluador. Cambiar la URL obliga a reconstruir la imagen, y se anota en el
  README.
- **Sí:** prueba unitaria de `ProductInputDto` en esta spec. Cierra HU-E1 al pie de la letra en pocos minutos.
- **Sí:** el e2e de `/health` con un doble del indicador de la BD. Sigue el patrón de las SPEC 02 y 03 (e2e sin BD).
- **Sí:** "Levantar todo con Docker" va primero en el README. Es el camino más corto para el evaluador.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| `@nestjs/terminus` declara como peer una versión de `typeorm` anterior a la 1.x que usa el proyecto, y `npm install` falla o `TypeOrmHealthIndicator` no encuentra la conexión | Probar en el paso 3 antes de escribir el resto. Si falla, el indicador `database` se escribe con `HealthIndicatorService` de Terminus y `DataSource.query('SELECT 1')`, con el mismo formato de respuesta. Se anota en el README. No se usa `--force` ni `--legacy-peer-deps` sin anotarlo |
| `next build` de Next 16 con `cacheComponents` falla dentro del contenedor (otra versión de Node, sin red, sin `.env`) | El paso 6 construye la imagen sola antes de tocar el compose. `web/.env` entra en la imagen porque `.dockerignore` no lo excluye |
| El evaluador tiene `npm run dev` corriendo o los puertos 3000 y 3001 ocupados | El README lo avisa antes del comando. El perfil `app` evita que pase con un `docker compose up -d` normal |
| La API arranca antes de que termine la carga, o las dos aplican las migraciones a la vez | `api` depende de `seed` con `service_completed_successfully`. Si la carga falla, `api` no arranca y `docker compose logs seed` dice por qué |
| El healthcheck marca `api` como caída mientras aplica migraciones al arrancar | `start_period` de 20 segundos en el healthcheck de `api` |
| El volumen `pgdata` ya tiene datos de la carga hecha con `npm run seed` | La carga es idempotente: el `seed` del compose no duplica nada |
| La verificación desde el clon choca con los contenedores del repo de trabajo (mismo `container_name` y puertos) | El paso 9 baja primero los del repo de trabajo y los vuelve a levantar al final |
| El build de las imágenes tarda en la máquina del evaluador | El README dice que la primera vez tarda unos minutos, y deja el flujo con `npm` como alternativa |

## Lo que **no** está en esta spec

- Pruebas del Front (Playwright) y e2e contra la BD real.
- CI, Swagger y despliegue en la nube.
- Imágenes publicadas en un registro o imagen mínima del Front.
- Cambios en `AllExceptionsFilter`, en el servicio `db` o en `adminer`.
- Indicadores de salud de memoria, disco o servicios externos.
