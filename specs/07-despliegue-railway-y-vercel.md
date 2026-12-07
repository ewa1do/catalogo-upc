# SPEC 07 — Despliegue en producción: API y PostgreSQL en Railway, Front en Vercel

> **Estado:** Implementado
> **Depende de:** SPEC 00, SPEC 02, SPEC 05
> **Fecha:** 2026-12-07
> **Objetivo:** Publicar una demo en línea con la API y su PostgreSQL en Railway y el Front en Vercel, con las URLs
> y los pasos para repetirla en el `README.md`.

## Por qué existe esta spec

El PDF evalúa el proyecto levantado en la máquina del evaluador: el `.env` versionado y el
`docker compose --profile app up` de la SPEC 05 ya lo cubren. Una demo en línea es un extra. El evaluador puede
probar la app sin clonar nada, y en la defensa en vivo se puede mostrar el mismo código corriendo fuera de Docker.

Subir la app no es solo apuntar dos plataformas al repo. Hay tres puntos del código actual que en producción se
comportan distinto que en local:

- **Límite de intentos de login.** La API corre detrás del proxy de Railway. Sin `trust proxy`, Express ve la IP
  del proxy en todas las peticiones, y el límite de 5 logins por minuto por IP (SPEC 02) pasa a ser **global**:
  bastan 5 logins de cualquier persona para bloquear a todas durante un minuto.
- **El `.env` versionado.** Tiene `JWT_SECRET=cambia-este-secreto`, que es público porque el repositorio lo es. En
  producción el secreto tiene que ser otro y no puede llegar al repositorio.
- **CORS y `NEXT_PUBLIC_API_URL`.** Cada uno apunta al otro servicio: la API necesita la URL del Front, y el Front
  necesita la de la API al construir. Hay un orden de creación que resuelve esa dependencia circular.

La idea inicial era Render. El candidato la cambió por Railway, donde ya despliega sus servicios Nest con
`railway.json` y Dockerfile. Además, Railway no duerme el servicio sin tráfico, así que no hay arranque en frío.

## Alcance

**Dentro:**

- `TRUST_PROXY=1` activa `trust proxy` en Express (un salto). Sin la variable, nada cambia en local.
- Pruebas e2e del límite de intentos con y sin `TRUST_PROXY`.
- `api/railway.json`: builder `DOCKERFILE` con el `api/Dockerfile` de la SPEC 05, healthcheck en `/health` y
  reinicio ante fallas.
- Proyecto de Railway `catalogo-upc` con dos servicios, `Postgres` y `api`. La API llega a la BD por la red
  privada. Lo crea Claude con el MCP de Railway durante `/spec-impl`, con confirmación antes de cada acción que
  crea o cambia algo.
- Carga inicial en producción: `npm run seed` una vez, desde la máquina del candidato, contra la URL pública de la
  BD.
- Proyecto de Vercel `catalogo-upc` conectado al repositorio de GitHub, con Root Directory `web`. Lo crea el
  candidato en el panel de Vercel.
- `README.md`: sección "Demo en producción" (URLs, credenciales y advertencias), sección "Despliegue" (cómo
  repetirlo) y las decisiones en "Supuestos y decisiones".
- La fila de la SPEC 07 en la hoja de ruta de la SPEC 00, y una línea de despliegue en su sección de arquitectura.

**Fuera:**

- Render, Neon y Supabase: descartados (ver "Decisiones").
- Previews de Vercel que llamen a la API: el CORS acepta un solo origen.
- `CORS_ORIGIN` con varios orígenes. El código de CORS no cambia.
- Dominio propio: se usan `*.up.railway.app` y `*.vercel.app`.
- CI/CD propio (GitHub Actions): cada plataforma despliega sola al recibir un push a `main`.
- Entorno de staging, o un proyecto de Railway por rama.
- Backups, monitoreo o alertas de la BD de producción.
- Credenciales de producción distintas de las del README, o un admin privado.
- Correr la carga en el arranque de la API o en un pre-deploy.
- Cambiar `docker-compose.yml`, el `.env` versionado o el flujo de desarrollo local.

## Modelo de datos

No hay tablas ni migraciones nuevas. La API de producción aplica sola la migración de la SPEC 01 al arrancar
(`migrationsRun: true`), y la carga llena la BD igual que en local. Lo nuevo es la configuración de los servicios.

