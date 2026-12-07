# Catálogo de Productos UPC

Aplicación full-stack para administrar un catálogo de productos identificados por código UPC: carga inicial
desde CSV a PostgreSQL, API REST en NestJS y Front en Next.js con autenticación JWT y roles.

> En construcción. Esta guía se completa a medida que avanza la implementación.

## Requisitos

- Node.js 20.12 o superior (20 LTS, 22 LTS) y npm
- Docker Desktop (o Docker Engine + Compose v2)
- Puertos libres: 5432, 3000 y 3001

## Levantar el proyecto

```bash
# 1. Base de datos
docker compose up -d
docker compose ps          # "db" debe aparecer como (healthy)

# 2. API (http://localhost:3000)
cd api && npm install && npm run start:dev

# 3. Front (http://localhost:3001)
cd web && npm install && npm run dev
```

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
| `npm test` | Pruebas unitarias: validación del CSV (incluida una contra el archivo real) y `AuthService` |
| `npm run test:e2e` | Pruebas e2e de login, guards y roles. No necesitan la base de datos |
| `CSV_PATH=<ruta> npm run seed` | Carga otro archivo con la misma cabecera |

## Credenciales de prueba

| Usuario | Contraseña | Rol |
|---|---|---|
| admin@prueba.local | Admin123! | admin |
| manager@prueba.local | Manager123! | manager |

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

| Situación | Respuesta |
|---|---|
| Usuario inexistente o contraseña incorrecta | `401 Usuario o contraseña incorrectos` (el mismo mensaje en los dos casos) |
| Sin token, con un esquema distinto de `Bearer` o con un token alterado | `401 No autenticado` |
| Token expirado (duran **8 h**) | `401 La sesión expiró, inicia sesión de nuevo` |
| Rol sin permiso | `403 No tienes permiso para realizar esta acción` |
| `GET /auth/login?username=…&password=…` (el login del PDF) | `405` con el header `Allow: POST` y una explicación |
| Sexto intento de login en un minuto desde la misma IP | `429 Demasiados intentos de inicio de sesión, espera un minuto` |

El límite es de **5 intentos de login por minuto por IP** y cuenta también los logins correctos. Si lo alcanzas
probando a mano, espera un minuto o reinicia la API: el contador vive en memoria.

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
  **Riesgo:** un cliente que mande `token` en el body recibe 401 (y 400 por el campo extra). **Alternativa:**
  leer los dos lugares, con dos caminos que mantener.
- **CORS solo para `CORS_ORIGIN`** (por defecto `http://localhost:3001`, el Front). **Riesgo:** abrir el Front
  desde otro puerto u origen requiere cambiar la variable. **Alternativa:** CORS abierto, que expone la API a
  cualquier sitio.
- **El rol se lee del token, sin consultar la base de datos en cada petición.** **Riesgo:** un cambio de rol o un
  usuario borrado se aplica en el siguiente login, con un máximo de 8 h de desfase. No hay administración de
  usuarios en la app, así que el caso no se da. **Alternativa:** buscar al usuario en cada petición.
- **Límite de 5 intentos de login por minuto por IP**, solo en `POST /auth/login`. Frena la fuerza bruta contra las
  contraseñas. **Riesgo:** quien pruebe el login a mano puede ver un 429, y detrás de un proxy todos los clientes
  comparten IP y se bloquean entre sí (`trust proxy` lo resolvería; la prueba corre en local).
  **Alternativa:** sin límite, con la fuerza bruta abierta.
- **Campos extra en el body responden 400.** `{"username": …, "password": …, "role": "admin"}` no se acepta en
  silencio: el cliente sabe que la API no usó ese campo.

## Uso de IA

Documentado en [`ia/`](ia/README.md). El proyecto se trabaja con spec-driven development: las specs están en
[`specs/`](specs/).
