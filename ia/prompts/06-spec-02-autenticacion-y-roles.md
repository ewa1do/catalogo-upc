# Prompt 06: SPEC 02, autenticación con JWT, guards y roles

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec`

## Prompt

> /spec Login, JWT, guards y roles (SPEC 02).

## Qué preguntó la IA y qué decidí

La IA leyó las SPEC 00 y 01 y el código actual de la API. Señaló que el `.env` todavía tenía `JWT_EXPIRES_IN=1h`
cuando la SPEC 00 ya había fijado `8h`, y lo incluyó en la spec sin volver a preguntarlo. Hizo 12 preguntas en
tres rondas. Acepté la recomendación en 11 y cambié una:

| Pregunta | Decisión |
|---|---|
| Contrato del login | Body `{ username, password }` (username = email, como en el PDF). Respuesta con `accessToken`, `expiresIn` y `user` |
| Cómo se aplican los guards | Globales (`APP_GUARD`), con `@Public()` para lo público |
| Librería | `@nestjs/jwt` y un guard propio, sin Passport |
| De dónde sale el rol | Del token, sin consultar la BD en cada petición |
| Cómo probar el 401 y el 403 sin productos | `GET /auth/me` y pruebas e2e con un controlador de prueba |
| `ValidationPipe` y CORS | Los dos en esta spec |
| Límite de intentos de login | **Cambiado:** la IA recomendaba solo documentarlo y yo pedí implementarlo con `@nestjs/throttler` |
| Alcance del límite | Solo `POST /auth/login`, 5 por minuto por IP |
| `GET /` del andamiaje | Borrarlo |
| Tiempo de respuesta con un usuario inexistente | Igualarlo con un `bcrypt.compare` contra un hash ficticio |
| Mensaje del 401 por token | Distinguir "sesión expirada" del resto |
| Normalizar el username | `trim` y minúsculas |

Resultado: `specs/02-autenticacion-y-roles.md`, en estado `Borrador`.
