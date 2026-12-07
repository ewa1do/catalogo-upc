# SPEC 06 — Orden, búsqueda y paginación del listado en la API, y generador de UPC al crear

> **Estado:** Implementado
> **Depende de:** SPEC 00, SPEC 03, SPEC 04
> **Fecha:** 2026-12-07
> **Objetivo:** Que `GET /products` ordene, busque y pagine con parámetros opcionales sin cambiar su respuesta, que
> `/products` los use con selects de orden y tamaño de página, y que el alta de productos tenga un botón "Generar UPC".

## Por qué existe esta spec

Lo obligatorio (HU-01 a HU-04) y los extras del PDF están implementados en las SPEC 01 a 05. Esta spec mejora
la experiencia de uso. La SPEC 03 dejó `GET /products` sin paginar y ordenado por `id`, y la SPEC 04 filtra en
memoria. Con unos 110 productos alcanza, pero no se puede ordenar, y lo recién editado queda perdido en la
mitad del listado.

La restricción que manda: **el contrato del PDF no cambia**. `GET /products` sin parámetros responde exactamente
lo mismo que hoy, un arreglo con todos los productos ordenados por `id`. El total para paginar viaja en el header
`X-Total-Count`, no en el body. El candidato descartó un sobre `{ items, total }` justamente porque rompía ese
contrato.

Al paginar en la API, la búsqueda **tiene** que pasar a la API. Si se quedara en el Front, buscaría solo dentro
de la página visible.

## Alcance

**Dentro:**

- Parámetros opcionales en `GET /products`: `sort`, `q`, `page` y `limit`, validados con un DTO de query.
- Header `X-Total-Count` en **toda** respuesta `200` de `GET /products`, expuesto por CORS.
- Búsqueda por UPC o descripción en SQL, sin distinguir mayúsculas ni vocales con tilde.
- `/products`: un select "Ordenar por", un select "Mostrar" (10, 20, 50, 100 y Todos), los controles
  "Anterior", "Página X de Y" y "Siguiente", y la búsqueda contra la API. Todo el estado vive en la URL.
- Botón "Generar UPC" en `/products/new`: UPC-A con prefijo `4` y dígito verificador válido, calculado en el Front.
- Pruebas: unitarias del DTO de query y de la consulta del servicio, e2e de la query y del header, y unitaria
  del generador con el runner nativo de Node.
- `README.md`: los parámetros del listado, el header, el generador y las decisiones nuevas.
- La fila de la SPEC 06 en la hoja de ruta de la SPEC 00 y los parámetros en su tabla de endpoints.

**Fuera:**

- Cambiar la forma del body de `GET /products`: sigue siendo un arreglo.
- Generar UPC en `/products/[id]/edit`.
- Validar el dígito verificador en la API. El producto 106 del CSV lo tiene inválido y debe poder editarse.
- Un endpoint de la API que genere UPC.
- Filtros por categoría o subcategoría, y orden por UPC, categoría o fecha de alta.
- Orden con clic en los encabezados de la tabla.
- Paginación numerada ("1 2 3 … 6") o scroll infinito.
- Búsqueda sin tildes con la extensión `unaccent`, o búsqueda difusa.
- Recordar el orden o el tamaño de página entre sesiones (`localStorage`).
- Pruebas del Front con Playwright.

## Modelo de datos

No hay tablas ni migraciones nuevas. Lo nuevo es el contrato de la query de `GET /products`, el estado del
listado en la URL del Front y el algoritmo del generador.

### Query de `GET /products`

`api/src/products/dto/list-products-query.dto.ts`:

```ts
export const PRODUCT_SORTS = [
  'updated_desc',     // última modificación primero
  'updated_asc',      // modificación más antigua primero
  'description_asc',  // descripción A → Z
  'description_desc', // descripción Z → A
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const PAGE_SIZES = [10, 20, 50, 100] as const;

export class ListProductsQueryDto {
  sort?: ProductSort;   // @IsIn(PRODUCT_SORTS)
  q?: string;           // @Transform(trim), @MaxLength(100). Vacío o solo espacios: sin filtro
  page?: number;        // @Type(() => Number), @IsInt(), @Min(1). Sin limit se ignora
  limit?: number;       // @Type(() => Number), @IsIn(PAGE_SIZES). Ausente: todos
}
```

