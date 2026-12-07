# Catálogo de Productos UPC

Aplicación full-stack para administrar un catálogo de productos identificados por código UPC: carga inicial
desde CSV a PostgreSQL, API REST en NestJS y Front en Next.js con autenticación JWT y roles.

## Probar sin instalar nada: demo en línea

| Qué | URL |
|---|---|
| Front (Vercel) | https://catalogo-upc.vercel.app |
| API (Railway) | https://api-production-d6d2d308.up.railway.app ([`/health`](https://api-production-d6d2d308.up.railway.app/health)) |

### Credenciales de prueba

Las mismas en la demo y en local:

| Usuario | Contraseña | Rol | Qué puede hacer |
|---|---|---|---|
| admin@prueba.local | Admin123! | admin | Ver, crear, editar y eliminar productos |
| manager@prueba.local | Manager123! | manager | Solo ver el listado y el detalle |

- La demo es un extra: el PDF evalúa el proyecto en local, con `docker compose --profile app up -d --build` (ver
  [Levantar el proyecto](#levantar-el-proyecto)).
- **Cualquiera con el repositorio puede modificar los datos**, porque las credenciales son públicas. Si alguien
  borra productos, repetir la carga (ver [Despliegue](#despliegue)) los restaura. Las ediciones no se revierten.
- El límite de 5 intentos de login por minuto es por IP también en producción (`TRUST_PROXY=2`).
- El `JWT_SECRET` de producción no es el del `.env` versionado: un token firmado con ese secreto recibe `401`.

## Requisitos

- Docker Desktop (o Docker Engine + Compose v2)
- Puertos libres: 5432, 3000 y 3001
- Solo para el desarrollo local: Node.js 20.12 o superior (20 LTS, 22 LTS) y npm. Para `npm test` en `web/`,
  Node.js 22.18 o superior: la prueba corre los `.ts` con el runner nativo de Node, sin compilarlos

## Levantar el proyecto

### Levantar todo con Docker

Un solo comando levanta la base de datos, la carga inicial, la API y el Front, sin configurar nada. Antes, revisa
que nada use los puertos 3000 y 3001 (por ejemplo, un `npm run dev` de este proyecto).

```bash
docker compose --profile app up -d --build
docker compose ps -a
```

La primera vez tarda unos minutos, porque construye las imágenes. Cuando termina, `docker compose ps -a` muestra
`db` y `api` como `(healthy)`, `web` como `Up` y `seed` como `Exited (0)`:

| Servicio | Qué hace | Dónde |
|---|---|---|
| `db` | PostgreSQL 16 | `localhost:5432` |
| `seed` | Aplica las migraciones, carga `data/productos.csv` y termina | — |
| `api` | API NestJS. Arranca cuando la carga terminó bien. Su healthcheck es [`GET /health`](#salud-de-la-api-get-health) | http://localhost:3000 |
| `web` | Front Next.js. Arranca cuando la API está `healthy` | http://localhost:3001 |

```bash
docker compose logs seed                 # resumen de la carga inicial (ver "Carga inicial")
docker compose --profile app down        # apaga todo y conserva los datos
docker compose --profile app down -v     # apaga todo y borra la base de datos
```

Repetir `docker compose --profile app up -d` vuelve a correr la carga, que no duplica nada. Después de cambiar el
código, agrega `--build` para reconstruir las imágenes.

### Desarrollo local

La base de datos en Docker y la API y el Front con npm. Sin el perfil `app`, `docker compose up -d` levanta solo la
base de datos, como el `docker-compose.yml` entregado.

```bash
# 1. Base de datos
docker compose up -d
docker compose ps          # "db" debe aparecer como (healthy)

# 2. Carga inicial (ver "Carga inicial")
cd api && npm install && npm run seed

# 3. API (http://localhost:3000)
cd api && npm run start:dev

# 4. Front (http://localhost:3001)
cd web && npm install && npm run dev
```

Si antes levantaste todo con Docker, apágalo con `docker compose --profile app down`: los contenedores `api` y
`web` ocupan los puertos 3000 y 3001.

## Despliegue

La API y su PostgreSQL corren en un proyecto de Railway, y el Front en un proyecto de Vercel. Las dos plataformas
despliegan solas con cada push a `main`. El detalle está en
[`specs/07-despliegue-railway-y-vercel.md`](specs/07-despliegue-railway-y-vercel.md).

**1. Railway (API y PostgreSQL)**

1. Crear un proyecto y agregarle PostgreSQL (`railway init` y `railway add --database postgres`).
2. Crear el servicio `api` conectado a este repositorio, rama `main`, con Root Directory `/api`. Railway construye
   con `api/Dockerfile`. `api/railway.json` tiene la configuración del servicio (Dockerfile, healthcheck en
   `/health`, reinicio ante fallas): como no sigue al Root Directory, hay que fijar su ruta (`/api/railway.json`)
   en el panel, o poner esos mismos valores en el servicio.
3. Variables del servicio `api`:

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (referencia: red privada, sin copiar la URL) |
   | `JWT_SECRET` | `openssl rand -base64 48`, sin escribirlo en ningún archivo |
   | `JWT_EXPIRES_IN` | `8h` |
   | `CORS_ORIGIN` | La URL del Front en Vercel, sin `/` al final |
   | `TRUST_PROXY` | `2` (saltos de proxy en los que se confía) |
   | `PORT` | `3000` |

4. Generar el dominio público del servicio `api` con el puerto `3000`. Al arrancar, la API aplica la migración
   sola. `curl https://<api>/health` debe responder `200` con `database: up`.

**2. Vercel (Front)**

1. Importar el repositorio con framework Next.js y Root Directory `web`.
2. Definir `NEXT_PUBLIC_API_URL` = la URL de la API, en Production, y desplegar. La URL queda fija en el bundle al
   construir: si cambia, hay que redesplegar el Front.
3. Si la URL de producción del Front no es la de `CORS_ORIGIN`, corregir la variable en Railway.

**3. Carga inicial (y para restaurar los productos)**

La carga se corre a mano, no al arrancar la API. Lee `data/productos.csv` y las credenciales semilla del `.env`
versionado, y no duplica nada: repetirla restaura los productos borrados.

La base de datos no tiene acceso público: la carga corre dentro del contenedor de la API, por la red privada de
Railway, con `railway ssh` (requiere una llave registrada con `railway ssh keys add`). Desde la raíz del repo:

```bash
# 1. Copiar el CSV al contenedor
railway ssh --service api -- sh -c 'cat > /tmp/productos.csv' < data/productos.csv

# 2. Correr la carga con las credenciales semilla del .env versionado
railway ssh --service api -- sh -c "cd /app && env $(grep -E '^SEED_' .env | tr '\n' ' ') \
  CSV_PATH=/tmp/productos.csv node dist/import/seed.js"
```

El resumen debe mostrar las mismas cifras que la carga local: 110 productos y los dos usuarios.

## Carga inicial

Con la base de datos levantada (`docker compose up -d`):

```bash
cd api
npm install
npm run seed
```

No hace falta ningún paso previo: el comando compila la API, aplica las migraciones pendientes, carga
`data/productos.csv` en una sola transacción, crea los usuarios semilla e imprime un resumen. Con el CSV entregado,
la primera carga muestra:

```
Carga inicial: data/productos.csv (sha256 7166e20c…)
Filas leídas ............... 120
  Cargadas ................. 104
  Con advertencias ......... 6
  Omitidas ................. 1
  Rechazadas ............... 9
Rechazos por motivo:     duplicate_upc 2 · upc_invalid_format 2 · date_added_invalid 2 · subcategory_category_mismatch 1 · category_missing 1 · subcategory_missing 1
Advertencias por motivo: upc_check_digit_invalid 1 · upc_trimmed 1 · codes_uppercased 1 · description_empty 1 · updated_before_added 1 · columns_repaired 1
Staging ........ 120 filas nuevas, 0 ya registradas
Catálogo ....... 5 categorías, 17 subcategorías
Productos ...... 110 nuevos, 0 ya existían (total en BD: 110)
Usuarios ....... admin@prueba.local (admin), manager@prueba.local (manager)
```

**Recargar es seguro (idempotente).** Una segunda ejecución vuelve a procesar el archivo, pero no duplica nada:
muestra `0 filas nuevas, 120 ya registradas` y `0 nuevos, 110 ya existían`. Los productos editados desde la app
conservan sus cambios. Un producto borrado vuelve a crearse, porque es parte de la carga inicial. Los usuarios
semilla recuperan la contraseña y el rol del `.env`.

Para revisar qué pasó con cada fila:

```sql
select line_number, source_id, status, reasons from csv_import_rows where status <> 'loaded' order by line_number;
```

Otros comandos (en `api/`):

| Comando | Qué hace |
|---|---|
| `npm run migration:run` | Aplica las migraciones pendientes (la API y el seed ya lo hacen solos al arrancar) |
| `npm run migration:revert` | Deshace la última migración |
| `npm run migration:generate -- src/database/migrations/<Nombre>` | Genera una migración a partir de las entidades |
| `npm test` | Pruebas unitarias: validación del CSV (incluida una contra el archivo real), `AuthService`, `ProductsService` (también el orden, la búsqueda y la paginación del listado), las reglas del body de productos (`ProductInputDto`), la query del listado (`ListProductsQueryDto`) y el patrón de búsqueda (`toSearchPattern`) |
| `npm run test:e2e` | Pruebas e2e de login, guards, roles, productos (también la query del listado y `X-Total-Count`), categorías, formato de errores y `/health`. No necesitan la base de datos |
| `CSV_PATH=<ruta> npm run seed` | Carga otro archivo con la misma cabecera |

## Autenticación

Todos los endpoints exigen un token, salvo el login. El token se pide con `POST` y las credenciales van en el body:

```bash
curl -X POST localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin@prueba.local","password":"Admin123!"}'
```

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "expiresIn": "8h",
  "user": { "id": 1, "email": "admin@prueba.local", "role": "admin" }
}
```

El token se envía en el header `Authorization: Bearer <token>` en todas las peticiones. `GET /auth/me` devuelve el
usuario del token y sirve para comprobar que la sesión sigue viva:

```bash
TOKEN=$(curl -s -X POST localhost:3000/auth/login -H 'Content-Type: application/json' \
  -d '{"username":"admin@prueba.local","password":"Admin123!"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')
curl localhost:3000/auth/me -H "Authorization: Bearer $TOKEN"
```

La API quita los espacios de los extremos del `username` y lo pasa a minúsculas (`" ADMIN@Prueba.local "` entra).
La contraseña se compara tal cual: un espacio puede ser parte de ella.

| Situación | Respuesta |
|---|---|
| `username` o `password` vacíos (o el `username` de solo espacios) | `400` con `username es obligatorio` o `password es obligatorio` |
| Usuario inexistente o contraseña incorrecta | `401 Usuario o contraseña incorrectos` (el mismo mensaje en los dos casos) |
| Sin token, con un esquema distinto de `Bearer` o con un token alterado | `401 No autenticado` |
| Token expirado (duran **8 h**) | `401 La sesión expiró, inicia sesión de nuevo` |
| Rol sin permiso | `403 No tienes permiso para realizar esta acción` |
| `GET /auth/login?username=…&password=…` (el login del PDF) | `405` con el header `Allow: POST` y una explicación |
| Sexto intento de login en un minuto desde la misma IP | `429 Demasiados intentos de inicio de sesión, espera un minuto` |

El límite es de **5 intentos de login por minuto por IP** y cuenta también los logins correctos. Si lo alcanzas
probando a mano, espera un minuto o reinicia la API: el contador vive en memoria.

## API de productos y categorías

Todas las rutas exigen `Authorization: Bearer <token>` (ver [Autenticación](#autenticación)), salvo el `405` de
`GET /products/:id/delete`.

| Método | Ruta | Rol | Respuestas |
|---|---|---|---|
| GET | `/products` | admin, manager | 200 con `X-Total-Count`, 400 (ver [Orden, búsqueda y paginación](#orden-búsqueda-y-paginación-del-listado)) |
| GET | `/products/:id` | admin, manager | 200, 400, 404 |
| POST | `/products` | admin | 201, 400, 409 |
| PUT | `/products/:id` | admin | 200, 400, 404, 409 |
| DELETE | `/products/:id` | admin | 204 sin cuerpo, 400, 404 |
| GET | `/products/:id/delete` | público | 405 con `Allow: DELETE` (no borra nada) |
| GET | `/categories` | admin, manager | 200 |
| GET | `/categories/:categoryCode/subcategories` | admin, manager | 200, 404 |

`POST /products` y `PUT /products/:id` reciben el mismo body. `upcCode` (12 dígitos), `categoryCode` y
`subCategoryCode` son obligatorios, y `upcDescription` es opcional (hasta 500 caracteres):

```json
{
  "upcCode": "795106933306",
  "upcDescription": "Bebida Energizante Sin Azúcar 473ml Pack 6",
  "categoryCode": "BEB",
  "subCategoryCode": "BEB-ENE"
}
```

La API quita los espacios de los extremos y pasa los códigos a mayúsculas (`" beb "` es `BEB`). Valida que la
categoría exista, que la subcategoría exista y que pertenezca a esa categoría. Las fechas y el usuario de la
auditoría (`dateAdded`, `addedBy`, `updatedDate` y `modifiedBy`) los pone la API a partir del token. Las fechas van
en UTC, sin milisegundos.

```bash
# Crear (admin): 201 con el producto, 409 si el UPC ya existe
curl -X POST localhost:3000/products \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"upcCode":"012345678905","upcDescription":"Producto de prueba","categoryCode":"BEB","subCategoryCode":"BEB-ENE"}'

# Listar (admin o manager)
curl localhost:3000/products -H "Authorization: Bearer $TOKEN"
```

```json
{
  "id": 111,
  "upcCode": "012345678905",
  "upcDescription": "Producto de prueba",
  "categoryCode": "BEB",
  "subCategoryCode": "BEB-ENE",
  "dateAdded": "2026-12-07T20:15:03Z",
  "updatedDate": "2026-12-07T20:15:03Z",
  "addedBy": "admin@prueba.local",
  "modifiedBy": "admin@prueba.local"
}
```

### Orden, búsqueda y paginación del listado

`GET /products` acepta cuatro parámetros opcionales (SPEC 06). **Sin parámetros responde lo mismo que pide el PDF:**
un arreglo con todos los productos, ordenados por `id`. El body siempre es el arreglo, y el total de productos que
cumplen `q` (sin importar `page` ni `limit`) va en el header `X-Total-Count`, en toda respuesta `200`.

| Parámetro | Valores | Ausente |
|---|---|---|
| `sort` | `updated_desc` (última modificación primero), `updated_asc`, `description_asc` (A → Z), `description_desc` | Orden por `id` |
| `q` | Texto de hasta 100 caracteres. Busca en el UPC o en la descripción, sin distinguir mayúsculas ni vocales con tilde | Sin filtro |
| `limit` | `10`, `20`, `50` o `100` | Todos los productos |
| `page` | Entero desde `1`. Sin `limit` se ignora | `1` |

- Todos los órdenes desempatan por `id`, así una página no cambia entre una petición y otra. El orden por
  modificación usa la fecha de alta si el producto nunca se modificó. Los productos sin descripción van al final
  en los dos sentidos.
- `q=maiz` encuentra "Maíz", pero `pina` no encuentra "Piña": la `ñ` es otra letra. `%`, `_` y `\` se buscan
  literales.
- Una página fuera de rango responde `200` con `[]` y el `X-Total-Count` real.
- `?limit=37`, `?sort=price`, `?page=0` o un parámetro que no existe (`?foo=1`) responden `400` con el
  [formato común](#formato-de-los-errores), por ejemplo `"limit debe ser 10, 20, 50 o 100. Para ver todos, omítelo"`.

```bash
# Página 2 de 20, la última modificación primero
curl -i "localhost:3000/products?sort=updated_desc&limit=20&page=2" -H "Authorization: Bearer $TOKEN"

# Buscar sin tildes, de la A a la Z
curl -i "localhost:3000/products?q=maiz&sort=description_asc" -H "Authorization: Bearer $TOKEN"
```

```
HTTP/1.1 200 OK
X-Total-Count: 3
Access-Control-Expose-Headers: X-Total-Count
```

### Formato de los errores

Todo error de la API, en cualquier endpoint, tiene el mismo cuerpo:

```json
{
  "statusCode": 409,
  "error": "Conflict",
  "message": "Ya existe un producto con el UPC 795106933306",
  "requestId": "3f2b8c1e-6a0d-4e3b-9f5a-2c7d1e8b4a90"
}
```

`message` es una lista cuando falla la validación del body. Toda respuesta, también las exitosas, lleva el header
`X-Request-Id` con el mismo `requestId`. Ante un error inesperado (500), el cliente solo recibe
`Ocurrió un error inesperado. Si persiste, reporta este requestId a soporte.`, y el detalle (mensaje y stack) queda
en el log de la API con ese `requestId`.

## Salud de la API (`GET /health`)

Público: no pide token. Reporta el estado de la API y de la conexión a la base de datos (HU-E2), y es el
healthcheck del servicio `api` en `docker-compose.yml`.

```bash
curl -i http://localhost:3000/health
```

Con la base de datos arriba responde `200`:

```json
{
  "status": "ok",
  "info": { "api": { "status": "up" }, "database": { "status": "up" } },
  "error": {},
  "details": { "api": { "status": "up" }, "database": { "status": "up" } }
}
```

Si la base de datos está caída o no responde en 1,5 segundos, responde `503`:

```json
{
  "status": "error",
  "info": { "api": { "status": "up" } },
  "error": { "database": { "status": "down" } },
  "details": { "api": { "status": "up" }, "database": { "status": "down" } }
}
```

El detalle del error queda en el log de la API con el `requestId` del header `X-Request-Id`. Cuando la base de
datos vuelve, `/health` responde `200` otra vez sin reiniciar la API.

## Front

Next.js 16 (App Router) en `web/`, en http://localhost:3001. Con la base de datos y la API levantadas:

```bash
cd web && npm install && npm run dev
```

- **Configuración:** `web/.env` está versionado y solo tiene `NEXT_PUBLIC_API_URL=http://localhost:3000`. Es una URL
  pública que va al navegador: el Front no conoce `JWT_SECRET` ni ningún otro secreto.
- **Fuentes:** IBM Plex Sans y Plex Mono se descargan con `next/font/google` en `npm run dev` y `npm run build`.
  Sin red, el Front usa la fuente del sistema.
- **Datos:** TanStack Query pide y guarda en caché el listado, el detalle y el catálogo de categorías. Crear,
  editar o eliminar recarga el listado.
- **Pruebas:** `npm test` prueba el generador de UPC con el runner nativo de Node (`node --test`), sin
  dependencias. Necesita Node.js 22.18 o superior.

| Ruta | Qué muestra | admin | manager |
|---|---|---|---|
| `/login` | Formulario de login. Con una sesión guardada, va a `/products` | sí | sí |
| `/products` | Listado con búsqueda por UPC o descripción, orden, tamaño de página y paginación. Tabla desde 768 px y tarjetas en el móvil | Ver, editar, eliminar y "Nuevo producto" | Solo ver |
| `/products/:id` | Detalle con la clasificación y la auditoría | Editar y eliminar | Solo ver |
| `/products/new` | Formulario de alta con categoría y subcategoría dependientes, y el botón "Generar UPC" | sí | "No tienes permiso para crear ni editar productos." |
| `/products/:id/edit` | Formulario de edición con la auditoría en solo lectura | sí | "No tienes permiso para crear ni editar productos." |

Sin sesión, cualquier ruta salvo `/login` lleva al login. Al entrar a una pantalla protegida el Front valida el
token con `GET /auth/me`, y cualquier `401` (token vencido o alterado) cierra la sesión y lleva a
`/login?sesion=vencida`. Eliminar pide confirmación en un diálogo que nombra el producto y su UPC. Después de
crear, editar o eliminar, el listado muestra un aviso de confirmación.

**Listado (SPEC 06).** Al entrar se ven 20 productos, con la última modificación primero: lo recién creado o
editado queda arriba, junto al aviso. Arriba de la lista están "Buscar", "Ordenar por" (las cuatro opciones de
`sort`) y "Mostrar" (10, 20, 50, 100 o Todos). Abajo están "Anterior", "Página X de Y" y "Siguiente", que no se
muestran con "Todos" ni cuando todo cabe en una página. El contador dice "Mostrando 21–40 de 112 productos".

- Todo el estado vive en la URL: `/products?page=2&limit=10&sort=description_asc&q=leche` muestra lo mismo al
  recargar, al volver desde el detalle con "atrás" o al compartir el enlace. Un valor inválido en la URL
  (`limit=37`) usa el valor por defecto.
- La búsqueda la hace la API (`?q=`), así abarca todo el catálogo y no solo la página visible. Se envía 300 ms
  después de la última tecla.
- Cambiar el orden, el tamaño de página o la búsqueda vuelve a la página 1. Si la página ya no existe (por
  ejemplo, al eliminar el único producto de la última página), el listado pasa a la última página válida.

**Generador de UPC (SPEC 06).** En `/products/new`, "Generar UPC" llena el campo con un UPC-A válido: el prefijo `4`
más 10 dígitos al azar y el dígito verificador. Lo calcula el Front (`web/src/lib/upc.ts`). Si por azar ya existe,
la API responde el `409` de siempre bajo el campo, y se puede generar otro. En la edición no aparece.

## Supuestos y decisiones

El análisis completo está en [`specs/00-analisis-y-decisiones.md`](specs/00-analisis-y-decisiones.md). Cada
funcionalidad tiene su spec en [`specs/`](specs/).

### Tratamiento del CSV (HU-01)

- **Qué pide el PDF:** cargar las filas del CSV. **Qué se hizo:** el CSV trae filas con trampas (UPC duplicados, en
  notación científica o con letras, fechas inexistentes, subcategorías de otra categoría). Cargarlas tal cual
  rompería las reglas de negocio, así que cada fila se valida y queda registrada en la tabla de staging
  `csv_import_rows` con su línea original, su estado y sus motivos. Al catálogo solo pasan las filas válidas o
  normalizadas de forma segura. **Riesgo:** el catálogo tiene 110 productos y no 120. **Alternativa:** corregir a
  mano las 9 filas rechazadas y recargar. Ninguna fila se pierde: todas están en staging.
- **Cuatro estados por fila:** `loaded` (104), `loaded_with_warnings` (6, se cargaron después de normalizarlas),
  `skipped` (1, la segunda aparición idéntica del Id 2: no es un error, así que no se mezcla con los rechazos) y
  `rejected` (9). Siempre se cumple 120 = cargadas + con advertencias + omitidas + rechazadas.
- **Normalizaciones con advertencia:** recortar espacios del UPC, rellenar con un cero un UPC de exactamente 11
  dígitos (Excel le quita el cero a la izquierda), pasar los códigos a mayúsculas y unir la descripción partida por
  una coma sin comillas. Un dígito verificador UPC-A inválido, una descripción vacía o un `UpdatedDate` anterior a
  `DateAdded` también generan advertencia, pero la fila se carga.
- **Rechazos:** UPC que no queda en 12 dígitos, UPC ya cargado por una fila anterior, categoría o subcategoría
  vacías, subcategoría que no empieza por `<categoría>-` y fechas vacías, que no sean ISO `YYYY-MM-DDTHH:mm:ssZ` o
  que no existan. No se adivina ninguna zona horaria.
- **El UPC es `char(12)`, no un número:** así se conserva el cero a la izquierda (`010433218194`). Un `CHECK` exige
  12 dígitos y un `UNIQUE` impide duplicados en la propia base de datos.
- **Una sola transacción** para staging, catálogo, productos y usuarios: nunca queda una carga a medias. Si el
  archivo no existe o la cabecera no es la esperada, el seed termina con código 1 sin escribir nada.
- **Contraseñas:** los usuarios semilla se guardan con hash bcrypt (costo 10), nunca en texto plano. Sus
  credenciales están en el `.env` versionado (`SEED_*`).
- **Las migraciones se aplican solas** al arrancar la API y el seed (`migrationsRun`), con `synchronize`
  desactivado. El esquema solo cambia mediante migraciones versionadas.

### Autenticación y roles (HU-03, HU-04)

Cada punto se aparta del PDF a propósito. El detalle está en [`specs/02-autenticacion-y-roles.md`](specs/02-autenticacion-y-roles.md).

- **El secreto vive solo en la API; `X-Jwt-Secret` se ignora.** El PDF pide que el Front mande `JWT_SECRET` en
  un header y que la API firme con él. Así cualquiera podría firmar su propio token con `role: admin`, y el secreto
  quedaría en el bundle del navegador. La API firma y verifica solo con el `JWT_SECRET` de su `.env`, siempre con
  `HS256`, y no arranca si falta. **Riesgo:** un evaluador que mande el header espera que se use. **Alternativa:**
  ninguna segura. El `.env` se versiona porque el PDF lo pide para levantar sin configurar nada; en producción el
  secreto se inyecta como variable de entorno y no se versiona.
- **Mensaje único y tiempos igualados en el login.** Usuario inexistente y clave incorrecta responden el mismo 401.
  Con un usuario inexistente igual se ejecuta `bcrypt.compare` contra un hash ficticio del mismo costo, así el
  tiempo de respuesta tampoco revela qué emails existen. **Riesgo:** el usuario no sabe cuál de los dos datos
  falló. **Alternativa:** mensajes distintos, que permiten enumerar usuarios.
- **El token expira a las 8 h** (`JWT_EXPIRES_IN=8h`, una jornada). El PDF no pide expiración, y un token sin
  expiración sirve para siempre si lo roban. **Riesgo:** una sesión abierta más de 8 h vuelve al login.
  **Alternativa:** refresh tokens, fuera del alcance.
- **Login por `POST` con body, no por `GET` con query.** Las credenciales en la URL terminan en los logs del
  servidor y del proxy, en el historial del navegador y en el `Referer`. `GET /auth/login` responde `405` con
  `Allow: POST` y un mensaje que remite aquí, y nunca devuelve un token. **Riesgo:** una prueba literal del
  contrato del PDF falla. **Alternativa:** aceptar el `GET`, con el problema descrito.
- **El token va en `Authorization: Bearer`, no en el body.** El PDF pone el token en el body para crear, editar y
  eliminar. Un solo mecanismo para todas las peticiones es más simple y no mezcla autenticación con datos.
  **Riesgo:** un cliente que mande `token` en el body sin el header recibe 401, y con el header recibe un
  400 que explica dónde va el token. **Alternativa:** leer los dos lugares, con dos caminos que mantener.
- **CORS solo para `CORS_ORIGIN`** (por defecto `http://localhost:3001`, el Front). **Riesgo:** abrir el Front
  desde otro puerto u origen requiere cambiar la variable. **Alternativa:** CORS abierto, que expone la API a
  cualquier sitio.
- **El rol se lee del token, sin consultar la base de datos en cada petición.** **Riesgo:** un cambio de rol o un
  usuario borrado se aplica en el siguiente login, con un máximo de 8 h de desfase. No hay administración de
  usuarios en la app, así que el caso no se da. **Alternativa:** buscar al usuario en cada petición.
- **Límite de 5 intentos de login por minuto por IP**, solo en `POST /auth/login`. Frena la fuerza bruta contra las
  contraseñas. **Riesgo:** quien pruebe el login a mano puede ver un 429, y detrás de un proxy todos los clientes
  comparten IP y se bloquean entre sí. En la demo en línea lo resuelve `TRUST_PROXY` (SPEC 07).
  **Alternativa:** sin límite, con la fuerza bruta abierta.
- **Campos extra en el body responden 400.** `{"username": …, "password": …, "role": "admin"}` no se acepta en
  silencio: el cliente sabe que la API no usó ese campo.

### API de productos (HU-02, HU-04)

Cada punto se aparta del PDF a propósito. El detalle está en [`specs/03-api-productos-y-catalogo.md`](specs/03-api-productos-y-catalogo.md).

- **Eliminar con `DELETE /products/:id`, no con `GET /products/:id/delete`.** Un `GET` no debe tener efectos: el
  prefetch de los enlaces de Next, un crawler o un `<img src>` en otra página borrarían productos (CSRF).
  `GET /products/:id/delete` responde `405` con `Allow: DELETE` y un mensaje que remite aquí, sin leer el id ni
  tocar la base de datos. **Riesgo:** una prueba literal del contrato del PDF falla. **Alternativa:** aceptar el
  `GET`, con el problema descrito.
- **La auditoría la asigna la API.** El PDF manda `dateAdded`, `addedBy`, `updatedDate` y `modifiedBy` en el
  body. Si los manda el cliente, cualquiera puede firmar un cambio con el nombre de otro o con otra fecha. La API
  usa la hora del servidor y el email del token, y si alguno llega en el body responde `400` con un mensaje que lo
  explica. **Riesgo:** un cliente que siga el PDF al pie de la letra recibe 400. **Alternativa:** aceptarlos y
  descartarlos en silencio, y el cliente creería que la API guardó lo que mandó.
- **El token va en `Authorization: Bearer`, no en el body** (ver [Autenticación y roles](#autenticación-y-roles-hu-03-hu-04)).
  Si llega `token` en el body, el `400` dice dónde va. **Riesgo y alternativa:** los del punto citado.
- **Errores 5xx genéricos con `requestId`, sin el mensaje técnico.** El cliente recibe un mensaje fijo y el
  `requestId`. El mensaje original, el stack y la ruta quedan en el log de la API con el mismo `requestId`, y así
  soporte encuentra el error. La respuesta no filtra SQL, rutas de archivos ni versiones. **Riesgo:** quien
  depura desde el Front no ve la causa sin mirar el log. **Alternativa:** devolver el mensaje técnico, que da
  información a un atacante.
- **Editar con `PUT` y el body completo**, el mismo que el de crear. El PDF exige los tres códigos al crear y al
  editar, y el formulario manda todo. **Riesgo:** un cliente que quiera cambiar un solo campo tiene que mandar
  todos. **Alternativa:** `PATCH` parcial, que obliga a validar la subcategoría contra la categoría guardada.
- **El listado sin parámetros devuelve todos los productos**, ordenados por `id`, como pide el PDF. El orden, la
  búsqueda y la paginación son parámetros opcionales (SPEC 06, ver
  [Listado paginado y generador de UPC](#listado-paginado-y-generador-de-upc-spec-06)).
- **El UPC se valida como 12 dígitos, sin el dígito verificador UPC-A.** Es lo mismo que hace la carga, que deja
  entrar con advertencia la fila con el dígito verificador inválido. Así ese producto se puede editar sin cambiarle
  el UPC. **Riesgo:** se puede registrar un UPC que no existe en el mundo real. **Alternativa:** rechazar el dígito
  verificador inválido, y corregir antes ese producto del CSV.
- **Al crear, `updatedDate` y `modifiedBy` son iguales a `dateAdded` y `addedBy`.** Así todos los productos tienen
  la misma forma que los del CSV, y la columna "fecha de modificación" del listado nunca queda vacía.
  **Riesgo:** no se distingue un producto recién creado de uno editado en el mismo segundo. **Alternativa:** `null`
  hasta la primera edición.

### Front (HU-02, HU-03, HU-04)

Cada punto se aparta del PDF o elige entre opciones a propósito. El detalle está en [`specs/04-front-completo.md`](specs/04-front-completo.md).

- **La sesión vive en `localStorage`** (decisión 14 de la SPEC 00). El Front guarda la respuesta del login y manda
  el token en `Authorization: Bearer`. **Riesgo:** un XSS podría leer el token. React escapa todo el contenido, no
  hay `dangerouslySetInnerHTML` y el token expira a las 8 h. **Alternativa:** una cookie `httpOnly` emitida por la
  API, que también permitiría proteger las rutas en el servidor de Next.
- **El UPC duplicado se detecta con el `409` de la API, sin aviso previo.** HU-02 #5 pide avisar antes de guardar
  consultando el listado. Eso descarga todo el catálogo, tiene condición de carrera (otro admin puede guardar el
  mismo UPC entre la consulta y el guardado) y duplica la regla. El `409` sale del `UNIQUE` de la base de datos y
  se muestra bajo el campo UPC. **Riesgo:** el aviso llega al guardar y no al escribir. **Alternativa:** consultar
  el listado antes de enviar, con los problemas descritos.
- **La auditoría se muestra en solo lectura y no se envía.** El body de `POST` y `PUT` lleva solo `upcCode`,
  `upcDescription`, `categoryCode` y `subCategoryCode`. La fecha y el usuario los asigna la API (ver
  [API de productos](#api-de-productos-hu-02-hu-04)). **Riesgo:** quien espere editar `addedBy` desde el
  formulario no puede. **Alternativa:** ninguna segura.
- **El rol que decide los botones sale de `GET /auth/me`, no de `localStorage`.** Un rol editado a mano en el
  navegador no muestra acciones de admin, y la API igual respondería `403`. **Riesgo:** una petición más al entrar.
  **Alternativa:** leer el rol guardado, que se puede alterar.
- **Las fechas se muestran en hora de El Salvador (UTC−6)**, con `Intl.DateTimeFormat` y `America/El_Salvador`.
  El valor UTC exacto de la API queda en el atributo `dateTime` de `<time>` y se ve al pasar el mouse. Todos ven la
  misma hora sin importar la zona de su equipo. **Riesgo:** alguien fuera de El Salvador ve una hora distinta a la
  de su reloj. **Alternativa:** la zona del navegador.
- **Sin pruebas automatizadas de las pantallas del Front.** El Front se verificó con los criterios de aceptación de
  las SPEC 04 y 06. Solo el generador de UPC tiene una prueba unitaria. **Riesgo:** una regresión de una pantalla
  puede pasar desapercibida. **Alternativa:** pruebas con Playwright, en una spec futura.

### Listado paginado y generador de UPC (SPEC 06)

El detalle está en [`specs/06-listado-paginado-y-generador-upc.md`](specs/06-listado-paginado-y-generador-upc.md).

- **El total va en el header `X-Total-Count`, no en el body.** Así `GET /products` sin parámetros responde
  exactamente el arreglo del PDF, y el header va en toda respuesta `200`. CORS lo expone
  (`Access-Control-Expose-Headers`) para que el Front lo lea desde otro origen. **Riesgo:** un cliente que no lea
  headers no conoce el total. **Alternativa:** un sobre `{ items, total }`, que cambia el contrato del PDF.
- **Sin `limit` responde todos, y `limit` acepta solo 10, 20, 50 o 100.** "Todos" en el Front es no enviar `limit`.
  `page` sin `limit` se ignora, y una página fuera de rango responde `[]` con el total real: las dos son consultas
  válidas, y el Front corrige la página con el total. **Riesgo:** un cliente que pida `limit=25` recibe `400`.
  **Alternativa:** `limit` libre de 1 a 100.
- **Un parámetro desconocido responde `400`.** Es la regla que ya se aplica al body (`forbidNonWhitelisted`), y
  evita que un error de tipeo (`?limt=10`) devuelva todo en silencio. **Riesgo:** un cliente que mande un parámetro
  que el PDF no define recibe `400` donde antes recibía el listado. El mensaje dice cuál sobra. **Alternativa:**
  ignorar los parámetros desconocidos.
- **La búsqueda quita las tildes con `translate()` en SQL, y no quita la `ñ`.** No necesita la extensión `unaccent`
  ni una migración. La `ñ` es otra letra en español, así que "pina" no encuentra "Piña"; la búsqueda en memoria de
  la SPEC 04 sí la quitaba. `%`, `_` y `\` se escapan para que `?q=%` no devuelva todo el catálogo. **Riesgo:**
  otras letras con diacrítico (`à`, `ç`) se comparan tal cual. **Alternativa:** `unaccent`, con `CREATE EXTENSION`.
- **La paginación usa `offset`/`limit` y no `skip`/`take` de TypeORM.** Con el join a la subcategoría, `skip`/`take`
  arma una subconsulta con `DISTINCT` que no acepta ordenar por una expresión (`COALESCE`) y respondía `500`. La
  relación es muchos a uno (una fila por producto), así que el resultado es el mismo. **Riesgo:** si algún día se
  une una relación uno a muchos, las páginas se cortarían por filas y no por productos. **Alternativa:** `skip`/`take`
  ordenando por columnas en lugar de expresiones.
- **El estado del listado vive en la URL** y cambia con `router.replace`. Sobrevive a recargar y a volver desde el
  detalle, y se puede compartir. `replace` y no `push`: cada letra de la búsqueda o cada página no deja una entrada
  en el historial. **Riesgo:** "atrás" no recorre las páginas vistas, vuelve a la pantalla anterior.
  **Alternativa:** `push`, que llena el historial.
- **Eliminar desde el listado muestra el aviso sin navegar**, y se queda en la misma página, orden y búsqueda.
  Desde el detalle sigue navegando a `/products?aviso=eliminado`. Si el listado navegara con el aviso, competiría con
  la corrección de la página fuera de rango y el router de Next se quedaría solo con la última navegación, sin el
  aviso. **Riesgo:** el aviso de eliminar no se repite con el botón "atrás". **Alternativa:** ninguna más simple.
- **"Generar UPC" solo en el alta, con prefijo `4` y dígito verificador válido.** GS1 reserva el prefijo `4` para uso
  interno de la tienda, así que un UPC generado no coincide con el de un fabricante. Cambiarle el UPC a un producto
  existente por uno al azar no es un caso de uso real. **Riesgo:** dos UPC generados pueden coincidir; la
  probabilidad es despreciable y lo atrapa el `409`. **Alternativa:** un endpoint que genere y verifique, que suma
  un endpoint, un rol y pruebas, y aun así tiene carrera entre generar y guardar.
- **La API no valida el dígito verificador**, ni con el generador. El PDF no lo pide, y el producto 106 del CSV (con
  el verificador inválido) no se podría editar. **Riesgo y alternativa:** los del punto "El UPC se valida como 12
  dígitos" de [API de productos](#api-de-productos-hu-02-hu-04).
- **La prueba del generador usa `node --test` y no Jest ni Vitest.** El runner nativo de Node corre los `.ts` sin
  compilarlos y no suma dependencias a `web/`. Para eso `web/tsconfig.json` tiene `allowImportingTsExtensions`
  (válido porque ya usa `noEmit`), y el script silencia la advertencia `MODULE_TYPELESS_PACKAGE_JSON` de Node, que
  sale porque `web/package.json` no declara `"type": "module"`. **Riesgo:** necesita Node.js 22.18 o superior, y la
  prueba no corre en las imágenes de Docker. **Alternativa:** Vitest, una dependencia y una configuración para una
  sola función.

### Docker y salud de la API (HU-E1, HU-E2)

El detalle está en [`specs/05-salud-pruebas-y-docker.md`](specs/05-salud-pruebas-y-docker.md).

- **El compose del evaluador se extiende con el perfil `app`.** Los servicios `seed`, `api` y `web` solo se
  levantan con `--profile app`. `docker compose up -d` sigue levantando solo `db`, y `db` y `adminer` no cambian.
  **Riesgo:** quien no lea el README levanta solo la base de datos. **Alternativa:** servicios sin perfil, que
  ocuparían los puertos 3000 y 3001 del desarrollo local.
- **La carga corre en un servicio `seed` que termina**, y la API espera a que termine con éxito
  (`service_completed_successfully`). La carga sigue siendo un comando aparte (decisión 13 de la SPEC 00) y las
  migraciones las aplica `seed` antes que la API, así que no compiten. **Riesgo:** si la carga falla, la API no
  arranca. `docker compose logs seed` dice por qué. **Alternativa:** que la API cargue el CSV al arrancar, que
  mezcla el arranque con la carga.
- **El `503` de `/health` no lleva mensajes técnicos.** Lo responde `HealthController`, con el cuerpo de Terminus
  sin el `message` de cada indicador. El detalle va al log con el `requestId`. El filtro global de errores no
  cambia: el resto de los `5xx` sigue con el mensaje genérico. **Riesgo:** el cliente sabe qué indicador falló,
  pero no por qué. **Alternativa:** devolver el mensaje, que puede mostrar el host o el puerto de la base de datos.
- **`@nestjs/terminus` 11 y no 12.** La 12 solo se distribuye como módulo ES, y la API es CommonJS (Nest 11 con
  Jest). La 11 es la línea de Nest 11. **Riesgo:** con la conexión rechazada, Terminus 11 no expone el error del
  driver: el log dice `database: down`, y con un timeout dice `timeout of 1500ms exceeded`. **Alternativa:** pasar
  la API a módulos ES, o un indicador propio con `SELECT 1`.
- **La URL de la API queda fija al construir la imagen del Front** (`NEXT_PUBLIC_API_URL=http://localhost:3000`, de
  `web/.env`). Quien llama a la API es el navegador, en la máquina del evaluador, donde el puerto 3000 apunta al
  contenedor `api`. **Riesgo:** cambiar la URL obliga a reconstruir la imagen (`--build`). **Alternativa:** leer la
  URL en tiempo de ejecución, con un endpoint de configuración en el Front.
- **Imágenes sobre `node:22-alpine`**, una de las LTS que menciona el PDF. Alpine trae `wget`, que usa el
  healthcheck. La API se construye en dos etapas (solo dependencias de producción en la imagen final). El Front usa
  `next build` y `next start` con todas sus dependencias, sin tocar `next.config.ts`. **Riesgo:** la imagen del
  Front pesa más de lo necesario. **Alternativa:** `output: 'standalone'`, que obliga a cambiar la configuración.

### Despliegue en producción (SPEC 07)

El detalle está en [`specs/07-despliegue-railway-y-vercel.md`](specs/07-despliegue-railway-y-vercel.md). La demo en
línea es un extra: el PDF evalúa el proyecto en la máquina del evaluador.

- **`trust proxy` solo con `TRUST_PROXY`, y en Railway con 2 saltos.** Detrás del proxy, sin esa opción Express
  no ve la IP del cliente, y el límite de 5 logins por minuto deja de ser por persona. `TRUST_PROXY` es la
  cantidad de saltos de proxy en los que se confía. La spec planeaba `1`, pero en producción el sexto login seguido
  desde la misma máquina daba `200`: el borde de Railway agrega su propia IP al final de `X-Forwarded-For`, y esa
  IP cambia entre conexiones. Con `2`, Express toma la dirección anterior, la del cliente que vio Railway.
  **Riesgo:** si Railway cambia su cadena de proxies, el límite vuelve a fallar. Se comprueba con 6 logins
  seguidos, que deben dar `429`. **Alternativa:** activarlo siempre, que en local deja saltar el límite falseando
  `X-Forwarded-For`, o contar por el header `X-Real-IP` de Railway, que ata el código a una plataforma.
- **Un `JWT_SECRET` de producción distinto y fuera del repositorio.** El `.env` versionado sigue sirviendo para
  levantar en local, como pide el PDF. **Riesgo:** ninguno para la evaluación. **Alternativa:** reusar el secreto
  público, con el que cualquiera firmaría un token de admin.
- **PostgreSQL de Railway en el mismo proyecto, por la red privada** (`${{Postgres.DATABASE_URL}}`). Sin SSL ni
  latencia entre proveedores, y sin copiar la URL a mano. Railway usa PostgreSQL 18, y el compose local usa el 16.
  **Riesgo:** una diferencia de versión. La migración solo usa tipos y restricciones estándar. **Alternativa:**
  Neon o Supabase, que exigen SSL y obligan a tocar la conexión de TypeORM.
- **El Dockerfile de la SPEC 05, no Railpack.** La misma imagen que en local, con Node 22 fijo y sin el `.env` de
  la raíz adentro: si falta una variable, la API no arranca con un valor de desarrollo. Los valores de
  `api/railway.json` se fijaron en el servicio, porque la CLI de Railway no permite fijar la ruta del archivo.
  **Riesgo:** si alguien cambia `api/railway.json`, el servicio no lo toma hasta fijar la ruta en el panel.
  **Alternativa:** Railpack, que elige la versión de Node solo.
- **La carga corre dentro del contenedor de la API con `railway ssh`, no desde la máquina contra la URL pública
  de la BD** como planeaba la spec. Así PostgreSQL no queda expuesto a internet: no hace falta un proxy TCP
  público. **Riesgo:** repetirla exige una llave SSH registrada en Railway y copiar el CSV al contenedor, porque la
  imagen solo trae `api/`. **Alternativa:** el proxy TCP público de Railway, que deja la BD accesible desde
  internet, protegida solo por la contraseña.
- **Las credenciales semilla del README también en producción.** El evaluador entra sin pedir nada. **Riesgo:**
  cualquiera puede borrar o editar productos. Repetir la carga restaura los borrados. **Alternativa:** un admin
  privado, con el que la demo no mostraría el CRUD.
- **`CORS_ORIGIN` con un solo origen, el dominio de producción de Vercel**, sin cambiar el código de CORS:
  `https://catalogo-upc.vercel.app`. Las demás URLs de Vercel (los previews y los alias del equipo) no pueden
  llamar a la API.
  **Riesgo:** los previews de Vercel no pueden llamar a la API. **Alternativa:** varios orígenes separados por
  comas, que amplían la superficie.
- **Railway en vez de Render**, la idea inicial: el plan gratis de Render duerme la API a los 15 minutos, y el
  primer request tarda unos 50 s. Railway no duerme el servicio.

## Uso de IA

Documentado en [`ia/`](ia/README.md). El proyecto se trabaja con spec-driven development: las specs están en
[`specs/`](specs/).
