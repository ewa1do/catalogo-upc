# Prompt 09: implementación de la SPEC 03

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec-impl`

## Prompt

> /spec-impl @specs/03-api-productos-y-catalogo.md

La primera vez la IA se negó porque la spec seguía en `Borrador`. La pasé a `APROBADO` a mano y repetí el comando.
La IA avisó que había cambios sin commitear (la propia SPEC 03 y el registro en `ia/`) y preguntó si los llevaba a
la rama nueva. Respondí:

> 2

> # Sigue hasta el final sin necesitar mi aprobación en cada paso. Cuando termines, crea un resumen y dime qué pasos tengo que seguir para testear el spec. En cada paso que hagas, crea un commit propio. Ni se te ocurra crear un commit general del spec completo.

## Qué hizo la IA

Implementó los 13 pasos del plan en la rama `spec-03-api-productos-y-catalogo`, con un commit por paso (y uno
previo con la spec). Verificó cada paso con `curl` contra la API real y la BD con los datos del seed: listado de
110 productos con las 9 claves y fechas sin milisegundos, el cero del UPC `010433218194`, la normalización de
`" beb "`, los 400 de clasificación, el 409, la auditoría en `POST` y `PUT`, el 204, el 405 con `Allow: DELETE` y
el `requestId` en el cuerpo y en el header. Borró los productos de prueba al terminar. Agregó 15 pruebas unitarias
y 28 e2e sin BD.

Decisiones de implementación que la spec no fijaba:

| Decisión | Motivo |
|---|---|
| El campo `error` del cuerpo sale de `http.STATUS_CODES` | Un `HttpException` creado con un string (como el 429 del throttler) no trae `error`. Así todos los códigos tienen su nombre estándar |
| El middleware de `requestId` se registra con `app.use` antes que todo | Corre antes que el parser del body: un JSON mal formado también responde con `requestId` |
| `ProductsService` usa los repositorios de categorías y subcategorías y no `CatalogService` | La spec pide las pruebas unitarias con repositorios simulados. Así se simulan tres repositorios y no un servicio más |
| `isDuplicateUpc` se exporta como función aparte | La spec pide leer el código y la restricción "en una sola función, con su prueba unitaria" |
| Se ajustó una prueba e2e de la SPEC 02 | Comparaba con `toEqual` los cuerpos de dos 401, y ahora cada uno tiene un `requestId` distinto. Compara todo menos el `requestId` |

Durante la implementación, el `npm run start:dev` que estaba abierto dejó de recompilar después de un
`npm run build`, que borra `dist/`. La IA levantó su propia instancia con `ts-node` en el puerto 3100 para
probar, sin tocar ese proceso.