Mensajes de error en español, como los de `ProductInputDto`:

- `sort`: "sort debe ser uno de: updated_desc, updated_asc, description_asc, description_desc".
- `limit`: "limit debe ser 10, 20, 50 o 100. Para ver todos, omítelo".
- `page`: "page debe ser un entero mayor o igual a 1".
- `q`: "q admite hasta 100 caracteres".

Un parámetro que el DTO no declara (`?foo=1`) responde `400`, por el `forbidNonWhitelisted` global de la SPEC 03.
Es la misma regla que ya aplica al body.

Contrato:

```
GET /products                                         → todos, ORDER BY id ASC           (como hoy)
GET /products?limit=20                                → página 1, 20 productos, orden por id
GET /products?sort=updated_desc&limit=20&page=2       → productos 21 a 40
GET /products?q=maiz&sort=description_asc             → todos los que coinciden, A → Z
GET /products?page=3                                  → todos (page sin limit se ignora)
GET /products?limit=20&page=99                        → [] con X-Total-Count real (fuera de rango no es error)
GET /products?limit=37  |  ?sort=price  |  ?page=0    → 400 con el formato común de errores

200 OK
X-Total-Count: 112          ← total de productos que cumplen q, sin importar page ni limit
[ { id, upcCode, upcDescription, categoryCode, subCategoryCode, dateAdded, updatedDate, addedBy, modifiedBy } ]
```

Orden en SQL. Cada orden termina en `id` para que las páginas sean estables cuando dos filas empatan:

| `sort` | `ORDER BY` |
|---|---|
| ausente | `p.id ASC` |
| `updated_desc` | `COALESCE(p.updated_date, p.date_added) DESC, p.id DESC` |
| `updated_asc` | `COALESCE(p.updated_date, p.date_added) ASC, p.id ASC` |
| `description_asc` | `p.upc_description ASC NULLS LAST, p.id ASC` |
| `description_desc` | `p.upc_description DESC NULLS LAST, p.id DESC` |

`COALESCE` porque la API trata `updatedDate` como opcional (SPEC 03): un producto sin modificación se ordena por
su fecha de alta. Los productos sin descripción van al final en los dos sentidos.

Búsqueda en SQL, con un solo parámetro enlazado:

```sql
WHERE p.upc_code LIKE :pattern
   OR lower(translate(p.upc_description, 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu')) LIKE :pattern
```

`:pattern` se arma en `api/src/products/search-pattern.ts`, una función pura `toSearchPattern(q)`:

1. Quita las mismas tildes que el `translate` (`á é í ó ú ü` y sus mayúsculas) y pasa a minúsculas.
2. Escapa `\`, `%` y `_` con `\`, para que `%` busque un `%` literal y no "cualquier cosa".
3. Envuelve en `%…%`.

La `ñ` **no** se quita en ningún lado: "pina" no encuentra "Piña". Es otra letra en español, y quitarla solo de
un lado rompería la búsqueda. El Front de la SPEC 04 sí la quitaba, así que es un cambio de conducta deliberado.

Implementación: `ProductsService.findAll(query)` usa `createQueryBuilder('p')` con
`leftJoinAndSelect('p.subcategory', 's')`, `skip`/`take` solo si hay `limit`, y `getManyAndCount()`. Devuelve
`{ items: ProductResponse[]; total: number }`. El controlador escribe `X-Total-Count` con
`@Res({ passthrough: true })` y devuelve solo `items`. CORS: `exposedHeaders: ['X-Total-Count']` en
`app.setup.ts`, porque sin eso el navegador no deja leer el header desde otro origen.

### Estado del listado en la URL del Front

`/products?page=2&limit=20&sort=description_asc&q=leche`, interpretado por `web/src/lib/list-params.ts`:

```ts
export type PageSize = 10 | 20 | 50 | 100 | 'all';
export type ProductSort = 'updated_desc' | 'updated_asc' | 'description_asc' | 'description_desc';

