# Monta o site e guarda só os arquivos prontos, servidos pelo Caddy. Rodar na raiz: docker build -f servidor/Dockerfile .
FROM node:24-alpine AS montar
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
# Endereço e projeto do Appwrite. São públicos: qualquer navegador que abre o site vê os dois.
ARG APPWRITE_ENDPOINT
ARG APPWRITE_PROJETO
RUN test -n "$APPWRITE_ENDPOINT" && test -n "$APPWRITE_PROJETO" && npm test && npm run build

FROM caddy:2-alpine
COPY servidor/Caddyfile /etc/caddy/Caddyfile
COPY --from=montar /app/dist /site
