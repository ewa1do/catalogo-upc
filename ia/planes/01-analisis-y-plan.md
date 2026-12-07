# Plan 01: análisis del enunciado y plan de implementación

Generado con Claude Code (Claude Opus 5.5) a partir de `PruebaTecnica_Productos_UPC.pdf`, `data/productos.csv`,
`docker-compose.yml` y `.env.example`. Revisado por el candidato antes de implementar.

Entrega: hoy, **10:00 p. m. hora de El Salvador** (12:00 a. m. hora de Venezuela). Lo obligatorio es HU-01 a HU-04.

## 1. Lectura del enunciado: requisitos que contradicen buenas prácticas

Varios requisitos están escritos para ver si el candidato los implementa sin criterio. La postura propuesta es
**cumplir la funcionalidad, no abrir agujeros de seguridad, y documentar cada desviación** en la sección
"Supuestos y decisiones" del README.

| # | Lo que pide el PDF | Problema | Decisión propuesta |
|---|---|---|---|
| 1 | El Front envía `JWT_SECRET` en `X-Jwt-Secret` y la API firma/valida con ese secreto | Cualquiera puede firmar su propio token con `role: admin`. Anula la autenticación por completo. Además `NEXT_PUBLIC_*` queda en el bundle del navegador | La API firma y valida **solo** con `JWT_SECRET` de su propio `.env`. El header se ignora. El Front no conoce el secreto |
| 2 | Contraseñas legibles desde la BD para que soporte las consulte | Texto plano: una fuga de la BD expone todas las cuentas | Hash con bcrypt. Si alguien olvida su clave, se resetea (fuera de alcance), no se lee |
| 3 | El 401 del login dice si el usuario no existe o si la clave es incorrecta | Enumeración de usuarios | Mensaje único: "Usuario o contraseña incorrectos" |
| 4 | El token no expira | Un token robado sirve para siempre | Expiración configurable (`JWT_EXPIRES_IN`, el propio `.env.example` trae `1h`). Usar `8h` (una jornada) |
| 5 | Login por `GET /auth/login?username=&password=` | Las credenciales quedan en logs del servidor/proxy, historial del navegador y `Referer` | Implementar `POST /auth/login` con body. Opcional: mantener el GET por compatibilidad del contrato, documentado como riesgo |
| 6 | En crear/editar/eliminar el token va en el body (`token`) | Inconsistente, termina en logs de body, mezcla auth con datos | `Authorization: Bearer` en **todas** las peticiones |
| 7 | Eliminar con `GET /products/:id/delete` desde un enlace | GET no debe tener efectos: prefetch de Next, crawlers o un `<img src>` borran datos (CSRF) | `DELETE /products/:id` desde un botón con confirmación |
| 8 | El Front envía `DateAdded`, `AddedBy`, `UpdatedDate`, `ModifiedBy` | Auditoría falsificable por el cliente | La API las asigna: fechas con `now()` y usuarios desde el token. El Front las muestra en solo lectura |
| 9 | El Front descarga todo el listado para ver si el UPC ya existe | No escala y tiene condición de carrera | La regla vive en la BD (`UNIQUE`) y la API responde `409`. El Front muestra ese error en el campo |
| 10 | Errores inesperados devuelven el mensaje técnico completo | Filtra SQL, rutas y versiones a un atacante | Filtro global: al cliente un mensaje genérico + `requestId`; el detalle completo va al log con ese `requestId` |
| 11 | UPC guardado como campo numérico | **Pierde ceros a la izquierda** (`010433218194` pasaría a `10433218194`, ver fila 103 del CSV) | `char(12)` con `CHECK (upc_code ~ '^[0-9]{12}$')`. La diferencia de espacio es mínima y la búsqueda por igualdad con índice es igual de rápida. Alternativa defendible: `bigint` + `lpad(…, 12, '0')` al leer |
| 12 | CORS desde cualquier origen | Superficie innecesaria | Origen permitido por variable `CORS_ORIGIN` (por defecto `http://localhost:3001`) |
| 13 | Endpoint de carga sin token | Cualquiera puede relanzar la carga | La carga es un **comando** (`npm run seed`), no un endpoint |
| 14 | Token en `localStorage` | Accesible ante un XSS | Se cumple (lo exige el PDF con "debe"), anotando que una cookie `httpOnly` sería mejor |

