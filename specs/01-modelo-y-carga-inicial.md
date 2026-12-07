# SPEC 01 — Modelo del catálogo y carga inicial del CSV

> **Estado:** Implementado
> **Depende de:** SPEC 00
> **Fecha:** 2026-12-07
> **Objetivo:** Crear el esquema del catálogo en PostgreSQL con migraciones TypeORM y un comando `npm run seed` idempotente que carga `data/productos.csv` vía staging, imprime un resumen y crea los usuarios semilla (HU-01).

## Por qué existe esta spec

Es la base de todo lo demás: las specs 02 a 05 leen y escriben sobre estas tablas. La SPEC 00 ya fijó el modelo,
el tratamiento fila por fila del CSV y la idempotencia. Esta spec decide **cómo se ejecuta**: dónde vive el
comando, cuándo corren las migraciones, qué reglas exactas aplica la validación y qué imprime el resumen.

## Alcance

**Dentro:**

- Configuración de la API: `@nestjs/config` leyendo el `.env` de la raíz y TypeORM con `synchronize: false`.
- Entidades `Category`, `Subcategory`, `Product`, `User` y `CsvImportRow`.
- Una migración inicial `InitialSchema` y los scripts `migration:generate`, `migration:run` y `migration:revert`.
- Validación de filas como funciones puras, con pruebas Jest de cada fila trampa de la SPEC 00.
- `ImportService`, que escribe staging, catálogo, productos y usuarios semilla en **una sola transacción**.
- El comando `npm run seed`, que aplica las migraciones pendientes, carga e imprime el resumen.
- Usuarios semilla `admin` y `manager` con contraseñas del `.env`, hasheadas con bcrypt.
- `README.md`: secciones "Carga inicial" y "Supuestos y decisiones" (tratamiento del CSV).
- Actualizar la SPEC 00 para agregar el estado `skipped`.

**Fuera (para specs futuras):**

- Login, JWT, guards y roles en endpoints (SPEC 02). Aquí solo se crean los usuarios.
- Cualquier endpoint HTTP, incluidos los de productos y categorías (SPEC 03).
- Nombres legibles de categorías y subcategorías: el CSV no los trae y quedan en `NULL`.
- Un endpoint de carga: la carga es un comando (SPEC 00, decisión 13).
- Validación del dígito verificador como regla de rechazo: solo genera advertencia.
- Pruebas e2e contra la base de datos real (SPEC 06, si hay tiempo).

## Modelo de datos

Esquema que crea la migración `InitialSchema` (resumen; los tipos son los definitivos):

```sql
categories (
  code          varchar(10) PRIMARY KEY,
  name          varchar(100) NULL
)
subcategories (
  code          varchar(20) PRIMARY KEY,
  category_code varchar(10) NOT NULL REFERENCES categories(code),
  name          varchar(100) NULL
)
products (
  id               serial PRIMARY KEY,
  upc_code         char(12) NOT NULL UNIQUE CHECK (upc_code ~ '^[0-9]{12}$'),
  upc_description  text NULL,
  subcategory_code varchar(20) NOT NULL REFERENCES subcategories(code),
  date_added       timestamptz NOT NULL,
  updated_date     timestamptz NULL,
  added_by         varchar(100) NOT NULL,
  modified_by      varchar(100) NULL
)
users (
  id            serial PRIMARY KEY,
  email         varchar(255) NOT NULL UNIQUE,
  password_hash varchar(255) NOT NULL,
  role          user_role NOT NULL            -- enum ('admin', 'manager')
)
csv_import_rows (
  id               serial PRIMARY KEY,
  file_sha256      char(64) NOT NULL,
  line_number      integer NOT NULL,          -- línea física del archivo; la cabecera es la 1
  source_id        text NULL,                 -- el "Id" del CSV, que no es llave
  upc_description  text NULL,                 -- columnas crudas, tal como vienen
  upc_code         text NULL,
  category_code    text NULL,
  subcategory_code text NULL,
  date_added       text NULL,
  updated_date     text NULL,
  added_by         text NULL,
  modified_by      text NULL,
  raw_line         text NOT NULL,             -- la línea original completa
  status           varchar(32) NOT NULL CHECK (status IN ('loaded','loaded_with_warnings','skipped','rejected')),
  reasons          text[] NOT NULL DEFAULT '{}',
  imported_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (file_sha256, line_number)
)
```

Archivos nuevos en `api/src/`:

