# Prompt 08: SPEC 03, API de productos y catálogo, con filtro global de errores

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec`

## Prompt

> /spec Endpoints de productos y categorias, con sus respectivos roles, ademas: Filtro global de errores con 'requestId'

## Qué preguntó la IA y qué decidí

La IA leyó las SPEC 00, 01 y 02, el PDF y el código actual de la API. No volvió a preguntar lo que la SPEC 00 ya
cerraba: roles por endpoint, `DELETE` en lugar de `GET …/delete`, auditoría asignada por la API, `409` desde la BD
y mensaje genérico con `requestId`. Hizo 14 preguntas en tres rondas. Acepté la recomendación en 13 y cambié una:

| Pregunta | Decisión |
|---|---|
| Método y body de la edición | `PUT` con el body completo, el mismo DTO que `POST`. Se actualiza la SPEC 00 (`PATCH` → `PUT`) |
| Listado | Todos los productos, sin paginar, ordenados por `id` |
| Qué errores llevan `requestId` | Todos, con el mismo formato, más el header `X-Request-Id` en todas las respuestas |
| Pruebas | Unitarias de `ProductsService` y e2e sin BD, como en la SPEC 02 |
| `token` y campos de auditoría en el body | 400 con un mensaje que explica la desviación |
| Dígito verificador del UPC | No se valida: solo 12 dígitos, igual que la carga |
| `updatedDate` y `modifiedBy` al crear | **Cambiado:** la IA recomendaba `null` hasta la primera edición y yo elegí que sean iguales al alta |
| Forma del producto en las respuestas | Objeto plano con los nombres del PDF |
| Respuesta del `DELETE` | 204 sin cuerpo |
| Subcategorías de una categoría inexistente | 404 |
| Origen del `requestId` | Lo genera la API, y se ignora el `X-Request-Id` del cliente |
| `GET /products/:id/delete` del PDF | 405 con `Allow: DELETE` y un mensaje que explica, igual que el login por `GET` |
| `id` no numérico | 400 |
| Normalización de la entrada | `trim` en todo y códigos en mayúsculas, igual que la carga |

Resultado: `specs/03-api-productos-y-catalogo.md`, en estado `Borrador`.
