# Prompt 03: SPEC 01, modelo del catálogo y carga inicial

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec`

## Prompt

> /spec Modelo del catálogo en PostgreSQL con migraciones TypeORM y comando idempotente de carga inicial del CSV con staging, resumen y usuarios semilla (HU-01)

## Qué preguntó la IA y qué decidí

La IA leyó la SPEC 00 y verificó con un script los conteos esperados del CSV (104 cargadas, 6 con advertencias,
1 omitida, 9 rechazadas). Hizo 10 preguntas en tres rondas. Acepté la recomendación en todas:

| Pregunta | Decisión |
|---|---|
| Cómo se implementa `npm run seed` | Script que arranca el contexto de Nest y llama a `ImportService` |
| Cuándo corren las migraciones | Solas, al arrancar la API y el seed (`migrationsRun`), más `npm run migration:run` |
| Estado de la fila idéntica duplicada (Id 2) | Nuevo estado `skipped` (obliga a actualizar la SPEC 00) |
| Usuarios semilla | Credenciales en el `.env`, upsert por email que resetea hash y rol |
| Segunda ejecución del seed | Reprocesa, y el resumen separa nuevos de ya existentes |
| UPC de menos de 12 dígitos | Solo los de 11 dígitos se rellenan con un cero (advertencia), el resto se rechaza |
| Pruebas | Jest del validador de filas en esta misma spec |
| Configuración | Un solo `.env` en la raíz |
| Subcategoría que pertenece a la categoría | Por prefijo del código (`LAC-LEC` empieza por `LAC-`) |
| Transacción | Una sola para toda la carga |

Resultado: `specs/01-modelo-y-carga-inicial.md`, en estado `Borrador`.
