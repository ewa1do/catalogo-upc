# Prompt 16: SPEC 07, despliegue en producción con Railway y Vercel

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec`

## Prompt

> /spec Vamos a subir la app a produccion, se me ocurre usar render para hostear el backend y el mismo vercel para el front

Después de la primera ronda de preguntas, a mitad de la segunda:

> Vamos a cambiar el host de backend a railway

## Qué preguntó la IA y qué decidí

La IA leyó las SPEC 00, 05 y 06, `app.setup.ts`, `data-source.ts`, la carga inicial, los Dockerfiles y los `.env`.
Antes de preguntar señaló tres cosas que en producción se comportan distinto que en local:

- Detrás de un proxy, el límite de 5 logins por minuto por IP se vuelve global, porque todas las peticiones llegan
  con la IP del proxy.
- El `.env` versionado tiene un `JWT_SECRET` público.
- La API y el Front se necesitan mutuamente (CORS y `NEXT_PUBLIC_API_URL`).

Hizo 11 preguntas en tres rondas. Al cambiar de Render a Railway, repitió las que dependían del proveedor. Acepté
la recomendación en todas:

| Pregunta | Decisión |
|---|---|
| Proveedor de la API | **Cambiado por mí:** Railway en lugar de Render. Ya despliego ahí mis servicios Nest, y Railway no duerme el servicio |
| Base de datos de producción | PostgreSQL de Railway en el mismo proyecto, por la red privada |
| Carga inicial en producción | Una vez, desde mi máquina, contra la URL pública de la BD |
| Credenciales en producción | Las mismas del README. El `JWT_SECRET` sí es otro y no se versiona |
| Infraestructura como código | `api/railway.json` (antes, con Render, `render.yaml`) |
| Builder de la API | El Dockerfile de la SPEC 05 vía `railway.json` |
| Límite de login detrás del proxy | `trust proxy` solo con `TRUST_PROXY=1` |
| Despliegue del Front | Vercel conectado a GitHub, con Root Directory `web` |
| Quién crea Railway | Claude con el MCP de Railway, con confirmación por acción |
| CORS en producción | Solo el dominio de producción de Vercel, sin cambiar el código |
| Nombres | `catalogo-upc` en Railway y en Vercel |

Resultado: `specs/07-despliegue-railway-y-vercel.md`, en estado `Borrador`.