export interface ProductListParams {
  page: number;      // default 1
  limit: PageSize;   // default 20. 'all' en la URL es "limit=all"
  sort: ProductSort; // default 'updated_desc'
  q: string;         // default ''
}

// parseListParams(searchParams): un valor inválido en la URL (limit=37, page=abc) usa el default, sin error.
// toApiQuery(params): arma la query de la API. 'all' → no se envía limit ni page. q vacío → no se envía.
// toUrlQuery(params): arma la query de /products sin los valores que son default.
```

Etiquetas del select "Ordenar por", en este orden: "Última modificación primero", "Modificación más antigua
primero", "Descripción A → Z" y "Descripción Z → A". Las del select "Mostrar": "10", "20", "50", "100" y "Todos".

El Front siempre envía `sort`. El orden por `id` queda solo para quien llama a la API sin parámetros, como pide
el PDF.

Clave de TanStack Query: `["products", "list", params]`. Toda invalidación del listado usa el prefijo
`["products", "list"]`, porque la clave actual `["products"], exact: true` dejaría de coincidir.

### Generador de UPC

`web/src/lib/upc.ts`, sin dependencias:

```ts
// UPC-A: 11 dígitos + verificador. Posiciones impares (1.ª, 3.ª, …, 11.ª) por 3, pares por 1.
// verificador = (10 - (3·impares + pares) mod 10) mod 10
export function upcCheckDigit(first11: string): number;

// "4" + 10 dígitos al azar + verificador. random es inyectable para las pruebas.
export function generateUpc(random: () => number = Math.random): string;
```

El prefijo `4` es el que GS1 reserva para uso interno de la tienda (números de circulación restringida), así que
un UPC generado no coincide con el de un producto real de un fabricante. Casos conocidos para la prueba:
`03600029145` → `2` (UPC `036000291452`) y `01043321819` → `4` (UPC `010433218194`, el del Id 102 del CSV).

Si por azar el UPC generado ya existe, la API responde el `409` de siempre bajo el campo (SPEC 03 y 04). Con
10 dígitos al azar, la probabilidad es despreciable.

## Plan de implementación

Cada paso deja el sistema funcionando y termina en un commit.

1. **SPEC 00.** Agregar la fila `06-listado-paginado-y-generador-upc` a la hoja de ruta, y en la tabla de endpoints
   anotar que `GET /products` acepta `sort`, `q`, `page` y `limit` opcionales y responde `X-Total-Count`.
   Commit `docs(specs): …`.
2. **DTO de query.** `api/src/products/dto/list-products-query.dto.ts` como en el modelo de datos, y
   `list-products-query.dto.spec.ts` con `plainToInstance` y `validate`: una query vacía es válida; `limit=37`,
   `sort=price`, `page=0` y `page=abc` dan el mensaje de cada uno; `limit=20` y `page=2` llegan como `number`; `q` de
   101 caracteres falla; `q="  leche "` queda en `"leche"`. Todavía no se usa. Prueba: `npm test`. Commit
   `feat(api): …`.
3. **Consulta con orden, búsqueda y paginación.** `api/src/products/search-pattern.ts` con `toSearchPattern(q)`, y
   `ProductsService.findAll(query)` con el query builder y la tabla de orden del modelo de datos. El controlador
   recibe `@Query() query: ListProductsQueryDto`, escribe `X-Total-Count` y devuelve el arreglo. `exposedHeaders`
   en `app.setup.ts`. Pruebas unitarias en `products.service.spec.ts` con un doble del query builder: sin query
   ordena por `id` y no llama `skip`/`take`; `limit=20&page=3` llama `skip(40)` y `take(20)`; cada `sort` produce su
   `ORDER BY` con desempate por `id`; `q` agrega el `WHERE` con el patrón. `search-pattern.spec.ts`: `"Maíz"` da
   `"%maiz%"`, `"Piña"` da `"%piña%"` y `"50%_x"` da `"%50\%\_x%"`. Prueba manual con la API en `start:dev`:
   `curl -i "localhost:3000/products?q=maiz&sort=description_asc&limit=10"` con token de manager. El Front sigue
   funcionando sin cambios, porque el body es el mismo arreglo. Commit `feat(api): …`.
4. **e2e de la query.** En `api/test/products.e2e-spec.ts`, el doble de `findAll` devuelve `{ items, total }` y
   registra la query que recibe. Casos: `GET /products` da `200` con el arreglo y `X-Total-Count: 1`;
   `?limit=20&page=2&sort=description_asc&q=agua` llega al servicio con `limit` y `page` numéricos; `?limit=37`,
   `?sort=price`, `?page=0` y `?foo=1` dan `400` con `requestId`; una petición con `Origin: http://localhost:3001`
   recibe `Access-Control-Expose-Headers` con `X-Total-Count`. Prueba: `npm run test:e2e`. Commit `test(api): …`.