> Para la defensa: estas desviaciones son la parte más importante de "criterio propio". Cada una tiene que
> poder explicarse en una frase: qué pedía el PDF, qué riesgo tiene y qué hice en su lugar.

## 2. Datos del CSV: 120 filas, con trampas

El requisito "cargar todas las filas tal como vienen" choca con las reglas de negocio (UPC único, subcategoría
que pertenece a la categoría, campos obligatorios). Solución:

- **Tabla de staging `csv_import_rows`**: guarda **las 120 filas crudas** (todas las columnas como texto, número de
  línea, estado `loaded | loaded_with_warnings | rejected` y motivos). No se pierde ningún registro.
- **Tablas del catálogo**: solo filas válidas (o normalizadas de forma segura).
- **Resumen** al terminar: filas leídas, cargadas, con advertencias, rechazadas por motivo, y conteo de categorías,
  subcategorías y productos.

Hallazgos, identificados por el `Id` del CSV:

| Id | Problema | Tratamiento propuesto |
|---|---|---|
| Id 2 (dos veces) | Fila idéntica duplicada | Se omite la segunda (advertencia) |
| Id 50 (dos veces) | Mismo Id, productos distintos | El Id del CSV no es llave: se guarda como `source_id`. Ambos se cargan |
| Id 9 y 101 | Mismo UPC `731135748917`, productos distintos | Se carga el primero; el 101 se **rechaza** por UPC duplicado |
| 102 y 103 | `010433218194` y `10433218194` (Excel le quitó el cero) | 103 se rechaza: rellenado a 12 dígitos coincide con 102 |
| 104 | UPC `4.24E+11` (notación científica) | Rechazada: irrecuperable |
| 105 | UPC `32871O122691` (letra O) | Rechazada: no se adivina |
| 106 | Dígito verificador UPC-A inválido | Se carga con advertencia (el PDF no exige validar el dígito) |
| 107 | UPC con espacios | Se aplica `trim` (advertencia) |
| 108 | `lac` / `lac-yog` en minúsculas | Se normaliza a mayúsculas (advertencia) |
| 109, 110 | Comas y comillas dentro de campos entre comillas | Un parser CSV real (`csv-parse`), nunca `split(',')` |
| 111 | Descripción vacía | Se carga: solo UPC, categoría y subcategoría son obligatorios (advertencia) |
| 112 | `LAC-LEC` con categoría `BEB` | Rechazada: la subcategoría no pertenece a la categoría |
| 113 | Categoría vacía | Rechazada |
| 114 | Subcategoría vacía | Rechazada |
| 115 | Fecha `2026-02-30` | Rechazada: fecha inexistente |
| 116 | Fecha `15/03/2026 10:00` (no ISO, sin zona) | Rechazada: no se asume zona horaria |
| 117 | `UpdatedDate` anterior a `DateAdded` | Se carga con advertencia |
| 118 | Coma sin comillas en la descripción (10 columnas) | Reparable: unir columnas 2 y 3 → `Cereal Maíz Azucarado 500g, Pack 2`. Se carga con advertencia |

**Idempotencia:** productos con `INSERT … ON CONFLICT (upc_code) DO NOTHING` (una recarga no pisa ediciones
hechas desde la app). Staging con `UNIQUE (file_sha256, line_number)`. Categorías y subcategorías con upsert.
Usuarios con upsert por email. Una recarga después de borrar un producto lo vuelve a crear: es el comportamiento
esperado de una "carga inicial" y queda documentado.

