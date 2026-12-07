# Prompt 05: decisión sobre el login por GET (decisión 5 de la SPEC 00)

**Herramienta:** Claude Code (Claude Opus 5.5)

## Prompts

> Explicame primero que hay que decidir ?

> Opción C y actualiza la rama, luego commit y push

## Qué explicó la IA

El PDF pide `GET /auth/login?username=&password=`, con la contraseña en la URL. La URL queda en los logs del
servidor y del proxy, en el historial del navegador y en el header `Referer`. La SPEC 00 ya había decidido
`POST /auth/login` con body, pero había quedado abierto qué hacer si alguien llama al `GET`. La IA propuso tres
opciones:

| Opción | Qué hace el `GET` | Riesgo |
|---|---|---|
| A. Solo `POST` | 404 | El evaluador que pruebe el contrato literal ve un error sin explicación |
| B. `POST` + `GET` funcionando | Devuelve el token | Deja a propósito un endpoint que expone la contraseña |
| C. `POST` + `GET` que explica | 405 con un mensaje que indica usar el `POST` y remite al README | Un script automático que espere el token fallaría igual que con la A |

Recomendó la C: no expone credenciales y deja claro que la desviación es deliberada.

## Qué decidí

Opción C. Se actualizó la SPEC 00 (decisión 5, tabla de endpoints, códigos de respuesta y riesgos). Se implementa
en la SPEC 02.