### `api/railway.json`

```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": { "builder": "DOCKERFILE", "dockerfilePath": "Dockerfile" },
  "deploy": {
    "healthcheckPath": "/health",
    "healthcheckTimeout": 60,
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 3
  }
}
```

El servicio `api` usa Root Directory `/api`, así que el contexto de Docker es `api/`, igual que en el compose. La
ruta del archivo de configuración **no** sigue al Root Directory: hay que fijarla en el servicio como
`/api/railway.json`. Como la imagen solo copia `api/`, el `.env` versionado de la raíz no entra en ella. Si
falta una variable, la API no arranca: no toma en silencio un valor de desarrollo.

### Variables del servicio `api` en Railway

| Variable | Valor | Por qué |
|---|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | Variable de referencia: la URL interna (`postgres.railway.internal`), por la red privada y sin SSL |
| `JWT_SECRET` | 48 bytes al azar (`openssl rand -base64 48`) | Distinto del `.env` versionado. No se escribe en el repositorio, en el README ni en `ia/` |
| `JWT_EXPIRES_IN` | `8h` | El mismo valor de la decisión 4 de la SPEC 00 |
| `CORS_ORIGIN` | `https://catalogo-upc.vercel.app` (o la URL que asigne Vercel) | El único origen que puede llamar a la API desde el navegador |
| `TRUST_PROXY` | `2` | Ver "Confianza en el proxy". Se planeó `1`; en producción hizo falta `2` |
| `PORT` | `3000` | Fijo, para que el dominio público apunte siempre al mismo puerto |

`NODE_ENV=production` ya viene del `api/Dockerfile`. Las variables `SEED_*` no se definen en Railway: solo las usa
la carga, que corre desde la máquina del candidato con su `.env` local.

### Variables del proyecto `web` en Vercel

| Variable | Entorno | Valor |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Production | `https://<dominio de la API>.up.railway.app` |

Next.js no pisa una variable que ya existe en el entorno, así que la de Vercel le gana al `web/.env` versionado
(`http://localhost:3000`). Como es `NEXT_PUBLIC_*`, queda fija en el bundle al construir: cambiarla obliga a
redesplegar el Front.

### Confianza en el proxy

En `configureApp` (`api/src/app.setup.ts`), antes de los middlewares:

```ts
// Detrás del proxy de Railway, req.ip sería la IP del proxy para todos: el límite de login sería global.
// Solo con TRUST_PROXY=1: sin proxy, confiar en X-Forwarded-For dejaría saltar el límite falseando el header.
if (process.env.TRUST_PROXY === '1') {
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
}
```

`1` significa confiar en un solo salto. Express toma como `req.ip` la última dirección de `X-Forwarded-For`, la
que agrega el proxy de Railway, y no la que pueda mandar el cliente. `ThrottlerGuard` cuenta por `req.ip`, así que
el límite vuelve a ser por persona. Va en `configureApp` y no en `main.ts` para que las pruebas e2e lo ejerzan.

**Corrección durante la implementación.** Con `TRUST_PROXY=1`, en producción el sexto login seguido desde la misma
máquina dio `200`: el límite no se activaba nunca. El borde de Railway agrega su propia IP al final de
`X-Forwarded-For`, y esa IP cambia entre conexiones, así que `req.ip` era distinto en cada petición. Como prevé la
tabla de riesgos, se sube el número de saltos: `TRUST_PROXY` pasa a ser la cantidad de saltos de confianza (un
entero mayor que 0), y Railway usa `2`. Con `2`, `req.ip` es la dirección anterior a la del borde: la que vio
Railway, no la que pueda mandar el cliente. Una e2e más lo prueba con `TRUST_PROXY=2`: la IP del borde cambia en
cada login y el límite sigue contando por cliente, y un `X-Forwarded-For` falseado no lo salta.

### Orden de creación

La API y el Front se necesitan mutuamente. El orden que lo resuelve:

1. Railway: proyecto, `Postgres` y `api`, con `CORS_ORIGIN=https://catalogo-upc.vercel.app` provisional.
2. Dominio público de la API. Desde aquí la URL de la API es conocida.
3. Vercel: proyecto con `NEXT_PUBLIC_API_URL` = la URL de la API.
4. Si Vercel asignó otra URL (porque `catalogo-upc` ya está tomado), se corrige `CORS_ORIGIN` en Railway y la API
   se redespliega.

