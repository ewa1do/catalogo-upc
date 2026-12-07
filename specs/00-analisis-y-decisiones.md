# SPEC 00 — Análisis del enunciado y decisiones transversales

> **Estado:** APROBADO
> **Depende de:** ninguna
> **Fecha:** 2026-12-07
> **Objetivo:** Fijar las decisiones de seguridad, datos y arquitectura que todas las demás specs heredan.

Spec marco: no se implementa con `/spec-impl`. Cada spec de funcionalidad (`01-…` en adelante) la cita como
dependencia en lugar de repetir estas decisiones.

Fuentes: `PruebaTecnica_Productos_UPC.pdf` (fuera del repo), `data/productos.csv`, `docker-compose.yml` y
`.env.example`. Entrega: **hoy a las 10:00 p. m. hora de El Salvador**. Lo obligatorio es HU-01 a HU-04.

## Por qué existe esta spec

Varios requisitos del PDF contradicen buenas prácticas, y el CSV trae filas sucias a propósito. El evaluador
mide el "criterio propio". La postura es **cumplir la funcionalidad, no abrir agujeros de seguridad y documentar
cada desviación** en la sección "Supuestos y decisiones" del `README.md`.

## Alcance

**Dentro:**

- HU-01: modelo del catálogo y carga inicial desde el CSV.
- HU-02: CRUD de productos (API y Front).
- HU-03: autenticación con JWT.
- HU-04: rol manager de solo consulta.
- Consulta de solo lectura de categorías y subcategorías para los formularios.
- Extras, solo con lo obligatorio terminado: HU-E1 (Jest), HU-E2 (`/health`), HU-E3 (selects dependientes).

**Fuera (lo excluye el PDF):**

- CRUD de categorías y subcategorías.
- Administración de usuarios y roles desde el Front.

## Decisiones de seguridad: desviaciones del PDF

| # | Lo que pide el PDF | Problema | Decisión |
|---|---|---|---|
| 1 | El Front envía `JWT_SECRET` en `X-Jwt-Secret` y la API firma y valida con ese secreto | Cualquiera puede firmar su propio token con `role: admin`, lo que anula la autenticación. Además `NEXT_PUBLIC_*` queda en el bundle del navegador | La API firma y valida **solo** con `JWT_SECRET` de su propio `.env`. El header se ignora. El Front no conoce el secreto |
| 2 | Contraseñas legibles desde la BD para que soporte las consulte | Texto plano: una fuga de la BD expone todas las cuentas | Hash con bcrypt. Una clave olvidada se resetea (fuera de alcance), no se lee |
| 3 | El 401 del login dice si el usuario no existe o si la clave es incorrecta | Enumeración de usuarios | Mensaje único: "Usuario o contraseña incorrectos" |
| 4 | El token no expira | Un token robado sirve para siempre | Expiración por `JWT_EXPIRES_IN` (el `.env.example` del evaluador trae `1h`). Valor: `8h`, una jornada |
| 5 | Login por `GET /auth/login?username=&password=` | Credenciales en logs de servidor y proxy, historial del navegador y `Referer` | `POST /auth/login` con body. `GET /auth/login` no autentica: responde `405` con un mensaje que indica usar el `POST` y remite al README |
| 6 | En crear, editar y eliminar el token va en el body (`token`) | Inconsistente, termina en logs de body y mezcla autenticación con datos | `Authorization: Bearer` en **todas** las peticiones |
| 7 | Eliminar con `GET /products/:id/delete` desde un enlace | GET no debe tener efectos: el prefetch de Next, un crawler o un `<img src>` borran datos (CSRF) | `DELETE /products/:id` desde un botón con confirmación |
| 8 | El Front envía `DateAdded`, `AddedBy`, `UpdatedDate` y `ModifiedBy` | Auditoría falsificable por el cliente | La API las asigna: fechas con `now()` y usuario desde el token. El Front las muestra en solo lectura |
| 9 | El Front descarga todo el listado para ver si el UPC ya existe | No escala y tiene condición de carrera | La regla vive en la BD (`UNIQUE`) y la API responde `409`. El Front muestra ese error en el campo |
| 10 | Errores inesperados devuelven el mensaje técnico completo | Filtra SQL, rutas y versiones | Filtro global: al cliente un mensaje genérico con `requestId`, y el detalle completo al log con ese `requestId` |
| 11 | UPC guardado como campo numérico | **Pierde ceros a la izquierda**: `010433218194` pasaría a `10433218194` (Id 103 del CSV) | `char(12)` con `CHECK (upc_code ~ '^[0-9]{12}$')`. La diferencia de espacio es mínima y la búsqueda por igualdad con índice es igual de rápida. Alternativa defendible: `bigint` + `lpad(…, 12, '0')` al leer |
| 12 | CORS desde cualquier origen | Superficie innecesaria | Origen permitido por `CORS_ORIGIN`, por defecto `http://localhost:3001` |
| 13 | Endpoint de carga sin token | Cualquiera puede relanzar la carga | La carga es un **comando** (`npm run seed`), no un endpoint |
| 14 | Token en `localStorage` | Accesible ante un XSS | Se cumple, porque el PDF dice "debe". Se anota que una cookie `httpOnly` sería mejor |

