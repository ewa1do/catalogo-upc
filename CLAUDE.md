# CLAUDE.md

Prueba técnica "Catálogo de Productos UPC" (Gobierno de El Salvador, Desarrollador Fullstack).
**Entrega: hoy, 10:00 p. m. hora de El Salvador (UTC-6)**, enlace a un repositorio público. Los commits
posteriores no cuentan.

Antes de hacer cualquier cosa, lee `ia/planes/01-analisis-y-plan.md`: tiene el análisis del PDF, las trampas de
seguridad y de datos, el modelo físico, los endpoints y el orden de commits. El enunciado original (PDF) está
en el paquete del candidato, fuera del repositorio: `~/Downloads/paquete_candidato/PruebaTecnica_Productos_UPC.pdf`.

## Estructura

- `api/`: NestJS 11 (Jest), puerto 3000.
- `web/`: Next.js 16 (App Router, Tailwind), puerto 3001. Lee `web/AGENTS.md` antes de escribir código de Next.
- `docker-compose.yml`: PostgreSQL 16 entregado por el evaluador (`prueba-upc-db`, puerto 5432).
- `data/productos.csv`: fuente de la carga inicial. No modificarlo.
- `ia/`: documentación obligatoria del uso de IA (se evalúa con el 15% de la nota).

## Reglas de trabajo

- **Stack obligatorio**: NestJS + Next.js + PostgreSQL. Fuera de eso, la prueba no se evalúa.
- **Commits incrementales** con Conventional Commits en español (el historial vale el 15%). Un commit por paso
  lógico, nunca todo junto. Termina cada mensaje con la línea `Co-Authored-By` de Claude.
- **Carpeta `ia/`**: cada prompt relevante del candidato va a `ia/prompts/NN-tema.md` (textual, sin corregir), y
  cada plan nuevo a `ia/planes/`. Actualiza la tabla "Qué acepté, qué modifiqué y qué descarté" de
  `ia/README.md` cuando el candidato acepte, cambie o rechace algo.
- **Desviaciones del PDF**: cada vez que no se implemente algo tal como lo pide el PDF, anótalo en la sección
  "Supuestos y decisiones" del `README.md` con el qué, el riesgo y la alternativa.
- El `.env` **se versiona** (lo pide el PDF para que el evaluador levante sin configurar nada).
- El candidato tiene que defender el código en vivo y hacer un cambio en vivo: preferir código simple y legible
  sobre abstracciones ingeniosas.
- Prioridad: HU-01 a HU-04 completas antes de tocar los extras (HU-E1 a HU-E3).

## Comandos

```bash
docker compose up -d                 # PostgreSQL
cd api && npm run start:dev          # API en :3000
cd web && npm run dev                # Front en :3001
```