## Plan de implementación

Cada paso deja el sistema funcionando. Los pasos con código terminan en un commit. Railway y Vercel despliegan
desde `main`, así que el código (pasos 2 y 3) se integra a `main` antes de crear la infraestructura.

1. **SPEC 00.** Agregar la fila `07-despliegue-railway-y-vercel` a la hoja de ruta. En "Arquitectura", una línea:
   la demo en línea corre en Railway (API y PostgreSQL) y en Vercel (Front), según la SPEC 07. Commit
   `docs(specs): …`.
2. **Confianza en el proxy.** El bloque de `TRUST_PROXY` en `configureApp`, como en el modelo de datos. En
   `api/test/auth.e2e-spec.ts`, un `describe` nuevo con app propia, como el del 429 actual:
   - Con `TRUST_PROXY=1`: 5 logins con `X-Forwarded-For: 203.0.113.1` dan `200`. Un sexto con
     `203.0.113.2` da `200`, y un sexto con `203.0.113.1` da `429`.
   - Sin `TRUST_PROXY`: 5 logins con `203.0.113.1` y un sexto con `203.0.113.2` dan `429`. Falsear el header no
     salta el límite.

   La variable se define antes de crear la app y se borra en `afterAll`. Prueba: `npm run test:e2e` y `npm test`.
   Commit `feat(api): …`.
3. **`api/railway.json`.** El archivo del modelo de datos. Prueba: `docker build api` sigue construyendo, y
   `docker compose --profile app up -d --build` sigue levantando todo. Commit `build(api): …`.
4. **Integrar a `main`.** Merge de `spec-07-despliegue-railway-y-vercel` a `main` y `git push origin main`, con
   confirmación del candidato antes del push.
5. **Railway (MCP, con confirmación por acción).** Verificar la sesión con `whoami`. Crear el proyecto
   `catalogo-upc`, el servicio `Postgres` desde la plantilla oficial, y el servicio `api` conectado a
   `ewa1do/catalogo-upc`, rama `main`, con Root Directory `/api` y config file `/api/railway.json`. Definir las
   variables de la tabla. `JWT_SECRET` se genera en la máquina con `openssl` y no se muestra en la conversación ni
   en ningún archivo. Generar el dominio público con puerto `3000`. Si el MCP no permite fijar el Root Directory o
   la ruta del config file, el candidato lo hace en el panel. Prueba: el deploy termina en `SUCCESS` (el
   healthcheck de Railway pasó), los logs muestran la migración aplicada, y `curl https://<api>/health` responde
   `200` con `database: up`.
6. **Carga inicial en producción.** Desde `api/`:
   `DATABASE_URL='<DATABASE_PUBLIC_URL de Postgres>' npm run seed`. La variable de la línea de comandos le gana al
   `.env` local (`process.loadEnvFile` y `ConfigModule` no pisan variables ya definidas), y las credenciales
   semilla salen del `.env` versionado, las del README. La URL pública no se escribe en ningún archivo. Prueba: el
   resumen muestra las mismas cifras que la carga local. `POST /auth/login` contra la API de producción con
   `admin@prueba.local` da `200`, y `GET /products` con ese token da el `X-Total-Count` esperado.
   **Corrección durante la implementación:** Postgres de Railway no trae proxy TCP público, así que no existe
   `DATABASE_PUBLIC_URL`. Para no exponer la BD a internet, la carga corrió dentro del contenedor de la API con
   `railway ssh`: se copia `data/productos.csv` a `/tmp` y se ejecuta `node dist/import/seed.js` con `CSV_PATH` y
   las variables `SEED_*` del `.env` versionado. Los comandos están en el README, en "Despliegue".
