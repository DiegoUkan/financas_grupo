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

# Entrada do MCP: um arquivo só, sem dependências.
FROM node:24-alpine AS mcp
ARG APPWRITE_ENDPOINT
ARG APPWRITE_PROJETO
ENV APPWRITE_ENDPOINT=$APPWRITE_ENDPOINT APPWRITE_PROJETO=$APPWRITE_PROJETO
COPY servidor/mcp.mjs /mcp.mjs
USER node
CMD ["node", "/mcp.mjs"]

FROM caddy:2-alpine AS site
COPY servidor/Caddyfile /etc/caddy/Caddyfile
COPY --from=montar /app/dist /site