| Archivo | Contenido |
|---|---|
| `database/data-source.ts` | Opciones de TypeORM compartidas por la app y la CLI de migraciones |
| `database/migrations/<timestamp>-InitialSchema.ts` | La migración inicial |
| `catalog/entities/category.entity.ts`, `catalog/entities/subcategory.entity.ts` | Catálogo |
| `products/entities/product.entity.ts` | Producto, con `@Check` y `@Unique` sobre `upc_code` |
| `users/entities/user.entity.ts`, `users/user-role.enum.ts` | Usuario y enum `UserRole` |
| `import/entities/csv-import-row.entity.ts` | Fila de staging |
| `import/row-validator.ts` y `import/row-validator.spec.ts` | `normalizeUpc`, `validateRow` y `validateRows`, con sus pruebas |
| `import/import.service.ts`, `import/import.module.ts` | Lectura, transacción y conteos |
| `import/seed.ts` | Punto de entrada de `npm run seed` |

Resultado de validar una fila (forma de `validateRow`):

```ts
type RowStatus = 'loaded' | 'loaded_with_warnings' | 'skipped' | 'rejected';
interface RowResult {
  lineNumber: number;
  raw: string[];             // columnas tal como llegaron del parser
  status: RowStatus;
  reasons: string[];         // códigos de la tabla de abajo
  product?: {                // solo si status es loaded o loaded_with_warnings
    upcCode: string; upcDescription: string | null;
    categoryCode: string; subCategoryCode: string;
    dateAdded: Date; updatedDate: Date; addedBy: string; modifiedBy: string;
  };
}
```

Reglas de validación, en orden. Los códigos de motivo son los textos exactos que se guardan en `reasons`:

| Regla | Resultado | Motivo |
|---|---|---|
| La fila tiene 10 columnas: se unen la 2 y la 3 con `", "` | advertencia | `columns_repaired` |
| La fila no tiene ni 9 ni 10 columnas | rechazo | `column_count_invalid` |
| La fila es idéntica a una anterior del mismo archivo | `skipped` | `duplicate_row` |
| El UPC tiene espacios al inicio o al final: `trim` | advertencia | `upc_trimmed` |
| El UPC tiene exactamente 11 dígitos: se rellena con un `0` a la izquierda | advertencia | `upc_padded` |
| El UPC no tiene 12 dígitos después de lo anterior | rechazo | `upc_invalid_format` |
| El dígito verificador UPC-A no cuadra | advertencia | `upc_check_digit_invalid` |
| Categoría o subcategoría en minúsculas: se pasan a mayúsculas | advertencia | `codes_uppercased` |
| Categoría vacía | rechazo | `category_missing` |
| Subcategoría vacía | rechazo | `subcategory_missing` |
| La subcategoría no empieza por `<categoría>-` | rechazo | `subcategory_category_mismatch` |
| `DateAdded` vacía, no ISO `YYYY-MM-DDTHH:mm:ssZ` o inexistente | rechazo | `date_added_invalid` |
| `UpdatedDate` vacía, no ISO o inexistente | rechazo | `updated_date_invalid` |
| `UpdatedDate` anterior a `DateAdded` | advertencia | `updated_before_added` |
| Descripción vacía | advertencia | `description_empty` |
| El UPC normalizado ya apareció en una fila cargada anterior del archivo | rechazo | `duplicate_upc` |

Una fila rechazada acumula todos sus motivos de rechazo y también sus advertencias. `duplicate_upc` se evalúa al
final y solo si la fila no tenía otro rechazo.

Resultado esperado con el `data/productos.csv` entregado (verificado con un script antes de escribir esta spec):

| Estado | Filas | Ids del CSV |
|---|---|---|
| `loaded` | 104 | el resto |
| `loaded_with_warnings` | 6 | 106, 107, 108, 111, 117, 118 |
| `skipped` | 1 | segunda aparición del 2 |
| `rejected` | 9 | 101 y 103 (`duplicate_upc`), 104 y 105 (`upc_invalid_format`), 112, 113, 114, 115 y 116 |

Eso da 110 productos, 5 categorías (`BEB`, `LAC`, `SNK`, `LIM`, `PAN`) y 17 subcategorías. Las categorías y
subcategorías se crean solo a partir de filas cargadas.

Variables nuevas en `.env` y `.env.example` (versionados):

```
SEED_ADMIN_EMAIL=admin@prueba.local
SEED_ADMIN_PASSWORD=Admin123!
SEED_MANAGER_EMAIL=manager@prueba.local
SEED_MANAGER_PASSWORD=Manager123!
```

