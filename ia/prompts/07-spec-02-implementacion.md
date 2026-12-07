# Prompt 07: implementación de la SPEC 02

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec-impl`

## Prompt

> /spec-impl 02-autenticacion-y-roles

La IA avisó que había cambios sin commitear (la propia SPEC 02 y el registro en `ia/`) y preguntó si los llevaba a
la rama nueva. Respondí:

> 2

> # Sigue hasta el final, commiteando cada paso, prohibido un commit del spec completo en la rama. Cuando termines me das el resumen de lo que se implemento y que deberia probar

## Qué hizo la IA

Implementó los 11 pasos del plan en la rama `spec-02-autenticacion-y-roles`, con un commit por paso. Verificó los
criterios de aceptación con `curl` contra la API real (login de admin y manager, payload y `exp - iat = 28800`,
mismo 401 para clave incorrecta y usuario inexistente, 400, 405, 429, token `Basic`, alterado, de otro secreto con
`X-Jwt-Secret` y expirado, CORS) y con 22 pruebas e2e que corren con la BD apagada.

Decisiones de implementación que la spec no fijaba:

| Decisión | Motivo |
|---|---|
| `@nestjs/jwt@11` en lugar de la 12 | La 12 se publica solo como ESM y Jest (CommonJS) no la carga. La 11 es la que corresponde a Nest 11 |
| `origin` de CORS como lista (`[CORS_ORIGIN]`) y no como string | Con un string, el paquete `cors` manda `Access-Control-Allow-Origin` a cualquier origen. Con una lista compara el `Origin` y no lo manda si no coincide |
| `exceptionFactory` en el `ValidationPipe` | class-validator escribe en inglés el mensaje de campo extra (`property role should not exist`). Se traduce a `El campo role no está permitido` |
| El cuerpo del 405 incluye `error: "Method Not Allowed"` | Mismo formato (`statusCode`, `message`, `error`) que el resto de errores de Nest |
| Decoradores de `LoginDto` en orden inverso | class-validator los evalúa de abajo hacia arriba: así los mensajes salen en orden de lectura ("es obligatorio" primero) |
| En el e2e, una app nueva por cada prueba de login, y `ConfigModule` con `load` en lugar del `.env` | Las pruebas de login suman más de 5 intentos y chocarían con el límite. El secreto de prueba no depende del `.env` |

Un error de la IA durante la implementación: al encadenar comandos, el commit del paso 10 se hizo con una prueba
e2e fallando (una variable local `body` tapaba una función con el mismo nombre). Lo corrigió y enmendó ese commit
antes de publicar la rama, así que el historial no tiene un commit con pruebas rotas.
