# Uso de IA en esta prueba

## Herramientas

- **Claude Code** (modelo Claude Opus 5.5), en la terminal, con acceso al repositorio. Se usó para leer el
  enunciado, analizar el CSV, generar el andamiaje, proponer el plan y escribir código bajo revisión.

## Cómo se usó: spec-driven development

1. **Análisis**: la IA leyó el PDF y el CSV y produjo un inventario de requisitos riesgosos y de filas con
   problemas (`specs/00-analisis-y-decisiones.md`). Los hallazgos del CSV se verificaron con scripts, no a ojo.
2. **Spec por funcionalidad** con la skill `/spec`: la IA pregunta lo ambiguo antes de escribir, yo respondo y
   la spec queda en `specs/NN-nombre.md` en estado `Borrador`. La reviso y la paso a `Aprobado` a mano.
3. **Implementación** con la skill `/spec-impl`: solo arranca con specs aprobadas, trabaja en una rama
   `spec-NN-nombre` y se detiene después de cada paso del plan para que revise el diff. Yo hago el commit de
   cada paso.

- `prompts/`: los prompts y comandos `/spec` que usé, con mis respuestas a las preguntas de la IA.
- `planes/`: apunta a `specs/`, donde viven los planes.

## Qué acepté, qué modifiqué y qué descarté

