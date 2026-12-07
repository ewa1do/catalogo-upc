# Prompt 11: implementación de la SPEC 04

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec-impl`

## Prompt

> /spec-impl 04-front-completo.

La primera vez la IA se negó porque la spec seguía en `Borrador`. La pasé a `APROBADO` a mano y repetí el comando:

> /spec-impl 04-front-completo. haz commit de todo lo que tenemos untracked en la misma rama del spec

> # Sigue hasta el final sin necesitar mi aprobación en cada paso, pero en cada paso necesito que comites cada cambio con un commit corto y explicativo. Ni se te ocurra guardar completamente el spec en un solo commit, sino sigue hasta el final. Cuando termines, dame un resumen explicativo de lo que se hizo en este spec y qué necesito para ir probando.

## Qué hizo la IA

Creó la rama `spec-04-front-completo` y commiteó lo pendiente en tres commits (la spec, el registro en `ia/` y la
skill `frontend-design`). Después implementó los 13 pasos del plan con un commit por paso, y un commit final de
ajuste responsive. Probó cada paso en Chrome con Playwright contra la API y la BD reales, en 1280, 768 y 360 px:
login bueno y malo, sesión vencida, rutas sin sesión, logout, listado de 110 productos con el cero de
`010433218194`, fechas en hora de El Salvador, filtro, detalle, 404, borrado con Esc y "Cancelar", alta con
validación sin peticiones, 409 bajo el UPC, selects dependientes, edición con el body del `PUT` de cuatro campos,
vista del manager y API caída con "Reintentar". Borró los productos de prueba al terminar.

Decisiones de implementación que la spec no fijaba:

| Decisión | Motivo |
|---|---|
| `experimental.instantInsights.validationLevel: "manual-warning"` en `next.config.ts` | Con `cacheComponents`, Next 16 marca en desarrollo cada página que no se puede prerenderizar. Las protegidas se pintan después de `/auth/me` a propósito |
| `AuthGate` usa la consulta `['me']`, que devuelve `null` sin sesión | Así `localStorage` se lee fuera del render y no hace falta un `setState` en un efecto |
| `ApiError` agrega el punto final a los mensajes de la API | La API escribe "No existe un producto con el id 7" sin punto, y la spec y la pantalla los muestran como oraciones |
| Ids de campos con `useId` y limpieza de avisos y diálogos con `useLayoutEffect` | Next 16 conserva las páginas ocultas con `Activity`: dos formularios pueden estar en el DOM a la vez, y un aviso viejo reaparecería al volver |
| `key` en el formulario de alta y de edición | El alta queda vacía para el siguiente producto, y la edición arranca de nuevo si cambia la fecha de modificación |
| En el detalle, "Reintentar" solo para la red y los 5xx | Un 400 (id que no es número) no cambia al repetirlo: se ofrece "Volver a productos" |
| `updatedDate` y `modifiedBy` tipados como `string \| null` | Es lo que declara la API (SPEC 03), aunque al crear ya los iguala a la alta |
| Entre `md` y `lg`, celdas de 8 px y acciones apiladas | A 768 px la tabla con las tres acciones en fila desbordaba la pantalla |
