# Catálogo de Productos UPC

Aplicación full-stack para administrar un catálogo de productos identificados por código UPC: carga inicial
desde CSV a PostgreSQL, API REST en NestJS y Front en Next.js con autenticación JWT y roles.

> En construcción. Esta guía se completa a medida que avanza la implementación.

## Requisitos

- Node.js 20 LTS o 22 LTS y npm
- Docker Desktop (o Docker Engine + Compose v2)
- Puertos libres: 5432, 3000 y 3001

## Levantar el proyecto

```bash
# 1. Base de datos
docker compose up -d
docker compose ps          # "db" debe aparecer como (healthy)

# 2. API (http://localhost:3000)
cd api && npm install && npm run start:dev

# 3. Front (http://localhost:3001)
cd web && npm install && npm run dev
```

## Carga inicial

_Pendiente._

## Credenciales de prueba

| Usuario | Contraseña | Rol |
|---|---|---|
| admin@prueba.local | Admin123! | admin |
| manager@prueba.local | Manager123! | manager |

## Supuestos y decisiones

_Pendiente._ Ver el análisis en [`ia/planes/01-analisis-y-plan.md`](ia/planes/01-analisis-y-plan.md).

## Uso de IA

Documentado en [`ia/`](ia/README.md).