Para la defensa, cada fila tiene que poder explicarse en una frase: qué pedía el PDF, qué riesgo tiene y qué se
hizo en su lugar.

## Datos del CSV: 120 filas con trampas

"Cargar todas las filas tal como vienen" choca con las reglas de negocio (UPC único, subcategoría que pertenece
a la categoría, campos obligatorios). Decisión:

- **Tabla de staging `csv_import_rows`** con **las 120 filas crudas**: columnas como texto, número de línea,
  estado (`loaded`, `loaded_with_warnings`, `skipped`, `rejected`) y motivos. No se pierde ningún registro.
  `skipped` es para las filas que no se cargan pero no son un error (una fila idéntica a otra anterior): así
  120 = cargadas + con advertencias + omitidas + rechazadas, y un duplicado inofensivo no se mezcla con datos
  inválidos (decidido en la SPEC 01).
- **Tablas del catálogo** solo con filas válidas o normalizadas de forma segura.
- **Resumen** al terminar: filas leídas, cargadas, con advertencias, omitidas, rechazadas por motivo, y conteos de
  categorías, subcategorías y productos.

Hallazgos verificados con un script, identificados por el `Id` del CSV:

| Id | Problema | Tratamiento |
|---|---|---|
| 2 (dos veces) | Fila idéntica duplicada | Se omite la segunda (estado `skipped`) |
| 50 (dos veces) | Mismo Id, productos distintos | El Id del CSV no es llave: se guarda como `source_id`. Se cargan ambos |
| 9 y 101 | Mismo UPC `731135748917`, productos distintos | Se carga el primero. El 101 se **rechaza** por UPC duplicado |
| 102 y 103 | `010433218194` y `10433218194` (Excel le quitó el cero) | 103 se rechaza: al rellenarlo a 12 dígitos coincide con 102 |
| 104 | UPC `4.24E+11` (notación científica) | Rechazada: irrecuperable |
| 105 | UPC `32871O122691` (letra O) | Rechazada: no se adivina |
| 106 | Dígito verificador UPC-A inválido | Se carga con advertencia, porque el PDF no exige validarlo |
| 107 | UPC con espacios | `trim` (advertencia) |
| 108 | `lac` / `lac-yog` en minúsculas | Se normaliza a mayúsculas (advertencia) |
| 109, 110 | Comas y comillas dentro de campos entrecomillados | Parser CSV real (`csv-parse`), nunca `split(',')` |
| 111 | Descripción vacía | Se carga: solo UPC, categoría y subcategoría son obligatorios (advertencia) |
| 112 | `LAC-LEC` con categoría `BEB` | Rechazada: la subcategoría no pertenece a la categoría |
| 113 | Categoría vacía | Rechazada |
| 114 | Subcategoría vacía | Rechazada |
| 115 | Fecha `2026-02-30` | Rechazada: fecha inexistente |
| 116 | Fecha `15/03/2026 10:00` (no es ISO y no trae zona) | Rechazada: no se asume zona horaria |
| 117 | `UpdatedDate` anterior a `DateAdded` | Se carga con advertencia |
| 118 | Coma sin comillas en la descripción (10 columnas) | Se repara uniendo las columnas 2 y 3 (`Cereal Maíz Azucarado 500g, Pack 2`). Advertencia |