5. **Búsqueda del Front contra la API.** `apiFetchList<T>(path)` en `web/src/lib/api.ts`, que devuelve
   `{ items, total }` leyendo `X-Total-Count` (comparte el manejo de errores con `apiFetch`).
   `web/src/lib/list-params.ts` como en el modelo de datos. `useProducts(params)` en `queries.ts` con la clave
   `["products", "list", params]` y `placeholderData: keepPreviousData`. Las invalidaciones de crear, editar y
   eliminar pasan a `["products", "list"]`. En `products/page.tsx`: los parámetros salen de la URL. El campo
   "Buscar" tiene estado local y escribe `q` en la URL 300 ms después de la última tecla, con `page` en 1. Se
   borra `filterProducts`. `useNotice` quita solo `aviso` de la URL y conserva los demás parámetros. Prueba: buscar
   "maiz" encuentra "Maíz", recargar la página conserva la búsqueda, y crear, editar y eliminar recargan el
   listado. Commit `feat(web): …`.
6. **Orden, tamaño de página y paginación.** `web/src/components/list-controls.tsx` con los selects "Ordenar por" y
   "Mostrar" (con `<label>`, sin enviar formulario), y `web/src/components/pagination.tsx` con "Anterior",
   "Página X de Y" y "Siguiente". Los botones de los extremos están deshabilitados, y el componente no se muestra
   con "Todos" ni cuando todo cabe en una página. Cambiar el orden, el tamaño o la búsqueda vuelve a la página 1.
   Cambiar de página sube al inicio del listado. El contador dice "Mostrando 21–40 de 112 productos" (con
   "Todos": "112 productos"), en la región `aria-live` que ya existe. Si la página pedida queda fuera de rango (por
   ejemplo, al borrar el último producto de la última página), se reemplaza por la última página válida. Los
   estados vacíos: catálogo vacío si `total` es `0` sin `q`, y "Ningún producto coincide con «…»" con el botón
   "Limpiar búsqueda" si `total` es `0` con `q`. Los controles se ven en los dos casos menos en el catálogo vacío.
   Prueba manual en 360 px y en escritorio. Commit `feat(web): …`.
7. **Generador de UPC.** `web/src/lib/upc.ts` y `web/src/lib/upc.test.ts` con `node:test` y `node:assert`: los dos
   casos conocidos del verificador; con un `random` fijo, `generateUpc` da un valor esperado; 1000 UPC generados
   tienen 12 dígitos, empiezan con `4` y su último dígito es `upcCheckDigit` de los 11 primeros. Script
   `"test": "node --test src/lib/*.test.ts"` en `web/package.json`. La prueba importa `./upc.ts`, así que se agrega
   `allowImportingTsExtensions: true` a `web/tsconfig.json` (válido porque ya tiene `noEmit`). Prueba: `npm test` y
   `npm run build` en `web/`. Commit `feat(web): …`.