`CSV_PATH` es opcional y no va en el `.env`. Por defecto apunta a `<raíz>/data/productos.csv`, resuelto desde
`__dirname` y no desde el directorio actual.

Resumen que imprime `npm run seed` (formato; los números son los de la primera carga):

```
Carga inicial: data/productos.csv (sha256 3f9a…)
Filas leídas ............... 120
  Cargadas ................. 104
  Con advertencias ......... 6
  Omitidas ................. 1
  Rechazadas ............... 9
Rechazos por motivo:  duplicate_upc 2 · upc_invalid_format 2 · date_added_invalid 2 · category_missing 1 · subcategory_missing 1 · subcategory_category_mismatch 1
Advertencias por motivo: columns_repaired 1 · upc_trimmed 1 · ...
Staging ........ 120 filas nuevas, 0 ya registradas
Catálogo ....... 5 categorías, 17 subcategorías
Productos ...... 110 nuevos, 0 ya existían (total en BD: 110)
Usuarios ....... admin@prueba.local (admin), manager@prueba.local (manager)
```

## Plan de implementación

Todos los comandos se ejecutan en `api/`, salvo que se indique otra cosa.

1. **Actualizar la SPEC 00.** Agregar `skipped` a los estados de staging ("Datos del CSV") y al modelo, con la razón
   (filas que no se cargan pero no son un error). Así esta spec no contradice a la 00.
2. **Configuración y conexión.** Instalar `@nestjs/config`, `@nestjs/typeorm`, `typeorm`, `pg`, `csv-parse` y
   `bcryptjs`. Crear `database/data-source.ts`: carga el `.env` de la raíz resolviendo la ruta con `__dirname`,
   usa `DATABASE_URL`, `synchronize: false`, entidades `**/*.entity.{ts,js}` y migraciones
   `database/migrations/*.{ts,js}`. Registrar `ConfigModule.forRoot({ isGlobal: true, envFilePath })` y
   `TypeOrmModule.forRoot({ ...opciones, migrationsRun: true })` en `app.module.ts`. Prueba: `npm run start:dev`
   conecta a la BD levantada con `docker compose up -d`.
3. **Entidades del catálogo.** `Category`, `Subcategory` y `Product`, con relaciones `ManyToOne`, `@Unique` y
   `@Check` sobre `upc_code`. Prueba: `npm run build` compila.
4. **Entidades de usuarios y staging.** `User` con `UserRole` y `CsvImportRow`. Prueba: `npm run build` compila.
5. **Migración inicial.** Agregar a `package.json` los scripts `typeorm`, `migration:generate`, `migration:run` y
   `migration:revert` (con `typeorm-ts-node-commonjs -d src/database/data-source.ts`). Generar
   `InitialSchema` y revisarla a mano contra el modelo de esta spec. Prueba: `migration:run` crea las 5 tablas,
   `migration:revert` las borra y `migration:run` las recrea.
6. **Validación por fila.** `import/row-validator.ts` con `normalizeUpc` y `validateRow` (todas las reglas de la
   tabla salvo `duplicate_row` y `duplicate_upc`). `row-validator.spec.ts` con un caso por fila trampa: 104, 105,
   106, 107, 108, 111, 112, 113, 114, 115, 116, 117 y 118. Prueba: `npm test` en verde.
7. **Validación del archivo.** `validateRows(rows)` aplica `duplicate_row` y `duplicate_upc` en el orden del
   archivo. Pruebas: Ids 2, 101 y 103, y una prueba que lee el `data/productos.csv` real con `csv-parse` y espera
   104 / 6 / 1 / 9. Prueba: `npm test` en verde.
8. **`ImportService.importCsv(path)`.** Lee el archivo, calcula el `sha256`, lo parsea con `csv-parse`
   (`relax_column_count`, `info` para el número de línea, sin `split(',')`) y verifica que la cabecera tenga las 9
   columnas esperadas. Si no, aborta sin escribir. Llama a `validateRows` y, en una sola transacción, inserta
   el staging (`ON CONFLICT (file_sha256, line_number) DO NOTHING`), las categorías y subcategorías
   (`ON CONFLICT (code) DO NOTHING`) y los productos (`ON CONFLICT (upc_code) DO NOTHING`). Devuelve los conteos,
   distinguiendo nuevos de ya existentes. Crear `ImportModule` y registrarlo en `AppModule`.
9. **Usuarios semilla.** `ImportService.seedUsers()` lee las cuatro variables `SEED_*`, hashea con
   `bcryptjs` (costo 10) y hace upsert por email: `ON CONFLICT (email) DO UPDATE SET password_hash, role`. Corre
   dentro de la misma transacción que el paso 8. Agregar las variables al `.env` y al `.env.example`.
