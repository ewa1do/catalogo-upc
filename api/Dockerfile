# Imagen de la API (SPEC 05). La usan los servicios `seed` y `api` del docker-compose.yml.

# Etapa 1: compila TypeScript a dist/ con todas las dependencias (incluidas las de desarrollo).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Etapa 2: solo dependencias de producción y el código compilado.
# Alpine trae wget (busybox), que usa el healthcheck de docker-compose contra /health.
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "dist/main"]