## 3. Modelo físico

```
categories      (code varchar PK, name varchar NULL)          -- el CSV no trae nombres
subcategories   (code varchar PK, category_code FK → categories, name NULL)
products        (id serial PK, upc_code char(12) UNIQUE + CHECK, upc_description text NULL,
                 subcategory_code FK → subcategories,
                 date_added timestamptz, updated_date timestamptz, added_by varchar, modified_by varchar)
users           (id serial PK, email UNIQUE, password_hash, role enum('admin','manager'))
csv_import_rows (id, file_sha256, line_number, raw_* text…, status, reasons text[], imported_at)
```

- El producto guarda solo la subcategoría; la categoría se obtiene por la relación. Así es **imposible** que un
  producto quede con una categoría que no corresponde a su subcategoría (criterio 2 de HU-01).
- La API recibe `categoryCode` y `subCategoryCode` y valida que coincidan (400 si no).
- Fechas en `timestamptz`, serializadas como `YYYY-MM-DDTHH:mm:ssZ` (sin milisegundos, como pide el PDF).

## 4. Stack y estructura

- `api/`: NestJS 11, TypeORM con **migraciones** (`synchronize: false`), `class-validator`, `@nestjs/jwt`,
  `bcryptjs`, `csv-parse`, Jest.
  Módulos: `auth`, `users`, `catalog` (categorías y subcategorías de solo lectura), `products`, `import`
  (comando de carga), `health`, `common` (filtro de errores, decoradores `@Roles`, `@CurrentUser`).
- `web/`: Next.js 16 (App Router), cliente `lib/api.ts` que agrega el token, contexto de sesión con
  `localStorage`, páginas `/login`, `/products`, `/products/new`, `/products/[id]`, `/products/[id]/edit`.
- `docker-compose.yml` entregado, extendido solo si se hace HU-E2.

## 5. Endpoints

| Método | Ruta | Rol |
|---|---|---|
| POST | `/auth/login` (y GET por contrato, si se decide mantenerlo) | público |
| GET | `/products`, `/products/:id` | admin, manager |
| POST | `/products` | admin |
| PATCH | `/products/:id` | admin |
| DELETE | `/products/:id` | admin |
| GET | `/categories`, `/categories/:categoryCode/subcategories` | admin, manager |
| GET | `/health` (extra) | público |

Códigos: 400 validación, 401 sin token/token inválido/credenciales, 403 rol, 404 inexistente, 409 UPC duplicado,
500 genérico con `requestId`.

## 6. Orden de trabajo y commits

Un commit por paso, Conventional Commits en español:

1. `feat(api): configurar TypeORM y variables de entorno`
2. `feat(db): migración inicial de categorías, subcategorías, productos y usuarios`
3. `feat(import): comando de carga inicial del CSV con staging y resumen`
4. `feat(auth): login con JWT HS256 y hash de contraseñas`
5. `feat(auth): guards de autenticación y de rol`
6. `feat(catalog): endpoints de solo lectura de categorías y subcategorías`
7. `feat(products): CRUD de productos con validaciones y 404/409`
8. `feat(api): filtro global de errores con requestId`
9. `feat(web): cliente de API y sesión en localStorage`
10. `feat(web): pantalla de login y logout`
11. `feat(web): listado y detalle de productos`
12. `feat(web): formulario de crear/editar con selects dependientes`
13. `feat(web): eliminar con confirmación y ocultar acciones al manager`
14. `test(api): pruebas de reglas de productos, login y roles` (HU-E1)
15. `feat(api): endpoint /health y healthcheck en docker-compose` (HU-E2)
16. `docs: README con instalación, carga, credenciales y decisiones`
17. `docs(ia): documentar prompts, planes y criterio aplicado`

Hitos sugeridos (hora El Salvador): API completa ~4:00 p. m., Front ~7:00 p. m., extras y docs ~9:00 p. m.,
push final con margen antes de las 10:00 p. m.