8. **Botón en el alta.** En `ProductForm`, cuando no recibe `product` (es decir, en el alta), un botón secundario
   `type="button"` "Generar UPC" junto al campo UPC. Llena el campo con `generateUpc()` y borra el error del campo.
   En la edición no aparece. Prueba: en `/products/new`, generar y guardar crea el producto; en
   `/products/[id]/edit` no hay botón. Commit `feat(web): …`.
9. **README.** En "API de productos y categorías": los parámetros, el header, ejemplos con `curl` y los `400`. En
   "Front": orden, tamaño de página, paginación en la URL y el generador. En "Supuestos y decisiones": el total en
   un header para no cambiar el contrato del PDF, `page` sin `limit` ignorado, el `400` por parámetros
   desconocidos, la `ñ` en la búsqueda, el prefijo `4` del generador y que la API no valida el verificador. Se
   reemplazan las menciones a "paginación como mejora". Commit `docs: …`.

## Criterios de aceptación

- [ ] `GET /products` sin parámetros responde `200` con el mismo arreglo que antes de esta spec, ordenado por `id`, y
      con `X-Total-Count` igual a la cantidad de productos.
- [ ] `GET /products?limit=20&page=2&sort=updated_desc` responde 20 productos, los del 21 al 40 ordenados por última
      modificación, y `X-Total-Count` con el total del catálogo.
- [ ] `GET /products?sort=description_asc` deja los productos sin descripción al final.
- [ ] `GET /products?q=maiz` encuentra los productos con "Maíz" en la descripción, y `X-Total-Count` cuenta solo las
      coincidencias.
- [ ] `GET /products?q=0104` encuentra el producto con UPC `010433218194`.
- [ ] `GET /products?q=%25` no devuelve todo el catálogo: busca un `%` literal.
- [ ] `GET /products?limit=20&page=99` responde `200` con `[]` y el `X-Total-Count` real.
- [ ] `?limit=37`, `?sort=price`, `?page=0` y `?foo=1` responden `400` con el mensaje en español y `requestId`.
- [ ] Desde el Front en `localhost:3001`, el navegador puede leer `X-Total-Count` (CORS lo expone).
- [ ] Al entrar a `/products` sin parámetros se ven 20 productos, el de modificación más reciente primero.
- [ ] El select "Ordenar por" tiene las cuatro opciones del modelo de datos, y cambiarlo reordena el listado.
- [ ] El select "Mostrar" tiene 10, 20, 50, 100 y Todos. Con "Todos" se ven todos los productos y no hay controles de
      paginación.
- [ ] "Anterior" está deshabilitado en la primera página y "Siguiente" en la última.
- [ ] Cambiar el orden, el tamaño de página o la búsqueda vuelve a la página 1.
- [ ] Recargar `/products?page=2&limit=10&sort=description_asc&q=leche` muestra el mismo listado.
- [ ] Ir al detalle de un producto y volver con el botón "atrás" del navegador conserva la página, el orden y la
      búsqueda.
- [ ] `/products?limit=37` en la URL no rompe la pantalla: usa 20.
- [ ] Después de crear o editar un producto, el aviso se muestra y el producto aparece primero en el listado.
- [ ] Eliminar el único producto de la última página lleva a la página anterior, sin una pantalla vacía.
- [ ] Buscar "maiz" en el Front encuentra "Maíz", y la búsqueda abarca todo el catálogo, no solo la página visible.
- [ ] En `/products/new`, "Generar UPC" llena el campo con 12 dígitos que empiezan con `4`, y el producto se guarda.
- [ ] En `/products/[id]/edit` no hay botón "Generar UPC".
- [ ] El producto 106 del CSV (verificador inválido) se sigue pudiendo editar y guardar.
- [ ] `npm test` y `npm run test:e2e` pasan en `api/`, y `npm test` pasa en `web/`.
- [ ] `npm run build` y `npm run lint` pasan en `api/` y en `web/`.
- [ ] El listado se usa sin scroll horizontal en 360 px, con los selects y la paginación incluidos.
- [ ] El `README.md` documenta los parámetros, el header, el generador y las decisiones nuevas en "Supuestos y
      decisiones".
