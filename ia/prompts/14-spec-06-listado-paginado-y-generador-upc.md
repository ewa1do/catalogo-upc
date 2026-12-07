# Prompt 14: SPEC 06, orden, búsqueda y paginación del listado, y generador de UPC

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec`

## Prompt

> /spec Creemos algunas mejoras para la experiencia de usuario en la app, Creemos unos filtros en la api, por ejemplo para ordenar por orden alfabetico, filtro para invertir el orden de lectura, (ultima modificacion primero), en la ruta /edit, podemos agregar un generador de UPC si es factible y ademas creemos una paginacion sencilla, con su filtro para mostrar: 10, 20, 50, 100, y todos los registros

## Qué preguntó la IA y qué decidí

La IA leyó las SPEC 00, 03, 04 y 05, el controlador y el servicio de productos, `app.setup.ts`, el listado, el
formulario y las pruebas e2e. Antes de preguntar señaló que la búsqueda del Front era en memoria: si la paginación
pasa a la API, la búsqueda también tiene que pasar, o solo buscaría dentro de la página visible. Hizo 11 preguntas
en tres rondas. Acepté la recomendación en 10 y cambié una, aunque después volví a la recomendada:

| Pregunta | Decisión |
|---|---|
| Forma de la respuesta paginada | **Cambiado y revertido:** elegí un sobre `{ items, total }`. La IA advirtió que cambiaba el contrato del PDF, y volví a la recomendación: el arreglo de siempre y el total en el header `X-Total-Count` |
| Dónde vive la búsqueda | En la API, con `?q=` |
| Cómo se expresa el orden | Un solo `sort` con cuatro valores y un `<select>` en el Front |
| Dónde va el generador de UPC | Solo en `/products/new`. Lo había pedido en `/edit`, y la IA señaló que reemplazar al azar el UPC de un producto existente no es un caso real |
| Sin parámetros y "Todos" | Sin `limit`, la API devuelve todos ordenados por `id`, como hoy. `limit` solo acepta 10, 20, 50 o 100 |
| Vista inicial del Front | 20 por página, con la última modificación primero |
| Estado del listado | En la URL |
| Algoritmo del generador | Prefijo `4` (uso interno según GS1) y dígito verificador válido, calculado en el Front |
| Tildes en la búsqueda SQL | `translate()` en SQL, sin la extensión `unaccent` |
| Pruebas | e2e de la query y del header, unitarias del DTO, de la consulta y del generador |
| Validar el dígito verificador en la API | No: el producto 106 del CSV no se podría editar |

Antes de escribir, la IA encontró en el código dos cosas que la spec corrige. `useNotice` borraba todos los
parámetros de la URL al limpiar `?aviso`. Las invalidaciones de TanStack Query con `exact: true` dejaban de
coincidir con la clave nueva del listado. También propuso probar el generador con `node --test`, porque `web/` no
tenía un runner de pruebas.

Resultado: `specs/06-listado-paginado-y-generador-upc.md`, en estado `Borrador`.
