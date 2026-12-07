# Imagen del Front (SPEC 05). La usa el servicio `web` del docker-compose.yml.
# Una sola etapa con next build y next start: no cambia next.config.ts (sin output: 'standalone').
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
# Copia el código y web/.env: NEXT_PUBLIC_API_URL queda fija al construir (la llama el navegador del evaluador).
COPY . .
RUN npm run build
ENV NODE_ENV=production
EXPOSE 3001
CMD ["npm", "start"]