- [ ] La SPEC 00 tiene la fila de la SPEC 06 y los parámetros de `GET /products` en la tabla de endpoints.

## Decisiones tomadas y descartadas

- **Sí:** el body de `GET /products` sigue siendo un arreglo, y el total va en `X-Total-Count`. Sin parámetros, la
  respuesta es idéntica a la del PDF. Fue elección del candidato después de ver que el sobre rompía el contrato.
- **No:** sobre `{ items, total, page, limit }`. Es más explícito, pero cambia el contrato del PDF y obliga a tocar
  las pruebas y el Front. **No:** un sobre solo con parámetros, porque la forma del body dependería de la query.
- **Sí:** `X-Total-Count` en toda respuesta `200`, con o sin parámetros. Así el cliente no tiene que adivinar
  cuándo está.
- **Sí:** la búsqueda pasa a la API con `?q=`. Con paginación en el servidor, una búsqueda en el Front solo vería
  la página actual.
- **No:** ordenar, buscar y paginar todo en el Front. Es lo más simple, pero el candidato pidió los filtros en la
  API.
- **Sí:** un solo `sort` con una lista blanca de cuatro valores. Es un `<select>` en el Front, una sola regla
  `@IsIn` en la API y una tabla de `ORDER BY` fácil de explicar.
- **No:** `sort` y `order` por separado con un botón "invertir". Tiene más combinaciones que validar y probar.
  **No:** orden con clic en los encabezados, porque en el móvil no hay encabezados.
- **Sí:** desempate por `id` en todos los órdenes. Sin desempate, dos productos con la misma fecha pueden cambiar de
  página entre una petición y otra.
- **Sí:** `COALESCE(updated_date, date_added)` para el orden por modificación. Un producto nunca modificado cuenta
  desde su alta, y no se va al final por tener `null`.
- **Sí:** sin `limit` devuelve todos, y `limit` acepta solo 10, 20, 50 o 100. "Todos" en el Front es no enviar
  `limit`. Así `GET /products` sin parámetros cumple el PDF literal, y la API no acepta más valores que los que usa
  el Front.
- **No:** `limit=all` explícito, que cambiaba lo que devuelve `GET /products` sin parámetros. **No:** `limit` libre
  de 1 a 100, porque el Front solo usa cuatro valores.
- **Sí:** `page` sin `limit` se ignora, y una página fuera de rango responde `[]` con el total real. Las dos son
  consultas válidas, y el Front corrige la página con el total.
- **Sí:** un parámetro desconocido responde `400`. Es la regla que la SPEC 03 ya aplica al body
  (`forbidNonWhitelisted`), y evita que un typo (`?limt=10`) devuelva todo en silencio.
- **Sí:** quitar las tildes con `translate()` en SQL y la misma lista en `toSearchPattern`. No necesita migración ni
  permisos de superusuario.
- **No:** la extensión `unaccent`, que necesita `CREATE EXTENSION` en una migración. **No:** solo `ILIKE`, que dejaba
  de encontrar "Maíz" con "maiz", una regresión respecto a la SPEC 04.
- **Sí:** la `ñ` no se quita en la búsqueda. Es otra letra en español. La SPEC 04 la quitaba, así que el cambio es
  deliberado.
