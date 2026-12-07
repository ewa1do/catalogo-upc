# Prompt 04: implementación de la SPEC 01

**Herramienta:** Claude Code (Claude Opus 5.5), skill `/spec-impl`

## Prompt

> /spec-impl @specs/01-modelo-y-carga-inicial.md

> Ve haciendo automaticamente los pasos hasta el final, pero quiero que en cada paso hagas un commit corto de lo que se realizo, no quiero un commit gigante del spec, vamos poco a poco commiteando, al final hazme un resumen explicandome lo implementado para hacer el testing

## Qué hizo la IA

Implementó los 11 pasos del plan en la rama `spec-01-modelo-y-carga-inicial`, con un commit por paso, y verificó
los criterios de aceptación contra la BD (primera carga 120 / 104 / 6 / 1 / 9, recarga idempotente, `CHECK` y
`UNIQUE` del UPC, producto editado que se conserva, producto borrado que vuelve, rol de admin restaurado).

Decisiones de implementación que la spec no fijaba:

| Decisión | Motivo |
|---|---|
| `@nestjs/config@4` y `@nestjs/typeorm@11` en lugar de las versiones 12 | Las 12 son para Nest 12 y solo se publican como ESM; la API es Nest 11 en CommonJS |
| `.env` cargado con `process.loadEnvFile` en `data-source.ts` | La CLI de migraciones no pasa por `ConfigModule`, y no agrega una dependencia directa a `dotenv` |
| Globs de entidades y migraciones con la extensión del archivo actual (`.ts` o `.js`) | En `dist/` también hay `.d.ts`, que TypeORM intentaría ejecutar con `{ts,js}` |
| SQL explícito con `ON CONFLICT (...) DO NOTHING RETURNING id`, fila por fila | `orIgnore()` de TypeORM no permite indicar la columna del conflicto, y `RETURNING` separa nuevos de ya existentes |
| `parseCsv` en `import/parse-csv.ts` y campo `columns` en `RowResult` | El servicio y la prueba del archivo completo comparten el parser, y el staging guarda las 9 columnas ya reparadas |
