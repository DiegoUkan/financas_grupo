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

FROM caddy:2-alpine AS caddy

# Um contêiner só: o CasaOS não deixa dois contêineres do mesmo app se acharem pelo nome.
FROM node:24-alpine
ARG APPWRITE_ENDPOINT
ARG APPWRITE_PROJETO
ENV APPWRITE_ENDPOINT=$APPWRITE_ENDPOINT APPWRITE_PROJETO=$APPWRITE_PROJETO XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY servidor/Caddyfile /etc/caddy/Caddyfile
COPY servidor/iniciar.mjs servidor/mcp.mjs /servidor/
COPY --from=montar /app/dist /site
CMD ["node", "/servidor/iniciar.mjs"]