- **Sí:** escapar `%`, `_` y `\` en el patrón. Sin escape, `?q=%` devolvería todo el catálogo.
- **Sí:** el estado del listado en la URL. Sobrevive a recargar y a volver desde el detalle, se puede compartir, y
  `useSearchParams` ya se usa para `?aviso`.
- **No:** `useState`, que pierde la página al volver del detalle. **No:** `localStorage`, que no se puede compartir
  y suma lógica.
- **Sí:** al entrar se ven 20 productos, con la última modificación primero. Lo recién creado o editado queda
  arriba, justo después del aviso de confirmación.
- **Sí:** la búsqueda escribe en la URL 300 ms después de la última tecla. Así no hay una petición por cada letra.
- **Sí:** `keepPreviousData` al cambiar de página o de orden. La tabla actual se mantiene hasta que llega la
  siguiente, sin parpadear con el esqueleto de carga.
- **Sí:** paginación sencilla con "Anterior", "Página X de Y" y "Siguiente", como pidió el candidato.
- **No:** paginación numerada. Con 6 páginas de 20 no hace falta, y en el móvil no cabe.
- **Sí:** el generador solo en el alta. Cambiar el UPC de un producto existente por uno al azar no es un caso de uso
  real. El candidato lo había pedido en `/edit` y aceptó moverlo.
- **Sí:** prefijo `4` y dígito verificador válido. GS1 reserva el `4` para uso interno, así que no choca con UPC de
  fabricantes.
- **No:** 11 dígitos al azar, que podían parecerse a un UPC real.
- **Sí:** el generador en el Front, como una función pura. Si el UPC ya existe, lo atrapa el `409` (decisión 9 de la
  SPEC 00).
- **No:** un endpoint `GET /products/upc/generate`. Garantiza que no existe en ese momento, pero suma un endpoint, un
  rol y pruebas, y aun así hay carrera entre generar y guardar.
- **Sí:** la API no valida el verificador. El PDF no lo pide, y el producto 106 del CSV no se podría editar.
- **Sí:** la prueba del generador con `node --test`, el runner nativo de Node con type stripping. No suma
  dependencias a `web/`.
- **No:** Vitest o Jest en `web/`. Son una dependencia y una configuración para una sola función pura.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| La collation de la BD del evaluador es `C`, y "Ácido" se ordena después de "Zumo" | La imagen `postgres:16` usa `en_US.utf8` por defecto. Si pasa, se anota en el README. No se fuerza una collation en la consulta |
| `skip`/`take` de TypeORM con `leftJoinAndSelect` arma una subconsulta con `DISTINCT` que rompe el orden por expresión (`COALESCE`) | La relación es muchos a uno, así que `offset`/`limit` dan el mismo resultado. Si el builder falla con la expresión, se usa `offset`/`limit` y se anota en el código |
| `node --test` con archivos `.ts` necesita type stripping (Node 22.18 o posterior, o 23.6 o posterior) | En local se usa Node 26. La prueba no corre en las imágenes de Docker. El README indica la versión mínima |
| `allowImportingTsExtensions` choca con el `next build` | Next ya usa `noEmit: true`, que es la condición de TypeScript. El paso 7 corre `npm run build` antes del commit |
| El evaluador llama `GET /products` con un parámetro que no existe y recibe `400` donde antes recibía el listado | El PDF no define parámetros para el listado. El `400` explica cuál sobra, igual que en el body |
| `useNotice` borra los parámetros del listado al limpiar `?aviso` | El paso 5 lo cambia para quitar solo `aviso`. Hay un criterio de aceptación para ese caso |
| Las invalidaciones con `["products"], exact: true` dejan de recargar el listado con la clave nueva | El paso 5 las cambia al prefijo `["products", "list"]`. Hay un criterio de aceptación para crear, editar y eliminar |

## Lo que **no** está en esta spec

- Cambiar la forma del body de `GET /products`.
- Filtros por categoría o subcategoría, y otros órdenes.
- Generar UPC en la edición o desde la API.
- Validar el dígito verificador en la API.
- Paginación numerada, scroll infinito y orden por encabezados.
- `unaccent` o búsqueda difusa.
- Preferencias guardadas entre sesiones.
- Pruebas del Front con Playwright.