| Qué propuso o generó la IA | Decisión | Por qué |
|---|---|---|
| Andamiaje de la API con Nest CLI 12 (por defecto: Vitest, ESM y el módulo de telemetría `@nestjs/observe`, que envía trazas a un servicio externo) | **Descartado**, regenerado con Nest CLI 11 | El PDF pide pruebas con Jest (HU-E1), y no quiero mandar telemetría de la app a un tercero sin necesidad |
| Borrar `ia/` y trabajar solo con `specs/` (lo pedí yo) | **Modificado** a partir de una advertencia de la IA | El PDF exige `ia/` con `prompts/` y `planes/`. Quedó `specs/` para los planes y `ia/` como índice |
| Plan con 14 desviaciones del enunciado por seguridad (secreto en header, contraseñas legibles, etc.) | _Pendiente de revisar_ | |
| Tratamiento fila por fila del CSV | _Pendiente de revisar_ | |
| Las 10 recomendaciones de la SPEC 01 (comando de carga, migraciones automáticas, estado `skipped`, usuarios semilla, UPC de 11 dígitos, pertenencia por prefijo, transacción única) | **Aceptado** | Cerraban huecos de la SPEC 00 con la opción más simple de defender en vivo. Ver `prompts/03-spec-01-modelo-y-carga.md` |
| Login por `GET` del PDF (decisión 5 de la SPEC 00): tres opciones, recomendada la de responder `405` con una explicación | **Aceptado** (opción C) | No expone la contraseña en la URL, y un evaluador que pruebe el `GET` ve que la desviación es deliberada. Ver `prompts/05-decision-login-get.md` |
| Las 12 recomendaciones de la SPEC 02 (contrato del login, guards globales, `@nestjs/jwt` sin Passport, rol leído del token, `GET /auth/me`, igualar tiempos con un hash ficticio) | **Aceptado**, salvo una | Son la opción más corta de explicar en vivo, y los guards globales dejan cerrado por defecto cualquier endpoint nuevo. Ver `prompts/06-spec-02-autenticacion-y-roles.md` |
| Dejar el límite de intentos de login solo documentado (recomendación de la IA en la SPEC 02) | **Modificado**: se implementa con `@nestjs/throttler`, 5 por minuto por IP y solo en el login | Sin límite, la fuerza bruta contra las contraseñas queda abierta. Cuesta una dependencia y un decorador |
| Las 14 recomendaciones de la SPEC 03 (`PUT` con body completo, listado sin paginar, `requestId` en todos los errores, 400 explicativo para `token` y auditoría en el body, 405 para `GET /products/:id/delete`) | **Aceptado**, salvo una | Siguen el patrón del 405 del login: cada parte literal del PDF que no se implementa responde con una explicación. Ver `prompts/08-spec-03-api-productos-y-catalogo.md` |
| `updatedDate` y `modifiedBy` en `null` al crear un producto (recomendación de la IA en la SPEC 03) | **Modificado**: al crear son iguales a `dateAdded` y `addedBy` | Así todos los productos tienen la misma forma que los del CSV, y la columna "fecha de modificación" nunca queda vacía |
| Las recomendaciones de la SPEC 04 (una sola spec para todo el Front, paleta azul institucional, IBM Plex, solo el `409` para el UPC duplicado, tarjetas en el móvil, filtro en memoria, `<dialog>` para borrar, fechas en hora de El Salvador, `/auth/me` al entrar) | **Aceptado**, salvo dos | Mantienen las decisiones de seguridad de la SPEC 00 y dan un Front mobile-first fácil de recorrer en la demo. Ver `prompts/10-spec-04-front-completo.md` |
| `fetch` con hooks propios para pedir los datos (recomendación de la IA en la SPEC 04) | **Modificado**: se usa TanStack Query | Caché, estados de carga y error e invalidación del listado después de cada cambio, sin código repetido |
| Pruebas del Front | **Pospuesto**: Playwright queda para una spec futura | El tiempo va primero a terminar lo obligatorio |
| Las recomendaciones de la SPEC 05 (compose con `db`, `api` y `web` en el perfil `app`, servicio `seed` que termina, indicadores `api` y `database`, `503` sin mensaje técnico respondido por el controlador, Front con `next start`, `node:22-alpine`, prueba unitaria del DTO, README con Docker primero) | **Aceptado**, salvo una | Cumplen HU-E2 al pie de la letra sin cambiar el flujo local ni el filtro global de errores. Ver `prompts/12-spec-05-salud-pruebas-y-docker.md` |
| `/health` con `SELECT 1` a mano, sin dependencias (recomendación de la IA en la SPEC 05) | **Modificado**: se usa `@nestjs/terminus` | Es el módulo estándar de Nest para healthchecks, con formato conocido y timeout en el ping |
| Las recomendaciones de la SPEC 06 (búsqueda, orden y paginación en la API con `sort`, `q`, `page` y `limit`, estado en la URL, 20 por página con lo último modificado primero, `translate()` para las tildes, generador con prefijo `4` solo en el alta, sin validar el verificador en la API) | **Aceptado** | Mejoran el listado sin cambiar el contrato del PDF: sin parámetros, `GET /products` responde igual que antes. Ver `prompts/14-spec-06-listado-paginado-y-generador-upc.md` |
| Sobre `{ items, total }` para el listado paginado (lo elegí yo en la SPEC 06) | **Descartado** a partir de una advertencia de la IA: el total va en el header `X-Total-Count` | El sobre cambiaba la respuesta de `GET /products` que pide el PDF |
| Render para la API (lo propuse yo en la SPEC 07) | **Modificado** por mí: Railway | Ya despliego ahí mis servicios Nest, y Railway no duerme la API sin tráfico, así que no hay arranque en frío |
| Las recomendaciones de la SPEC 07 (PostgreSQL de Railway por la red privada, Dockerfile vía `railway.json`, `trust proxy` solo con `TRUST_PROXY=1`, `JWT_SECRET` de producción fuera del repo, carga manual, Vercel conectado a GitHub, CORS con un solo origen) | **Aceptado** | Detrás del proxy, el límite de login se volvía global, y el `.env` versionado tiene un secreto público. Ver `prompts/16-spec-07-despliegue-railway-y-vercel.md` |
| Cargar la BD de producción desde mi máquina contra su URL pública (plan de la SPEC 07) | **Modificado**: la carga corre dentro del contenedor de la API con `railway ssh` | Crear el proxy público de la BD fue bloqueado por el sistema de permisos de la IA. Por SSH, la BD no queda expuesta a internet. Ver `prompts/17-spec-07-implementacion.md` |
| `TRUST_PROXY=1`, un salto de proxy (plan de la SPEC 07) | **Modificado** al probar en producción: `TRUST_PROXY` es la cantidad de saltos, y Railway usa `2` | Con `1`, el límite de login no se activaba nunca en Railway |

<!-- Completar esta tabla a medida que avanza la implementación. -->