10. **Comando `npm run seed`.** `import/seed.ts` arranca `NestFactory.createApplicationContext(AppModule)`, que
    aplica las migraciones pendientes por `migrationsRun`. Después ejecuta la importación y los usuarios, imprime
    el resumen, cierra el contexto y sale con código 0. Ante cualquier error imprime el mensaje y sale con código
    1. Script: `"seed": "nest build && node dist/import/seed.js"`.
11. **README.** Completar "Carga inicial" (comandos, resumen esperado, qué pasa al recargar) y agregar a "Supuestos
    y decisiones" el tratamiento del CSV: staging, rechazos, `skipped`, UPC como `char(12)`, contraseñas con bcrypt
    y que una recarga recrea los productos borrados.

## Criterios de aceptación

- [x] Con la BD vacía (`docker compose down -v && docker compose up -d`), `cd api && npm install && npm run seed`
      termina con código 0 sin ningún paso previo.
- [x] `\dt` muestra `categories`, `subcategories`, `products`, `users`, `csv_import_rows` y `migrations`.
- [x] `npm run migration:revert` borra las 5 tablas y `npm run migration:run` las vuelve a crear.
- [x] El resumen de la primera carga muestra 120 leídas, 104 cargadas, 6 con advertencias, 1 omitida, 9 rechazadas,
      5 categorías, 17 subcategorías y 110 productos nuevos.
- [x] `select status, count(*) from csv_import_rows group by status` devuelve 104 / 6 / 1 / 9, y cada fila
      rechazada tiene al menos un motivo en `reasons`.
- [x] `select count(*) from products` devuelve 110.
- [x] Existe un producto con `upc_code = '010433218194'` (el cero a la izquierda se conserva) y solo uno.
- [x] El producto con UPC `930103105183` tiene la descripción `Cereal Maíz Azucarado 500g, Pack 2`.
- [x] El producto del Id 108 tiene `subcategory_code = 'LAC-YOG'`, en mayúsculas.
- [x] `select count(*) from products p join subcategories s on s.code = p.subcategory_code where s.code not like s.category_code || '-%'` devuelve 0.
- [x] Un `insert` manual en `products` con `upc_code = '12345678901A'` falla por el `CHECK`, y otro con un UPC
      existente falla por el `UNIQUE`.
- [x] Una segunda ejecución de `npm run seed` termina con código 0, muestra "0 nuevos, 110 ya existían" y
      "0 filas nuevas, 120 ya registradas". Los conteos de `products` y `csv_import_rows` no cambian.
- [x] Si se cambia `upc_description` de un producto por SQL y se recarga, la descripción editada se mantiene.
- [x] Si se borra un producto por SQL y se recarga, el resumen muestra "1 nuevos" y el producto vuelve.
- [x] `users` tiene exactamente `admin@prueba.local` (`admin`) y `manager@prueba.local` (`manager`), y ningún
      `password_hash` contiene la contraseña en texto plano (todos empiezan por `$2`).
- [x] Después de `update users set role = 'manager' where email = 'admin@prueba.local'`, una recarga deja de nuevo
      `role = 'admin'`.
- [x] Con un `CSV_PATH` que no existe, `npm run seed` sale con código 1, un mensaje que nombra la ruta y sin
      escribir nada en la BD.
- [x] `npm test` pasa e incluye casos para los Ids 2, 101, 103, 104, 105, 106, 107, 108, 111, 112, 113, 114, 115,
      116, 117 y 118, más la prueba del archivo completo.
- [x] `npm run start:dev` arranca sin errores sobre la BD ya migrada y no modifica el esquema.
- [x] El `README.md` tiene "Carga inicial" completa y el tratamiento del CSV en "Supuestos y decisiones".
- [x] La SPEC 00 incluye el estado `skipped`.

## Decisiones tomadas y descartadas

- **Sí:** el comando arranca `NestFactory.createApplicationContext(AppModule)` y llama a `ImportService`. Reutiliza
  la configuración de TypeORM, la lógica vive en un módulo y se prueba con Jest.
- **No:** un script con un `DataSource` suelto. Duplica la configuración y deja la lógica fuera de los módulos.
- **No:** `nest-commander`. Es una dependencia y más código para un solo comando.
- **Sí:** las migraciones se aplican solas (`migrationsRun: true`) al arrancar la API y al correr el seed, y además
  existe `npm run migration:run`. El evaluador solo ejecuta `docker compose up -d` y `npm run seed`.
