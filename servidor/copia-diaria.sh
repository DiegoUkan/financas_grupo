#!/usr/bin/env bash
# Cópia de segurança do Appwrite: banco de dados e arquivo .env. Rodar no servidor, uma vez por dia.
# Uso: ./copia-diaria.sh /pasta/do/appwrite /pasta/das/copias
# Agendar às 3h (crontab -e):  0 3 * * * /caminho/copia-diaria.sh /root/appwrite /mnt/copias >> /var/log/copia-financas.log 2>&1
set -euo pipefail
APPWRITE="${1:?Informe a pasta do Appwrite}"; DESTINO="${2:?Informe a pasta das copias}"; DIAS=30
BANCO="${BANCO:-appwrite-mariadb}"; hoje="$(date +%F)"; umask 077
mkdir -p "$DESTINO"

# O .env guarda a chave que abre as colunas cifradas. Sem ele, a cópia do banco não serve inteira.
cp "$APPWRITE/.env" "$DESTINO/appwrite-$hoje.env"

parcial="$DESTINO/.banco-$hoje.parcial"
trap 'rm -f "$parcial"' EXIT
docker exec "$BANCO" sh -c 'exec mariadb-dump --all-databases --single-transaction --quick --routines -uroot -p"$MYSQL_ROOT_PASSWORD"' | gzip > "$parcial"
gzip -t "$parcial"
[ "$(stat -c %s "$parcial")" -gt 20000 ] || { echo "$(date) ERRO: a copia ficou pequena demais"; exit 1; }
mv "$parcial" "$DESTINO/banco-$hoje.sql.gz"

# Só apaga as antigas depois que a de hoje deu certo.
find "$DESTINO" -maxdepth 1 -type f \( -name 'banco-*.sql.gz' -o -name 'appwrite-*.env' \) -mtime +"$DIAS" -delete
echo "$(date) ok: banco-$hoje.sql.gz ($(du -h "$DESTINO/banco-$hoje.sql.gz" | cut -f1))"
