# Prompt 10: SPEC 04, Front completo

**Herramienta:** Claude Code (Claude Opus 5.5), skills `/spec` y `frontend-design`

## Prompt

> /spec Todo el Front: listado, detalle, formularios, borrado y selects dependientes, Quiero que usemos la skill /frontend-design siguiendo las mejores practicas de diseno, responsive-design, mobile-first. El estilo de app debe ser profesional, sin necesidad de usar gradientes, usa una paleta de colores corporativa

## Qué preguntó la IA y qué decidí

La IA leyó las SPEC 00 a 03, las historias del Front en el PDF y el andamiaje de `web/`. Notó que la SPEC 00
repartía el Front en dos specs (04 y 05) y que el pedido no mencionaba login ni logout. No volvió a preguntar lo
que la SPEC 00 ya cerraba (secreto solo en la API, `Authorization: Bearer`, `DELETE` con confirmación, auditoría
asignada por la API, token en `localStorage`). Hizo 12 preguntas en tres rondas. Acepté la recomendación en 10,
cambié una y dejé otra para una spec futura:

| Pregunta | Decisión |
|---|---|
| Alcance | Una sola SPEC 04 con todo el Front, incluidos login y logout. La de extras pasa a ser la 05 |
| Paleta | Azul institucional: `#12355B` de marca y `#1D5FA8` de acción, sobre gris frío, sin gradientes |
| Tipografía | IBM Plex Sans para la interfaz y Plex Mono para los UPC |
| UPC duplicado (HU-02 #5) | Solo el `409` de la API bajo el campo, como fija la SPEC 00 |
| Listado en el móvil | Tarjetas en el móvil y tabla desde `md` |
| Búsqueda | Filtro de texto en memoria por UPC o descripción |
| Confirmación del borrado | `<dialog>` propio, desde el listado y desde el detalle |
| Cómo pedir los datos | **Cambiado:** la IA recomendaba `fetch` con hooks propios y elegí TanStack Query |
| Fechas en pantalla | Hora de El Salvador, con el UTC en el atributo `dateTime` |
| Pruebas del Front | **Para una spec futura:** Playwright queda fuera de esta spec |
| URL de la API | `web/.env` versionado con `NEXT_PUBLIC_API_URL` |
| Sesión | `GET /auth/me` al entrar y cualquier `401` cierra la sesión |

Resultado: `specs/04-front-completo.md`, en estado `Borrador`.
