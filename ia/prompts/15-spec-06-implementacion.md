# Prompt 15: implementación de la SPEC 06

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec-impl`

## Prompt

> /spec-impl @specs/06-listado-paginado-y-generador-upc.md

La IA se detuvo porque el cambio de estado de la spec (`Borrador` a `APROBADO`) no estaba commiteado, y preguntó si
lo commiteaba yo o si viajaba a la rama nueva. Respondí:

> 2

> # Sigue hasta el final sin necesitar mi aprobación en cada paso. No quiero un commit completo con todo el spec, sino que en cada paso tú vayas creando un commit corto y preciso con una buena práctica de nomenclatura, como ya lo tenemos dentro del proyecto, y al finalizar me das el resumen de lo que implementaste y los pasos a seguir para yo probar.

## Qué hizo la IA

Creó la rama `spec-06-listado-paginado-y-generador-upc`, commiteó la aprobación de la spec y siguió el plan con un
commit por paso: la SPEC 00, `ListProductsQueryDto` (11 casos), `toSearchPattern` y `findAll` con orden, búsqueda y
paginación (17 casos unitarios nuevos), e2e de la query, el header y CORS (7 casos), la búsqueda del Front contra la
API con el estado en la URL, los selects y la paginación, el generador de UPC con `node --test`, el botón
"Generar UPC" y el README.

Probó la API contra la BD real en una instancia aparte (puerto 3002) con `curl`: los cuatro órdenes con su
desempate, `q=maiz`, `q=0104`, `q=%25`, `page=99`, los `400` y el header de CORS. Probó el Front en Chrome headless
con Playwright, en 1280 px y en 360 px: orden, tamaño de página, paginación, búsqueda, recarga, volver con "atrás",
`limit=37` en la URL, página fuera de rango, eliminar el único producto de la última página, crear con
"Generar UPC", el `409`, editar el producto 106 del CSV y eliminar desde el detalle. Los productos de prueba se
borraron al terminar.

Decisiones de implementación que la spec no fijaba o que cambiaron al probar:

| Decisión | Motivo |
|---|---|
| `offset`/`limit` en lugar de `skip`/`take` | El riesgo previsto en la spec se dio: con el join, `skip`/`take` respondía `500` al ordenar por `COALESCE` ("alias was not found"). Se aplicó la mitigación de la spec y quedó anotada en el código y el README |
| Sin mensajes repetidos en los `400` | Con `?page=abc` fallan `@IsInt` y `@Min`, que tienen el mismo mensaje. `toMessages` en `app.setup.ts` quita los repetidos |
| `@IsString` en `q` | Con `?q=a&q=b` llega un arreglo. Responde `400` con "q debe ser un texto" en lugar de un mensaje de largo |
| Eliminar desde el listado muestra el aviso sin navegar (`onDeleted`) | Al probar, el aviso no aparecía al eliminar el único producto de la última página: el `push` con `?aviso=eliminado` y el `replace` de la corrección de página competían, y Next se quedaba con el último. Desde el detalle sigue navegando con `?aviso` |
| `mutateAsync` en el diálogo de eliminar | Al corregir la página, la lista (y el diálogo) se desmontan antes de que termine el borrado, y TanStack Query no llama los callbacks de `mutate` en un componente desmontado |
| `router.replace` para todo el estado del listado | La spec no decía `push` ni `replace`. Con `replace`, cada letra de la búsqueda no deja una entrada en el historial |
| "Cargando productos…" en el contador mientras llega la página nueva | Con `keepPreviousData`, el contador anunciaba el rango nuevo sobre las filas viejas |
| "Generar UPC" también borra el `409` del campo | Es el caso real: el UPC generado ya existía y se genera otro |
| `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON` en `npm test` de `web/` | Node avisa que `web/package.json` no declara `"type": "module"`. Agregarlo podía afectar la configuración de Next |
| Se borró `normalizeText` de `web/src/lib/format.ts` | Solo la usaba el filtro en memoria que borra la spec |

Observación fuera del alcance: en el formulario de la SPEC 04, después de un envío con errores, el clic en "Guardar"
a veces se pierde. El `blur` del último campo vuelve a validar, el error desaparece, el botón sube y el `mouseup`
cae fuera de él. Queda para una spec futura.
