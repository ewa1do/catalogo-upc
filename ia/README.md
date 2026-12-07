# Uso de IA en esta prueba

## Herramientas

- **Claude Code** (modelo Claude Opus 5.5), en la terminal, con acceso al repositorio. Se usó para leer el
  enunciado, analizar el CSV, generar el andamiaje, proponer el plan y escribir código bajo revisión.

## Cómo se usó

1. **Análisis**: la IA leyó el PDF y el CSV y produjo un inventario de requisitos riesgosos y de filas con
   problemas (`planes/01-analisis-y-plan.md`). Los hallazgos del CSV se verificaron con scripts, no a ojo.
2. **Plan**: decisiones de diseño y orden de commits propuestos por la IA y revisados por mí antes de implementar.
3. **Implementación**: paso a paso, un commit por paso, revisando cada diff.

Los prompts están en `prompts/` y los planes en `planes/`.

## Qué acepté, qué modifiqué y qué descarté

| Qué propuso o generó la IA | Decisión | Por qué |
|---|---|---|
| Andamiaje de la API con Nest CLI 12 (por defecto: Vitest, ESM y el módulo de telemetría `@nestjs/observe`, que envía trazas a un servicio externo) | **Descartado**, regenerado con Nest CLI 11 | El PDF pide pruebas con Jest (HU-E1), y no quiero mandar telemetría de la app a un tercero sin necesidad |
| Plan con 14 desviaciones del enunciado por seguridad (secreto en header, contraseñas legibles, etc.) | _Pendiente de revisar_ | |
| Tratamiento fila por fila del CSV | _Pendiente de revisar_ | |

<!-- Completar esta tabla a medida que avanza la implementación. -->