**Idempotencia:** productos con `INSERT … ON CONFLICT (upc_code) DO NOTHING`, para que una recarga no pise ediciones
hechas desde la app. Staging con `UNIQUE (file_sha256, line_number)`. Upsert de categorías, subcategorías y
usuarios (estos últimos por email). Si se recarga después de borrar un producto, el producto vuelve: es lo
esperado de una "carga inicial" y queda documentado.

## Modelo de datos

```
categories      (code varchar PK, name varchar NULL)          -- el CSV no trae nombres
subcategories   (code varchar PK, category_code FK → categories, name varchar NULL)
products        (id serial PK, upc_code char(12) UNIQUE + CHECK, upc_description text NULL,
                 subcategory_code FK → subcategories,
                 date_added timestamptz, updated_date timestamptz, added_by varchar, modified_by varchar)
users           (id serial PK, email varchar UNIQUE, password_hash varchar, role enum('admin','manager'))
csv_import_rows (id, file_sha256, line_number, source_id, columnas crudas text…,
                 status ('loaded','loaded_with_warnings','skipped','rejected'), reasons text[], imported_at)
```

- El producto guarda solo la subcategoría y la categoría sale de la relación. Así es **imposible** que quede con
  una categoría que no corresponde a su subcategoría (HU-01, criterio 2).
- La API recibe `categoryCode` y `subCategoryCode` y valida que coincidan (400 si no).
- Fechas en `timestamptz`, serializadas como `YYYY-MM-DDTHH:mm:ssZ`, sin milisegundos, como pide el PDF.

## Arquitectura

- `api/`: NestJS 11, TypeORM con **migraciones** (`synchronize: false`), `class-validator`, `@nestjs/jwt`,
  `bcryptjs`, `csv-parse` y Jest. Módulos: `auth`, `users`, `catalog` (categorías y subcategorías de solo
  lectura), `products`, `import` (comando de carga), `health` y `common` (filtro de errores y decoradores
  `@Roles` y `@CurrentUser`).
- `web/`: Next.js 16 (App Router), cliente `src/lib/api.ts` que agrega el token, sesión en `localStorage` y
  páginas `/login`, `/products`, `/products/new`, `/products/[id]` y `/products/[id]/edit`.
- `docker-compose.yml` del evaluador, extendido con el perfil `app` (SPEC 05): servicios `seed`, `api` y `web`.
  `docker compose up -d` sin perfil sigue levantando solo `db`.
- Demo en línea (extra, SPEC 07): la API y su PostgreSQL corren en Railway, y el Front en Vercel. La evaluación
  sigue siendo local.

Endpoints:

| Método | Ruta | Rol |
|---|---|---|
| POST | `/auth/login` | público |
| GET | `/auth/login`: responde `405` y explica que se use el `POST` (decisión 5) | público |
| GET | `/auth/me`: devuelve el usuario del token (SPEC 02) | admin, manager |
| GET | `/products`: acepta `sort`, `q`, `page` y `limit` opcionales y responde el total en `X-Total-Count` (SPEC 06). Sin parámetros, todos ordenados por `id` | admin, manager |
| GET | `/products/:id` | admin, manager |
| POST | `/products` | admin |
| PUT | `/products/:id`: body completo, el mismo que el `POST` (SPEC 03) | admin |
| DELETE | `/products/:id` | admin |
| GET | `/products/:id/delete`: responde `405` con `Allow: DELETE` y explica que se use el `DELETE` (decisión 7, SPEC 03) | público |
| GET | `/categories`, `/categories/:categoryCode/subcategories` | admin, manager |
| GET | `/health` (extra) | público |