- **No:** las migraciones como paso manual obligatorio. Si el evaluador se lo salta, el seed falla.
- **Sí:** cuarto estado `skipped` para la fila idéntica duplicada. Así los números cuadran
  (120 = cargadas + con advertencias + omitidas + rechazadas) y un duplicado inofensivo no se mezcla con datos
  inválidos. Requiere actualizar la SPEC 00 (paso 1).
- **No:** marcarla `rejected` con motivo `duplicate_row`.
- **Sí:** credenciales semilla en el `.env` versionado. El upsert por email actualiza `password_hash` y `role`, así
  las credenciales del README siempre funcionan después de un seed.
- **No:** credenciales fijas en el código, ni un upsert con `DO NOTHING` que deje el README desactualizado.
- **Sí:** la recarga reprocesa el archivo y el resumen separa nuevos de ya existentes. Hace visible la
  idempotencia y recrea los productos borrados, como documenta la SPEC 00.
- **No:** detener la recarga si el `file_sha256` ya existe. No recrearía productos borrados.
- **Sí:** solo un UPC de exactamente 11 dígitos se rellena a 12. Es el patrón de Excel y explica el Id 103.
- **No:** rellenar cualquier UPC corto, porque inventaría UPC a partir de basura. Tampoco rechazar todo lo corto,
  porque el 103 se rechazaría por longitud y no por colisión, contra lo que documenta la SPEC 00.
- **Sí:** la pertenencia subcategoría → categoría se decide por prefijo (`LAC-LEC` empieza por `LAC-`). Es
  determinista y una fila mala al principio del archivo no puede envenenar el catálogo.
- **No:** "la primera aparición manda". Depende del orden del archivo.
- **Sí:** una sola transacción para staging, catálogo, productos y usuarios. Nunca queda una carga a medias.
  Las filas inválidas no son fallos: se registran como `rejected` y la carga sigue.
- **No:** confirmar fila por fila.
- **Sí:** pruebas Jest de la validación en esta spec. La tabla de trampas de la SPEC 00 ya trae los casos, y
  sirve de red para el cambio en vivo.
- **Sí:** un solo `.env` en la raíz, leído con `envFilePath` resuelto desde `__dirname`. Una sola fuente de verdad
  que ya usa el `docker-compose.yml`.
- **No:** un `api/.env` propio, que duplicaría `DATABASE_URL` y la contraseña de Postgres.
- **Sí:** la migración se genera desde las entidades (`@Check`, `@Unique`) y se revisa a mano. Entidades y esquema
  no se desincronizan.
- **Sí:** el estado de staging describe el **resultado de validar** la fila, no si el `INSERT` insertó. Si el
  producto ya existía (recarga o alta previa desde la app), la fila sigue `loaded` y el resumen lo cuenta en
  "ya existían".
- **Sí:** fechas vacías se rechazan igual que las inválidas, porque un producto sin `date_added` rompe la
  auditoría. El CSV entregado no trae fechas vacías, así que no cambia ningún conteo.
- **Sí:** `seed` corre sobre el código compilado (`nest build && node dist/...`) y no con `ts-node`. Es menos
  frágil con versiones nuevas de Node.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| `typeorm-ts-node-commonjs` falla con Node 26 (lo instalado) | Alternativa: compilar y correr `typeorm migration:run -d dist/database/data-source.js`. `seed` ya usa el código compilado |
| La ruta del `.env` cambia entre `src/` y `dist/` | Se resuelve con `__dirname` a la misma profundidad en ambos. Lo verifica el criterio "termina con código 0 sin ningún paso previo" |
| El evaluador corre el seed dos veces y espera ver 120 inserciones | El resumen dice explícitamente "ya existían" y "ya registradas", y el README explica la idempotencia |
| `migrationsRun` en la API aplica una migración no deseada en la defensa | Solo existe `InitialSchema`, y cualquier migración nueva pasa por una spec aprobada |
| Un CSV con otra cabecera carga basura en columnas equivocadas | La cabecera se verifica contra las 9 columnas esperadas antes de escribir nada |

## Lo que **no** está en esta spec

- Login, JWT, guards y roles (SPEC 02).
- Endpoints de productos, categorías y subcategorías (SPEC 03).
- Front (SPEC 04 y 05).
- `/health` y pruebas e2e (SPEC 06).
- Nombres de categorías y subcategorías, y su CRUD.
- Un endpoint de carga.

Cada una de esas cosas tiene su propia spec en la hoja de ruta de la SPEC 00.
