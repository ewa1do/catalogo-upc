# Prompt 12: SPEC 05, salud de la API, cierre de las pruebas y proyecto completo en Docker

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec`

## Prompt previo: estado del proyecto

> HAsta este momento que tenemos y que nos falta del proyecto, dame primero lo mandatorio, luego lo opcional del documento pdf y luego los extras que podemos agregar que no fueron incluidos en el documento

La IA releyó el PDF, la SPEC 00, el código y el historial, y corrió las pruebas (51 unitarias y 50 e2e, todas
en verde). Su resumen:

- **Obligatorio (HU-01 a HU-04 y entregables):** completo. Pendiente: probar desde un clon limpio siguiendo solo
  el README, y marcar los criterios de la SPEC 00.
- **Extras del PDF:** HU-E3 hecho; HU-E1 casi cubierto (los campos obligatorios solo se prueban en el e2e);
  **HU-E2 (`/health` usado como healthcheck en docker-compose) sin hacer**.
- **Extras fuera del PDF**, por valor y costo: compose completo, Swagger, CI, reporte de la carga del CSV,
  Playwright, aviso del dígito verificador y paginación en el servidor (esta última solo como respuesta para la
  defensa).

Recomendó una SPEC 05 con HU-E2, el compose completo y la prueba unitaria del DTO, y la verificación desde un
clon limpio al final.

## Prompt

> /spec SPEC 05 con HU-E2 y el compose completo

## Qué preguntó la IA y qué decidí

La IA leyó las SPEC 00, 03 y 04, `app.module.ts`, `app.setup.ts`, el filtro global de errores, el `.env`, el
`docker-compose.yml` del evaluador y el script de carga. Hizo 10 preguntas en tres rondas. La última salió de un
conflicto que encontró en el código: el filtro global de la SPEC 03 convierte todo `5xx` en un mensaje genérico,
así que el `503` de `/health` dejaría de decir qué está caído. Acepté la recomendación en 9 y cambié una:

| Pregunta | Decisión |
|---|---|
| Servicios del compose | `db`, `api` y `web` |
| Cómo se activa | Perfil `app`: `docker compose up -d` sigue levantando solo la BD |
| Carga en Docker | Servicio `seed` que corre y termina; la API espera a que termine bien |
| Cómo se implementa `/health` | **Cambiado:** la IA recomendaba `SELECT 1` a mano y elegí `@nestjs/terminus` |
| Indicadores | `database` (ping de TypeORM) y `api` explícito, como dice el PDF |
| Imagen del Front | `next build` y `next start`, sin tocar `next.config.ts` |
| HU-E1 | Prueba unitaria de `ProductInputDto` en esta spec |
| Imagen base | `node:22-alpine` |
| README | "Levantar todo con Docker" primero, después "Desarrollo local" |
| `503` de `/health` frente al filtro global | El controlador responde el `503` sin el mensaje técnico, y el detalle va al log. El filtro no cambia |

Riesgo que la IA anotó por haber elegido Terminus: el proyecto usa TypeORM 1.x, y Terminus podría declarar como
peer una versión anterior. Si pasa, el indicador de la BD se escribe con `HealthIndicatorService` y `SELECT 1`.

Resultado: `specs/05-salud-pruebas-y-docker.md`, en estado `Borrador`.