Códigos de respuesta: 400 validación, 401 sin token, token inválido o credenciales incorrectas, 403 rol,
404 inexistente, 405 login por `GET` y borrado por `GET /products/:id/delete`, 409 UPC duplicado, 429 límite de intentos de login (5 por minuto
por IP, SPEC 02) y 500 genérico con `requestId`.

## Hoja de ruta de specs

Cada una se crea con `/spec`, se aprueba a mano y se implementa con `/spec-impl`.

| Spec | Historias | Depende de |
|---|---|---|
| `01-modelo-y-carga-inicial` | HU-01: TypeORM, migraciones, comando de carga con staging y resumen, usuarios semilla | 00 |
| `02-autenticacion-y-roles` | HU-03 (API), HU-04 #4: login, JWT, guards de token y de rol | 01 |
| `03-api-productos-y-catalogo` | HU-02 (API): CRUD, endpoints de categorías, validaciones, 404/409, filtro de errores | 01, 02 |
| `04-front-completo` | HU-02, HU-03 y HU-04 (Front) y HU-E3: login, logout, listado, detalle, crear, editar, eliminar, selects dependientes, ocultar acciones al manager | 02, 03 |
| `05-salud-pruebas-y-docker` | HU-E1 (cierre: prueba unitaria del DTO), HU-E2 (`/health` con Terminus como healthcheck) y el compose completo con el perfil `app` | 01, 03, 04 |
| `06-listado-paginado-y-generador-upc` | Mejora de HU-02: orden, búsqueda y paginación de `GET /products` en la API, selects de orden y tamaño de página en `/products`, y botón "Generar UPC" en el alta | 03, 04 |
| `07-despliegue-railway-y-vercel` | Extra: demo en línea con la API y PostgreSQL en Railway y el Front en Vercel, `trust proxy` con `TRUST_PROXY=1` para que el límite de login siga siendo por IP | 02, 05 |

Hitos sugeridos (hora de El Salvador): API (01 a 03) ~4:00 p. m., Front (04) ~7:00 p. m., extras y docs
~9:00 p. m., push final con margen antes de las 10:00 p. m.

## Criterios de aceptación del proyecto

- [ ] El repositorio es público y el último commit es anterior a las 10:00 p. m. hora de El Salvador.
- [ ] El historial tiene commits incrementales con Conventional Commits.
- [ ] `ia/` existe en la raíz con `README.md`, `prompts/` y `planes/`.
- [ ] El `README.md` explica cómo levantar la base de datos, la API y el Front, cómo ejecutar la carga, las
      credenciales, un ejemplo de login y los supuestos y decisiones.
- [ ] El `.env` está versionado y el proyecto levanta sin configurar nada.
- [ ] Cada desviación de la tabla de seguridad aparece en "Supuestos y decisiones".

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El evaluador prueba el contrato literal (GET de login, `X-Jwt-Secret`, token en el body) y lo da por incumplido | Cada desviación documentada con su riesgo en el README, y defendida en la sesión. El `GET` de login responde `405` con la explicación, así una prueba literal ve que es deliberado |
| No alcanza el tiempo para las seis specs | 01 a 05 cubren lo obligatorio. La 06 es opcional. Rondas de preguntas cortas, porque esta spec ya cierra las decisiones grandes |
| Node 26 instalado y el PDF menciona 20 o 22 LTS | Verificar build y pruebas. Declarar `engines` y el supuesto en el README |

## Lo que **no** está en esta spec

- Código: esta spec solo fija decisiones.
- CRUD de categorías, subcategorías y usuarios.
- Recuperación de contraseña.
