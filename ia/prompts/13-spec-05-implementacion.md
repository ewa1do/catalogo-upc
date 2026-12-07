# Prompt 13: implementación de la SPEC 05

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec-impl`

## Prompt

> /spec-impl 05-salud-pruebas-y-docker

La IA se detuvo porque el cambio de estado de la spec (`Borrador` a `APROBADO`) no estaba commiteado, y preguntó si
lo commiteaba yo o si viajaba a la rama nueva. Repetí el comando y respondí:

> 2

> # Sigue hasta el final sin necesitar mi aprobación entre cada paso, pero cada paso que hagas quiero que hagas un commit claro, preciso y corto sobre lo que se cambió. No se vale poner un commit entero de todo el spec. Al final dame un resumen de lo implementado y pasos que tengo que seguir para probar.

## Qué hizo la IA

Creó la rama `spec-05-salud-pruebas-y-docker`, commiteó la aprobación de la spec y siguió el plan con un commit por
paso: hoja de ruta de la SPEC 00, prueba unitaria de `ProductInputDto` (12 casos), `GET /health` con Terminus, e2e
de `/health` sin BD (5 casos), `Dockerfile` de la API y del Front, servicios `seed`, `api` y `web` en el perfil `app`
y el README.

Probó `/health` contra la BD real en una instancia aparte de la API: `200` con la BD arriba, `503` en milisegundos
con la BD detenida, `503` en 1,5 s con la BD pausada (timeout), una línea en el log con el `requestId` y vuelta a
`200` sin reiniciar la API. Corrió los e2e con la BD detenida, construyó las dos imágenes y corrió el servicio `seed`
contra la BD (idempotente: `0 nuevos, 110 ya existían`).

Decisiones de implementación que la spec no fijaba:

| Decisión | Motivo |
|---|---|
| `@nestjs/terminus` 11.1.1 y no la 12 | La 12 solo se distribuye como módulo ES y la API es CommonJS con Jest. La 11 es la línea de Nest 11, y su peer de `typeorm` es `*`: el riesgo de la spec (peer de TypeORM 0.3) no se dio |
| `TerminusModule.forRoot({ logger: false })` | El `503` ya lo registra `HealthController` con el `requestId`. Con el logger de Terminus, cada healthcheck fallido dejaba dos líneas |
| `@Res({ passthrough: true })` en `HealthController` | El `200` sale como cualquier respuesta de Nest; solo el `503` cambia el código a mano |
| Healthcheck de `api`: 10 s de intervalo, 5 s de timeout, 3 reintentos y 20 s de `start_period` | La spec solo fijaba el `start_period` |
| El README dice `docker compose ps -a` | Sin `-a`, `ps` no muestra el `seed` terminado con `Exited (0)` |

Observación: con la conexión rechazada, Terminus 11 no expone el error del driver, así que la línea del log dice
`{"database":{"status":"down"}}`. Con un timeout dice `timeout of 1500ms exceeded`. Quedó anotado en el README.
