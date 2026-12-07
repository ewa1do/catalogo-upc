# SPEC 03 — API de productos y catálogo, con filtro global de errores

> **Estado:** Implementado
> **Depende de:** SPEC 00, SPEC 01, SPEC 02
> **Fecha:** 2026-12-07
> **Objetivo:** Exponer en la API el CRUD de productos y la consulta de categorías y subcategorías, protegidos por rol, con un filtro global que responde todo error con un `requestId` (HU-02 en la API y HU-04 #4).

## Por qué existe esta spec

La SPEC 00 ya fijó lo grande. Fijó los roles por endpoint, `DELETE` en lugar de `GET …/delete` (decisión 7) y que la
API asigne la auditoría (8). También fijó el `409` por UPC duplicado desde la BD (9), el mensaje genérico con
`requestId` (10) y el `400` si la subcategoría no pertenece a la categoría. La SPEC 02 dejó los guards globales y
`@Roles()` listos. Esta spec decide **el contrato exacto**: método de edición, forma del JSON, normalización de la
entrada, mensajes de error y formato común de errores. También responde con una explicación a las partes literales
del PDF que no se implementan, como el `token` en el body y el `GET /products/:id/delete`.

## Alcance

**Dentro:**

- `GET /products`: todos los productos, sin paginar, ordenados por `id`.
- `GET /products/:id`, `POST /products`, `PUT /products/:id` y `DELETE /products/:id`.
- `GET /products/:id/delete`: responde `405` con el header `Allow: DELETE` y un mensaje que remite al README. No
  borra nada.
- `GET /categories` y `GET /categories/:categoryCode/subcategories`, de solo lectura.
- Roles: los `GET` para `admin` y `manager`. `POST`, `PUT` y `DELETE` solo para `admin`, con `@Roles()`.
- Validación del body con `class-validator`, normalización (`trim` y códigos en mayúsculas) y validación de la
  clasificación (categoría existente, subcategoría existente y que pertenezca a la categoría).
- Mensajes explicativos en el `400` cuando llegan `token`, `dateAdded`, `addedBy`, `updatedDate` o `modifiedBy`
  en el body.
- `ParseIdPipe`: un `id` que no es un entero positivo de 32 bits responde `400`.
- Middleware de `requestId` y filtro global de excepciones (`AllExceptionsFilter`), registrados en `configureApp`.
- Pruebas: unitarias de `ProductsService` y e2e de productos y categorías **sin base de datos**.
- `README.md`: sección "API de productos y categorías" y las desviaciones en "Supuestos y decisiones".
- Actualizar la SPEC 00: `PATCH` pasa a `PUT`, y se agrega `GET /products/:id/delete` (405) a la tabla de
  endpoints.

**Fuera (para specs futuras):**

- Todo el Front: listado, detalle, formularios, confirmación de borrado y selects dependientes (SPEC 04 y 05).
- Paginación, búsqueda y ordenamiento configurable del listado.
- Validación del dígito verificador UPC-A como regla de rechazo.
- CRUD de categorías y subcategorías (fuera del alcance del PDF).
- Borrado lógico, historial de cambios y bloqueo optimista (`version`) en la edición.
- `/health` (SPEC 06).
- Pruebas e2e contra la BD real.
- Límite de tasa fuera del login.

## Modelo de datos

No hay tablas ni migraciones nuevas: se usan `products`, `categories` y `subcategories` de la SPEC 01.

### Producto en las respuestas

Un objeto plano con los nombres del PDF. `categoryCode` sale de la relación con la subcategoría. Las fechas van en
UTC y sin milisegundos (`YYYY-MM-DDTHH:mm:ssZ`).

```json
{
  "id": 1,
  "upcCode": "795106933306",
  "upcDescription": "Bebida Energizante Sin Azúcar 473ml Pack 6",
  "categoryCode": "BEB",
  "subCategoryCode": "BEB-ENE",
  "dateAdded": "2025-11-26T17:03:38Z",
  "updatedDate": "2025-11-30T17:03:38Z",
  "addedBy": "dhernandez",
  "modifiedBy": "kmartinez"
}
```

La conversión vive en una sola función, `toProductResponse(product)`, en `products/product-response.ts`. La entidad
`Product` nunca se devuelve tal cual.

### Body de `POST /products` y `PUT /products/:id`

Un único DTO, `ProductInputDto`, para crear y para editar:

```json
{
  "upcCode": "795106933306",
  "upcDescription": "Bebida Energizante Sin Azúcar 473ml Pack 6",
  "categoryCode": "BEB",
  "subCategoryCode": "BEB-ENE"
}
```

| Campo | Regla | Normalización |
|---|---|---|
| `upcCode` | Obligatorio. Exactamente 12 dígitos (`^[0-9]{12}$`) | `trim` |
| `upcDescription` | Opcional. Hasta 500 caracteres | `trim`. Vacío o solo espacios queda en `null` |
| `categoryCode` | Obligatorio. Hasta 10 caracteres | `trim` y mayúsculas |
| `subCategoryCode` | Obligatorio. Hasta 20 caracteres | `trim` y mayúsculas |

La normalización corre antes de validar (`@Transform`), y solo si el valor es un `string`.

### Auditoría

| Operación | `dateAdded` | `addedBy` | `updatedDate` | `modifiedBy` |
|---|---|---|---|---|
| `POST` | `now()` | email del token | igual a `dateAdded` | igual a `addedBy` |
| `PUT` | no cambia | no cambia | `now()` | email del token |

### Categorías y subcategorías

```
GET /categories                          → [{ "code": "BEB", "name": null }, ...]                      orden por code
GET /categories/BEB/subcategories        → [{ "code": "BEB-AGU", "categoryCode": "BEB", "name": null }, ...]
```

`name` es `null` porque el CSV no trae nombres (SPEC 01). El `categoryCode` de la URL se normaliza con `trim` y
mayúsculas.

### Endpoints

| Método | Ruta | Rol | Respuestas |
|---|---|---|---|
| GET | `/products` | admin, manager | 200 |
| GET | `/products/:id` | admin, manager | 200, 400, 404 |
| POST | `/products` | admin | 201, 400, 409 |
| PUT | `/products/:id` | admin | 200, 400, 404, 409 |
| DELETE | `/products/:id` | admin | 204 sin cuerpo, 400, 404 |
| GET | `/products/:id/delete` | público | 405 con `Allow: DELETE` |
| GET | `/categories` | admin, manager | 200 |
| GET | `/categories/:categoryCode/subcategories` | admin, manager | 200, 404 |

Todas las rutas, salvo el `405`, responden `401` sin token o con un token inválido y `403` si el rol no alcanza
(SPEC 02).

### Formato común de errores

Toda respuesta de error, de cualquier endpoint (incluidos el login, el `405` y el `429` de la SPEC 02), tiene este
cuerpo:

```json
{
  "statusCode": 409,
  "error": "Conflict",
  "message": "Ya existe un producto con el UPC 795106933306",
  "requestId": "3f2b8c1e-6a0d-4e3b-9f5a-2c7d1e8b4a90"
}
```

- `message` es un `string`, o un `string[]` en los errores de validación del body (como en la SPEC 02).
- `requestId` lo genera la API con `crypto.randomUUID()` al entrar cada petición. Un `X-Request-Id` enviado por el
  cliente se ignora.
- **Toda** respuesta, también las exitosas, lleva el header `X-Request-Id` con ese valor.
- En los `5xx`, `message` es siempre `Ocurrió un error inesperado. Si persiste, reporta este requestId a soporte.`
  El cuerpo no lleva el mensaje original, el stack, SQL ni rutas (decisión 10 de la SPEC 00).
- Los `5xx` se registran con `Logger.error` de Nest: `requestId`, método, ruta, mensaje y stack. Los `4xx` no se
  registran.

### Mensajes de error

| Caso | Código | `message` |
|---|---|---|
| Falta `upcCode` | 400 | `upcCode es obligatorio` |
| `upcCode` con otro formato | 400 | `upcCode debe tener exactamente 12 dígitos` |
| Falta `categoryCode` | 400 | `categoryCode es obligatorio` |
| Falta `subCategoryCode` | 400 | `subCategoryCode es obligatorio` |
| `upcDescription` de más de 500 caracteres | 400 | `upcDescription admite hasta 500 caracteres` |
| `token` en el body | 400 | `El campo token no está permitido: el token va en el header Authorization: Bearer` |
| `dateAdded`, `addedBy`, `updatedDate` o `modifiedBy` en el body | 400 | `El campo addedBy no está permitido: la API asigna las fechas y el usuario a partir del token` (con el nombre del campo que llegó) |
| Otro campo que el DTO no declara | 400 | `El campo X no está permitido` (SPEC 02) |
| La categoría del body no existe | 400 | `La categoría XYZ no existe` |
| La subcategoría del body no existe | 400 | `La subcategoría XYZ no existe` |
| La subcategoría es de otra categoría | 400 | `La subcategoría LAC-LEC no pertenece a la categoría BEB` |
| `id` que no es un entero entre 1 y 2147483647 | 400 | `El id debe ser un número entero positivo` |
| Producto inexistente (`GET`, `PUT` o `DELETE`) | 404 | `No existe un producto con el id 999` |
| Categoría inexistente en `/categories/:categoryCode/subcategories` | 404 | `No existe la categoría XYZ` |
| UPC ya registrado en otro producto | 409 | `Ya existe un producto con el UPC 795106933306` |
| `GET /products/:id/delete` | 405 | `Para eliminar un producto se usa DELETE /products/:id. Un GET no debe borrar datos. Ver README, "Supuestos y decisiones".` |
| Cualquier error no previsto | 500 | El mensaje genérico de arriba |

El orden de la validación de la clasificación es: categoría, subcategoría y pertenencia. El `409` sale del error
`23505` de PostgreSQL sobre `UQ_products_upc_code`: no hay consulta previa, así que no hay condición de carrera.

### Archivos

| Archivo en `api/` | Contenido |
|---|---|
| `src/common/request-id.middleware.ts` | Genera el `requestId`, lo guarda en el request y pone el header `X-Request-Id` |
| `src/common/filters/all-exceptions.filter.ts` | `AllExceptionsFilter`: formato común, mensaje genérico en los `5xx` y log |
| `src/common/pipes/parse-id.pipe.ts` | `ParseIdPipe` |
| `src/app.setup.ts` | Registra el middleware y el filtro. Agrega los mensajes de `token` y de auditoría |
| `src/catalog/catalog.module.ts`, `catalog.service.ts`, `catalog.controller.ts` | Los dos `GET` de categorías |
| `src/products/products.module.ts`, `products.service.ts`, `products.controller.ts` | El CRUD y el `405` |
| `src/products/dto/product-input.dto.ts` | `ProductInputDto` |
| `src/products/product-response.ts` | `ProductResponse` y `toProductResponse` |
| `src/products/products.service.spec.ts` | Pruebas unitarias del servicio |
| `src/app.module.ts` | Importa `CatalogModule` y `ProductsModule` |
| `test/products.e2e-spec.ts` | Pruebas e2e de productos, categorías y el filtro, sin BD |

## Plan de implementación

Todos los comandos se ejecutan en `api/`, salvo que se indique otra cosa. Un commit por paso.

1. **Actualizar la SPEC 00.** En la tabla de endpoints, `PATCH /products/:id` pasa a `PUT /products/:id`, y se
   agrega `GET /products/:id/delete` (público, responde `405`). En "Códigos de respuesta", el `405` cubre también
   ese caso. Así esta spec no contradice a la 00.
2. **`requestId` y filtro global.** Crear el middleware y `AllExceptionsFilter`, y registrarlos en `configureApp`
   con `app.use` y `app.useGlobalFilters`. Si una excepción llega sin `requestId` (un error antes del middleware), el
   filtro genera uno. Prueba: `curl -i localhost:3000/auth/me` responde 401 con `requestId` en el cuerpo y el mismo
   valor en `X-Request-Id`. `npm run test:e2e` de la SPEC 02 sigue en verde.
3. **Mensajes de `token` y de auditoría.** En `toMessages` de `app.setup.ts`, un mapa de campo a explicación para
   `token`, `dateAdded`, `addedBy`, `updatedDate` y `modifiedBy`. Prueba: un `POST /auth/login` con `"token":"x"`
   en el body responde 400 con el mensaje de `token`.
4. **`ParseIdPipe`.** Convierte el parámetro a número y responde 400 si no es un entero entre 1 y 2147483647.
   Prueba: `npm run build` compila.
5. **Catálogo.** `CatalogService` con `findCategories()` y `findSubcategories(categoryCode)` (404 si la categoría no
   existe), `CatalogController` con los dos `GET` sin `@Roles`, y `CatalogModule` importado en `AppModule`. Prueba:
   con un token de manager, `GET /categories` responde 200 y `GET /categories/beb/subcategories` devuelve las de
   `BEB`. `GET /categories/XYZ/subcategories` responde 404.
6. **DTO y respuesta.** `ProductInputDto` con las reglas y la normalización de la tabla, y `toProductResponse` con
   las fechas sin milisegundos. Prueba: `npm run build` compila.
7. **Consulta de productos.** `ProductsService.findAll()` (orden por `id`, con la relación `subcategory`) y
   `findOne(id)` (404). `ProductsController` con los dos `GET` y `ParseIdPipe`. `ProductsModule` importado en
   `AppModule`. Prueba: con un token de manager, `GET /products` responde 200 y `GET /products/999999` responde 404.
8. **Crear.** `ProductsService.create(dto, user)`: valida la clasificación, asigna la auditoría, guarda y convierte
   el `23505` en `409`. `POST /products` con `@Roles(UserRole.Admin)`. Prueba: el `curl` de creación del README
   responde 201. Repetirlo responde 409, y con un token de manager responde 403.
9. **Editar.** `ProductsService.update(id, dto, user)`: 404 si no existe, misma validación que crear, conserva
   `dateAdded` y `addedBy` y actualiza `updatedDate` y `modifiedBy`. `PUT /products/:id` solo para admin. Prueba:
   editar la descripción responde 200 con `modifiedBy: "admin@prueba.local"`. Cambiar el UPC por el de otro
   producto responde 409.
10. **Eliminar y `405`.** `ProductsService.remove(id)` con `delete` y 404 si no afectó filas. `DELETE /products/:id`
    con `@HttpCode(204)`, solo para admin. `GET /products/:id/delete` con `@Public()` y `@Header('Allow', 'DELETE')`,
    que lanza un `HttpException` 405 sin leer el `id`. Prueba: `DELETE` responde 204 y un segundo `DELETE` responde
    404. `GET /products/1/delete` responde 405 y el producto 1 sigue existiendo.
11. **Pruebas unitarias.** `products.service.spec.ts` con repositorios simulados. Cubre: crear asigna la auditoría
    desde el usuario y `updatedDate` igual a `dateAdded`; categoría inexistente, subcategoría inexistente y
    subcategoría ajena (400); `23505` convertido en 409; `findOne`, `update` y `remove` con un id inexistente (404);
    `update` conserva `addedBy` y `dateAdded`; las fechas salen sin milisegundos. Prueba: `npm test` en verde.
12. **Pruebas e2e.** `test/products.e2e-spec.ts` levanta `AuthModule` como en la SPEC 02, `ProductsController` y
    `CatalogController`, con `ProductsService` y `CatalogService` sustituidos por dobles en memoria, y aplica
    `configureApp`. Uno de los dobles lanza `new Error('relation "products" does not exist')` para un id fijo. Cubre:
    401 sin token; 403 de manager en `POST`, `PUT` y `DELETE`; 200 de manager en los `GET`; 400 por body sin
    `upcCode`, por `token` en el body y por `id` no numérico; 405 de `GET …/delete`; 500 con el mensaje genérico,
    sin el texto original y con `requestId`; y `X-Request-Id` en una respuesta 200. Prueba: `npm run test:e2e` en
    verde con la BD apagada.
13. **README.** Agregar la sección "API de productos y categorías": tabla de endpoints con roles, el body de
    creación, un `curl` de crear y otro de listar, y el formato común de errores con el `requestId`. En "Supuestos y
    decisiones", una entrada por desviación con el qué, el riesgo y la alternativa: `DELETE` en lugar de
    `GET …/delete` (405), auditoría asignada por la API (400 si llega en el body), `token` en `Authorization` y no en
    el body (400 explicativo), errores `5xx` genéricos con `requestId` en lugar del mensaje técnico, `PUT` con el body
    completo, listado sin paginar, dígito verificador no validado y `updatedDate` igual a `dateAdded` al crear.

## Criterios de aceptación

- [x] Con un token de manager, `GET /products` responde 200 con tantos productos como el resumen de `npm run seed`,
      ordenados por `id`.
- [x] Cada producto del listado tiene exactamente las claves `id`, `upcCode`, `upcDescription`, `categoryCode`,
      `subCategoryCode`, `dateAdded`, `updatedDate`, `addedBy` y `modifiedBy`.
- [x] Las fechas cumplen `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$` (sin milisegundos).
- [x] El producto con UPC `010433218194` (fila 102 del CSV) conserva el cero a la izquierda en la respuesta.
- [x] `GET /products/999999` responde 404 con `No existe un producto con el id 999999`.
- [x] `GET /products/abc` y `GET /products/0` responden 400 con `El id debe ser un número entero positivo`.
- [x] Un `POST /products` de admin con un UPC nuevo, `"categoryCode":" beb "` y `"subCategoryCode":"beb-ene"`
      responde 201 con `categoryCode: "BEB"`, `subCategoryCode: "BEB-ENE"`, `addedBy` y `modifiedBy` iguales a
      `admin@prueba.local`, y `updatedDate` igual a `dateAdded`.
- [x] Repetir ese `POST` responde 409 con `Ya existe un producto con el UPC …`.
- [x] Un `POST` sin `upcCode`, sin `categoryCode` o sin `subCategoryCode` responde 400 con el mensaje que nombra el
      campo.
- [x] Un `POST` con `"upcCode":"12345"` responde 400 con `upcCode debe tener exactamente 12 dígitos`.
- [x] Un `POST` con `categoryCode: "BEB"` y `subCategoryCode: "LAC-LEC"` responde 400 con
      `La subcategoría LAC-LEC no pertenece a la categoría BEB`.
- [x] Un `POST` con `"token":"…"` en el body responde 400 con el mensaje que remite a `Authorization: Bearer`. Uno con
      `"addedBy":"x"` responde 400 con el mensaje de auditoría.
- [x] Un `PUT /products/:id` de admin responde 200, cambia `updatedDate` y `modifiedBy`, y conserva `dateAdded` y
      `addedBy`.
- [x] Un `PUT` que pone el UPC de otro producto responde 409. Un `PUT` que deja el mismo UPC responde 200.
- [x] `PUT /products/999999` con un body válido responde 404.
- [x] `DELETE /products/:id` de admin responde 204 sin cuerpo, y un `GET` posterior de ese id responde 404.
- [x] Con un token de manager, `POST`, `PUT` y `DELETE` responden 403 con
      `No tienes permiso para realizar esta acción`, y el producto no cambia.
- [x] Sin token, `GET /products` y `GET /categories` responden 401.
- [x] `GET /products/1/delete` responde 405, con el header `Allow: DELETE`, el mensaje que remite al README, y sin
      borrar el producto 1.
- [x] `GET /categories` responde 200 con `[{ code, name }]` ordenado por `code`, e incluye `BEB`, `LAC`, `LIM`,
      `PAN` y `SNK`.
- [x] `GET /categories/BEB/subcategories` responde solo subcategorías con `categoryCode: "BEB"`. 
      `GET /categories/XYZ/subcategories` responde 404 con `No existe la categoría XYZ`.
- [x] Toda respuesta de error (401, 403, 404, 405, 409, 429 y 500) tiene `statusCode`, `error`, `message` y
      `requestId`, y el `requestId` coincide con el header `X-Request-Id`.
- [x] Una respuesta 200 también lleva el header `X-Request-Id`.
- [x] Una petición con `X-Request-Id: abc` recibe un `requestId` distinto de `abc`.
- [x] En el e2e, un error no previsto responde 500 con el mensaje genérico, y el cuerpo no contiene
      `relation "products" does not exist`.
- [x] Un error 500 deja en el log de la API una línea con el mismo `requestId` y el stack.
- [x] `npm test` pasa, y `npm run test:e2e` (de la SPEC 02 y de esta) pasa con la BD apagada.
- [x] `npm run build` y `npm run lint` pasan sin errores.
- [x] El `README.md` tiene la sección "API de productos y categorías" y una entrada en "Supuestos y decisiones" por
      cada desviación del paso 13.
- [x] La SPEC 00 lista `PUT /products/:id` y `GET /products/:id/delete` (405).

## Decisiones tomadas y descartadas

- **Sí:** `PUT` con el body completo, con el mismo DTO que `POST`. El PDF exige los tres códigos "al crear y al
  editar", y el formulario del Front manda todo. El nombre del método dice lo que hace.
- **No:** `PATCH` con el body completo. Un `PATCH` que exige todos los campos es un `PUT` con otro nombre.
- **No:** `PATCH` parcial. Si llega solo la subcategoría, hay que validarla contra la categoría guardada: más casos
  y más pruebas sin beneficio para el Front.
- **Sí:** `GET /products` devuelve todos los productos, sin paginar, ordenados por `id`. El PDF pide "todos" y son
  unos 110. La paginación queda en el README como mejora.
- **No:** paginación con `?page&limit` ni búsqueda con `?q=`. No las pide el PDF y obligan al Front a manejarlas.
- **Sí:** producto plano con los nombres del PDF (`categoryCode`, `subCategoryCode`). El Front no tiene que recorrer
  relaciones, y un solo mapper evita devolver la entidad tal cual.
- **Sí:** el `requestId` va en **todas** las respuestas de error y en el header `X-Request-Id` de todas las
  respuestas. El Front recibe un formato único de error, y cualquier respuesta se puede cruzar con el log.
- **No:** `requestId` solo en los `500`. Dejaría dos formatos de error distintos.
- **Sí:** el `requestId` lo genera la API y se ignora el `X-Request-Id` del cliente. Un cliente no puede inyectar
  valores en los logs ni hacerse pasar por otra petición.
- **Sí:** en los `5xx`, un mensaje genérico al cliente y el detalle completo al log con el mismo `requestId`. Es la
  decisión 10 de la SPEC 00: soporte encuentra el error por el `requestId` sin que la respuesta filtre SQL, rutas
  o versiones.
- **Sí:** los `4xx` no se registran en el log. Son errores del cliente y llenarían el log en la defensa.
- **Sí:** `token`, `dateAdded`, `addedBy`, `updatedDate` y `modifiedBy` en el body responden 400 con un mensaje que
  explica la desviación. Una prueba literal del PDF ve que es deliberado, como el `405` del login.
- **No:** aceptarlos y descartarlos en silencio. Contradice `forbidNonWhitelisted` de la SPEC 02, y el cliente
  creería que la API guardó lo que mandó.
- **Sí:** `GET /products/:id/delete` responde `405` con `Allow: DELETE` y es `@Public()`. No lee el `id` ni toca la
  BD, así que no hay nada que proteger, y una prueba sin token también ve la explicación.
- **No:** dejar que responda 404. El evaluador podría creer que falta el endpoint.
- **Sí:** solo 12 dígitos en el UPC, sin dígito verificador. Es lo que hace la carga (la fila 106 entra con
  advertencia), y así el producto 106 se puede editar sin cambiarle el UPC.
- **Sí:** al crear, `updatedDate` y `modifiedBy` son iguales a `dateAdded` y `addedBy`. La columna "fecha de
  modificación" del listado nunca queda vacía, igual que en los datos del CSV.
- **No:** `null` hasta la primera edición. Era la recomendación de la IA. Se descartó para que todos los productos
  tengan la misma forma que los del CSV.
- **Sí:** `trim` en todos los campos y códigos en mayúsculas, igual que la carga (fila 108). `"beb"` no debe dar
  "la categoría no existe".
- **Sí:** el `409` sale del `UNIQUE` de la BD (error `23505`) y no de una consulta previa. Es la decisión 9 de la
  SPEC 00, y no tiene condición de carrera.
- **No:** consultar si el UPC existe antes de guardar. Son dos viajes a la BD, y entre la consulta y el `INSERT`
  otro proceso puede registrar el mismo UPC.
- **Sí:** un `id` mal formado responde 400, y un `id` válido que no existe responde 404. `"abc"` no es un producto
  que no existe, es una petición mal formada.
- **Sí:** el límite superior del `id` (2147483647) en `ParseIdPipe`. Un número más grande haría fallar la consulta
  de PostgreSQL (`integer` fuera de rango) y terminaría en un 500.
- **Sí:** `DELETE` responde 204 sin cuerpo. No hay nada útil que devolver, y el Front recarga el listado.
- **Sí:** `GET /categories/XYZ/subcategories` responde 404 si la categoría no existe. Distingue "no existe" de "no
  tiene subcategorías".
- **Sí:** los `GET` de productos y categorías no llevan `@Roles()`. Con solo dos roles, "cualquier usuario
  autenticado" es "admin y manager", y el `RolesGuard` de la SPEC 02 ya lo resuelve.
- **Sí:** pruebas unitarias del servicio y e2e sin BD con dobles de los servicios. Siguen el patrón de la SPEC 02 y
  adelantan HU-E1 (campos obligatorios, UPC único y permisos por rol).
- **No:** e2e contra la BD real. Obliga a levantar Docker y correr el seed antes de las pruebas.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El evaluador prueba el contrato literal (`token` en el body, `GET …/delete`, mensaje técnico en el 500) | Cada caso responde con un mensaje que explica la desviación, y el README la documenta con su riesgo |
| Un error del parser de JSON llega al filtro antes de que corra el middleware y sale sin `requestId` | El filtro genera un `requestId` si el request no lo trae, y pone el header igual |
| El filtro global cambia el cuerpo de los errores de la SPEC 02 y rompe su e2e | El formato conserva `statusCode`, `error` y `message`, y solo agrega `requestId`. El paso 2 corre el e2e de la SPEC 02 |
| `@Transform` recibe un número o `null` en lugar de un `string` y lanza un error | La normalización solo actúa sobre `string`. Cualquier otro tipo pasa tal cual y lo rechaza `@IsString` con un 400 |
| El `QueryFailedError` del `23505` cambia de forma entre versiones de TypeORM o `pg` | Se lee `driverError.code` y el nombre de la restricción en una sola función del servicio, con su prueba unitaria |
| El e2e con dobles no detecta un error en el SQL real | Las pruebas manuales con `curl` de cada paso corren contra la BD. Las e2e contra la BD quedan para la SPEC 06 si hay tiempo |

## Lo que **no** está en esta spec

- Todo el Front: listado, detalle, formularios, borrado y selects dependientes (SPEC 04 y 05).
- Paginación, búsqueda y ordenamiento configurable.
- Validación del dígito verificador UPC-A.
- CRUD de categorías y subcategorías.
- Borrado lógico, historial y bloqueo optimista.
- `/health` (SPEC 06).
- Pruebas e2e contra la BD real.

Cada una de esas cosas tiene su propia spec en la hoja de ruta de la SPEC 00, o queda fuera del alcance del PDF.
