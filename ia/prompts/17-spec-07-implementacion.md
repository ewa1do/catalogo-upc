# Prompt 17: implementación de la SPEC 07

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec-impl`

## Prompt

> /spec-impl 07-despliegue-railway-y-vercel.

La IA se detuvo porque la spec seguía en `Borrador`. Cambié el estado a mano y repetí el comando:

> /spec-impl @specs/07-despliegue-railway-y-vercel.md Ok, ya conecté la cuenta de Railway mediante la CLI. El proyecto ya está, el front está listo en Vercel. Falta solamente desplegar el backend. Sigue hasta el final, no esperes por mi aprobación en cada paso. Y cuando termines me muestras los pasos a seguir para probar.

La IA se detuvo de nuevo antes de la carga inicial (ver abajo). Registré mi llave SSH en Railway:

> ! railway ssh keys add

## Qué hizo la IA

Commiteó la spec, creó la rama `spec-07-despliegue-railway-y-vercel` y siguió el plan con un commit por paso: la
SPEC 00, `trust proxy` con `TRUST_PROXY` y sus e2e (comprobó que la e2e falla si se quita el cambio),
`api/railway.json`, y el merge a `main` con push. Comprobó que la imagen de la API construye y que el compose
completo sigue levantando todo en local.

En Railway no había ningún proyecto. El MCP de Railway no tenía sesión, así que creó todo con la CLI: el proyecto
`catalogo-upc`, `Postgres`, el servicio `api` (Root Directory `/api`, Dockerfile, healthcheck en `/health`), sus
variables (`DATABASE_URL` como referencia a Postgres, `JWT_SECRET` generado con `openssl` y pasado por stdin sin
mostrarlo), el repositorio en `main` y el dominio público. En Vercel encontró el proyecto `web`, sin
`NEXT_PUBLIC_API_URL`: el bundle apuntaba a `localhost:3000`. Definió la variable con la CLI y redesplegó.

Probó en producción: `/health` con `database: up`, CORS con el origen de Vercel y con `evil.example`, un token
firmado con el secreto del `.env` versionado (`401`), el login de admin, el `X-Total-Count` y el `403` del manager
al crear.

Decisiones que la spec no fijaba o que cambiaron al probar:

| Decisión | Motivo |
|---|---|
| Valores de `api/railway.json` fijados directamente en el servicio | La CLI de Railway no permite fijar la ruta del archivo de configuración, y el MCP no tenía sesión |
| `CORS_ORIGIN=https://web-henna-one-60.vercel.app`, y después `https://catalogo-upc.vercel.app` | El proyecto de Vercel se llamaba `web`, y su URL pública era `web-henna-one-60.vercel.app` (los alias `*-ewa1dos-projects.vercel.app` piden iniciar sesión en Vercel). Después cambié el dominio a `catalogo-upc.vercel.app`, el que planeaba la spec |
| Carga inicial dentro del contenedor con `railway ssh`, no contra la URL pública de la BD | Postgres de Railway no trae proxy TCP público. Crearlo fue bloqueado por el sistema de permisos de Claude Code porque expone la BD a internet. Con SSH, la BD sigue privada |
| `TRUST_PROXY=2` y no `1` | Con `1`, en producción el sexto login seguido daba `200`: el borde de Railway agrega su propia IP, que cambia entre conexiones. Se aplicó la mitigación prevista en la spec (subir los saltos) y se agregó una e2e de 2 saltos. Después, el sexto login da `429`, y un `X-Forwarded-For` o `X-Real-IP` falseado no lo salta |

## Cambio de dominio del Front

Después de la implementación cambié el dominio del Front en Vercel y pedí:

> cambie el nombre de la url por catalogo-upc.vercel.app, cambiemos la documentacion y push de nuevo para actualizarla

La IA comprobó que `https://catalogo-upc.vercel.app` responde sin pedir login y que su bundle apunta a la API de
Railway. Advirtió que la API solo aceptaba el origen anterior en CORS, así que cambió `CORS_ORIGIN` en Railway antes
de tocar la documentación. Después actualizó el README y probó CORS con el origen nuevo.
