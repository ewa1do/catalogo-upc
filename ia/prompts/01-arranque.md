# Prompt 01: arranque

**Herramienta:** Claude Code (Claude Opus 5.5)

## Prompt

> esta es la prueba tecnica, creemos un proyecto nuevo dentro esta carpeta para aplicar, me avisas cuando lo
> tengas listo para moverme hasta ese directorio, lee detendamente el .pdf primero

(Con las rutas del paquete: `data/`, `docker-compose.yml`, `PruebaTecnica_Productos_UPC.pdf`, `README.md`.)

## Qué hizo la IA

1. Leyó el PDF completo (11 páginas), el `README.md`, el `docker-compose.yml` y el `.env.example`.
2. Analizó `data/productos.csv` con un script de Python: Ids duplicados, UPC duplicados, UPC que no tienen
   12 dígitos, dígito verificador UPC-A, campos vacíos, fechas que no son ISO, subcategorías que no pertenecen a
   su categoría y filas con un número de columnas incorrecto.
3. Creó el repositorio `catalogo-upc/` con commits separados: archivos entregados, API (NestJS) y Front (Next.js).
4. Levantó PostgreSQL con el `docker-compose.yml` entregado y verificó que quedara `healthy`.
5. Escribió el plan `planes/01-analisis-y-plan.md` (hoy `specs/00-analisis-y-decisiones.md`).

## Extracto relevante

La IA señaló que la prueba contiene requisitos que se contradicen con buenas prácticas de seguridad (el
`JWT_SECRET` enviado por el Front, contraseñas legibles desde la BD, borrado por GET, errores técnicos expuestos,
UPC numérico que pierde ceros a la izquierda) y propuso cumplir la funcionalidad sin abrir esos riesgos,
documentando cada desviación.