7. **Vercel (el candidato, en el panel).** Importar `ewa1do/catalogo-upc` como proyecto `catalogo-upc`, con
   framework Next.js, Root Directory `web` y `NEXT_PUBLIC_API_URL` en Production. Desplegar. Si la URL no es
   `https://catalogo-upc.vercel.app`, Claude corrige `CORS_ORIGIN` en Railway con el MCP, y la API se redespliega.
   Prueba manual en la URL de Vercel: login como admin, listado con búsqueda y paginación, crear (con "Generar
   UPC"), editar y eliminar. Login como manager: sin acciones de escritura.
8. **README.** Sección "Demo en producción" después de "Levantar el proyecto": las dos URLs, las credenciales del
   README, que es un extra (la evaluación sigue siendo local) y que cualquiera con el repositorio puede modificar
   los datos. Sección "Despliegue": los pasos 5 a 7 para repetirlo a mano, y cómo restaurar los productos con la
   carga. En "Supuestos y decisiones", la subsección "Despliegue en producción (SPEC 07)" con el qué, el riesgo y
   la alternativa de cada decisión. Commit `docs: …`. Merge a `main` y push **antes de las 10:00 p. m. hora de El
   Salvador**.

## Criterios de aceptación

- [ ] Con `TRUST_PROXY=1`, el sexto login en un minuto desde otra IP de `X-Forwarded-For` da `200`, y desde la misma
      da `429` (e2e).
- [ ] Sin `TRUST_PROXY`, cambiar `X-Forwarded-For` no evita el `429` del sexto login (e2e).
- [ ] `npm test` y `npm run test:e2e` pasan en `api/`.
- [ ] `docker compose --profile app up -d --build` sigue levantando todo en local, sin cambios en
      `docker-compose.yml` ni en el `.env`.
- [ ] `api/railway.json` existe con builder `DOCKERFILE` y `healthcheckPath` `/health`.
- [ ] El proyecto de Railway `catalogo-upc` tiene los servicios `Postgres` y `api`, y el último deploy de `api` está
      en `SUCCESS`.
- [ ] `DATABASE_URL` de `api` es una referencia a `Postgres` (red privada), no una URL escrita a mano.
- [ ] `curl https://<api>/health` responde `200` con `api: up` y `database: up`.
- [ ] El `JWT_SECRET` de producción no es `cambia-este-secreto` y no aparece en ningún archivo del repositorio:
      un token firmado con el secreto del `.env` versionado recibe `401` en producción.
- [ ] `POST /auth/login` en producción con `admin@prueba.local` / `Admin123!` da `200`.
- [ ] `GET /products` en producción, con token, responde el mismo `X-Total-Count` que la carga local.
- [ ] Una petición a la API con `Origin: https://evil.example` no recibe `Access-Control-Allow-Origin`, y una con
      el origen de Vercel sí.
- [ ] En la URL de Vercel, el admin inicia sesión, lista, busca, crea, edita y elimina, y el manager solo consulta.
- [ ] El `README.md` tiene "Demo en producción" con las dos URLs, "Despliegue" con los pasos, y "Despliegue en
      producción (SPEC 07)" en "Supuestos y decisiones".
- [ ] La SPEC 00 tiene la fila de la SPEC 07 en la hoja de ruta.
- [ ] Todo lo anterior está en `main` y en GitHub con un commit anterior a las 10:00 p. m. hora de El Salvador.

## Decisiones tomadas y descartadas

- **Sí:** Railway para la API. El candidato ya despliega ahí sus servicios Nest con `railway.json` y Dockerfile,
  y el servicio no se duerme sin tráfico.
- **No:** Render. Fue la idea inicial. El plan gratis duerme la API a los 15 minutos, y el primer request tarda
  unos 50 s, justo cuando el evaluador abre la demo. El candidato la cambió por Railway.
- **Sí:** PostgreSQL de Railway en el mismo proyecto, con `${{Postgres.DATABASE_URL}}`. Usa la red privada, sin
  SSL ni latencia entre nubes, y la URL no se copia a mano.
- **No:** Render Postgres, Neon ni Supabase. Los tres exigen SSL (habría que tocar la conexión de TypeORM) y
  suman latencia entre proveedores.
- **Sí:** Dockerfile de la SPEC 05 vía `api/railway.json`. Es la misma imagen probada en local, con Node 22 fijo, y
  sin el `.env` de la raíz adentro.
- **No:** Railpack automático. Elige la versión de Node por su cuenta, y el `.env` versionado del checkout
  rellenaría en silencio cualquier variable olvidada, incluido el `JWT_SECRET` público.
- **Sí:** `trust proxy` solo con `TRUST_PROXY=1`. En producción, el límite vuelve a ser por IP. En local no se
  confía en un header que cualquiera puede falsear.
- **No:** `trust proxy` siempre activo, porque en local permite saltar el límite. **No:** dejarlo sin corregir,
  porque 5 logins de cualquiera bloquearían a todos.
- **Sí:** la carga se corre una vez desde la máquina del candidato, contra `DATABASE_PUBLIC_URL`. Es explícita,
  no cambia el arranque de la API, y se puede repetir para restaurar los productos borrados.
- **No:** la carga en cada arranque de la API, porque restauraría en silencio lo que el evaluador borró.
  **No:** pre-deploy command, para no mezclar el deploy con la carga (decisión 13 de la SPEC 00).
- **Sí:** las credenciales semilla del README también en producción. El evaluador entra sin pedir nada.
- **No:** credenciales distintas, porque habría que mandárselas aparte. **No:** un admin privado con el manager
  público, porque la demo no mostraría el CRUD.
- **Sí:** un `JWT_SECRET` de producción distinto y fuera del repositorio. El `.env` versionado sigue sirviendo para
  levantar en local (lo pide el PDF). La demo no reusa un secreto público.
- **Sí:** `CORS_ORIGIN` con solo el dominio de producción de Vercel, sin cambiar el código de la SPEC 00.
- **No:** varios orígenes separados por comas. Los previews de Vercel no hacen falta para la prueba, y cada origen
  extra amplía la superficie.
- **Sí:** Vercel conectado a GitHub, con Root Directory `web`. Cada push a `main` redespliega el Front, igual que
  Railway redespliega la API.
- **No:** `vercel --prod` desde la CLI, porque cada cambio exigiría volver a desplegar a mano.
- **Sí:** Claude crea Railway con el MCP durante `/spec-impl`, con confirmación antes de cada acción. Los pasos
  quedan en el README para repetirlos a mano. Vercel lo crea el candidato, porque conectar GitHub es un permiso de
  su cuenta.
- **Sí:** `PORT=3000` fijo en Railway. El dominio apunta a un puerto conocido, el mismo de local y del compose.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Con el repositorio público, cualquiera puede iniciar sesión como admin y borrar o editar productos | El README lo advierte. Repetir la carga (paso 6) restaura los productos borrados, porque inserta con `ON CONFLICT (upc_code) DO NOTHING`. Las ediciones no se revierten: se corrigen a mano |
| El proxy de Railway agrega más de un salto, y `req.ip` sigue siendo una IP interna (el límite vuelve a ser global) | Prueba en producción: 6 logins seguidos desde la máquina dan `429`, y en ese mismo minuto un login desde otra red (el móvil sin wifi) da `200`. Si falla, se sube el número de saltos y se documenta |
| La URL pública de Postgres exige SSL y la carga desde la máquina no conecta | Agregar `?sslmode=no-verify` a la URL solo en el comando de la carga. La API no cambia: usa la red privada |
| El MCP no permite fijar el Root Directory o la ruta del config file | El candidato los fija en el panel del servicio: son dos campos. Sin la ruta, Railway ignora `api/railway.json` y no usa el healthcheck |
| El `JWT_SECRET` queda en la conversación o en un archivo | Se genera con `openssl` y se pasa directo a la variable. Criterio de aceptación: el secreto del `.env` versionado no sirve en producción |
| `catalogo-upc.vercel.app` está tomado y el CORS bloquea el Front | Paso 7: se corrige `CORS_ORIGIN` con la URL real y se redespliega la API |
| El plan de Railway se queda sin crédito y la API se apaga durante la evaluación | Verificar el plan de la cuenta en el paso 5. La evaluación oficial sigue siendo local: la demo es un extra |
| El despliegue se come el tiempo antes de la entrega | Los pasos 1 a 3 son el único código. Si a las 9:00 p. m. la demo no funciona, el README no la menciona y la entrega sale sin ella |

## Lo que **no** está en esta spec

- Render, Neon y Supabase.
- Previews de Vercel conectadas a la API, y `CORS_ORIGIN` con varios orígenes.
- Dominio propio.
- CI/CD propio, staging o un entorno por rama.
- Backups, monitoreo y alertas de la BD.
- Credenciales de producción distintas de las del README.
- Carga en el arranque o en un pre-deploy.
- Cambios a `docker-compose.yml`, al `.env` versionado o al flujo local.

Cada uno de esos, si llega, va en su propia spec.
