# Prompt 02: pasar a spec-driven development

**Herramienta:** Claude Code (Claude Opus 5.5)

## Prompt

> OK, vamos a actualizar la carpeta de ia por una de specs, trabajaremos usando el spec-driven-development usando
> la skill /spec movamos todo lo que dice la carpeta de IA la carpeta de specs, analizando detalladamente cual
> seria el siguiente spec, la carpeta de prompts no creo que sea necesaria

## Qué respondió la IA y qué decidí

La IA advirtió que el PDF exige la carpeta `ia/` con `README.md`, `prompts/` y `planes/` (15% de la nota), así
que borrarla costaba puntos. Decidí:

- Specs en `specs/`, en la raíz, que es donde las buscan las skills `/spec` y `/spec-impl`.
- El plan inicial pasó a ser `specs/00-analisis-y-decisiones.md`, con el formato de spec.
- `ia/planes/README.md` apunta a `specs/` para no duplicar contenido.
- `ia/prompts/` queda como registro breve de los comandos `/spec` y de mis respuestas a sus preguntas.
