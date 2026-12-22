#!/usr/bin/env bash
# T177 · Respaldo diario cifrado de PostgreSQL para Malibú Sky (RNF-15).
# Genera un volcado binario (`pg_dump -Fc`), lo cifra con AES-256-CBC (PBKDF2), calcula su SHA-256,
# opcionalmente lo sube a un bucket S3-compatible y actualiza la métrica de Prometheus textfile.
#
# Variables requeridas:
#   DATABASE_URL_MIGRACIONES -> URL PostgreSQL con permiso de lectura completa
#   RESPALDO_CLAVE_CIFRADO   -> frase secreta de cifrado (mínimo 24 caracteres)
# Variables opcionales:
#   RESPALDO_DIR             -> directorio local temporal/retención (defecto: /var/backups/malibu-sky)
#   RESPALDO_RETENCION_DIAS  -> días de retención local (defecto: 30)
#   RESPALDO_S3_BUCKET       -> bucket destino (si se omite, solo guarda local)
#   RESPALDO_S3_ENDPOINT     -> endpoint S3-compatible (R2, B2, SeaweedFS, Spaces, etc.)
#   PROMETHEUS_TEXTFILE_DIR  -> carpeta para exportar malibu_respaldo.prom

set -euo pipefail
umask 077

: "${DATABASE_URL_MIGRACIONES:?Falta DATABASE_URL_MIGRACIONES}"
: "${RESPALDO_CLAVE_CIFRADO:?Falta RESPALDO_CLAVE_CIFRADO}"

if [ "${#RESPALDO_CLAVE_CIFRADO}" -lt 24 ]; then
  echo "Error: RESPALDO_CLAVE_CIFRADO debe tener al menos 24 caracteres." >&2
  exit 1
fi

DIR="${RESPALDO_DIR:-/var/backups/malibu-sky}"
RETENCION="${RESPALDO_RETENCION_DIAS:-30}"
MARCA="$(date -u +%Y%m%dT%H%M%SZ)"
BASE="malibu-sky_${MARCA}.dump"
ARCHIVO_ENC="${DIR}/${BASE}.enc"
ARCHIVO_SHA="${ARCHIVO_ENC}.sha256"

mkdir -p "${DIR}"

echo "[$(date -u +%FT%TZ)] Iniciando respaldo cifrado -> ${ARCHIVO_ENC}"
pg_dump --format=custom --no-owner --no-privileges --dbname="${DATABASE_URL_MIGRACIONES}" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:RESPALDO_CLAVE_CIFRADO -out "${ARCHIVO_ENC}"

sha256sum "${ARCHIVO_ENC}" > "${ARCHIVO_SHA}"
TAMANO="$(wc -c < "${ARCHIVO_ENC}")"
echo "[$(date -u +%FT%TZ)] Respaldo creado (${TAMANO} bytes)."

if [ -n "${RESPALDO_S3_BUCKET:-}" ]; then
  EXTRA_S3=()
  if [ -n "${RESPALDO_S3_ENDPOINT:-}" ]; then
    EXTRA_S3+=(--endpoint-url "${RESPALDO_S3_ENDPOINT}")
  fi
  DEST="s3://${RESPALDO_S3_BUCKET}/respaldos/$(date -u +%Y/%m)/"
  aws s3 cp "${EXTRA_S3[@]}" "${ARCHIVO_ENC}" "${DEST}" --only-show-errors
  aws s3 cp "${EXTRA_S3[@]}" "${ARCHIVO_SHA}" "${DEST}" --only-show-errors
  echo "[$(date -u +%FT%TZ)] Subido a ${DEST}"
fi

# Retención local
find "${DIR}" -maxdepth 1 -type f -name 'malibu-sky_*.dump.enc*' -mtime "+${RETENCION}" -delete

# Métrica Prometheus textfile collector (si está configurado)
if [ -n "${PROMETHEUS_TEXTFILE_DIR:-}" ] && [ -d "${PROMETHEUS_TEXTFILE_DIR}" ]; then
  AHORA_EPOCH="$(date +%s)"
  TMP_PROM="${PROMETHEUS_TEXTFILE_DIR}/malibu_respaldo.prom.$$"
  cat > "${TMP_PROM}" <<EOF
# HELP malibu_respaldo_ultimo_exito_timestamp_seconds Marca UNIX del último respaldo exitoso
# TYPE malibu_respaldo_ultimo_exito_timestamp_seconds gauge
malibu_respaldo_ultimo_exito_timestamp_seconds ${AHORA_EPOCH}
# HELP malibu_respaldo_tamano_bytes Tamaño en bytes del último respaldo cifrado
# TYPE malibu_respaldo_tamano_bytes gauge
malibu_respaldo_tamano_bytes ${TAMANO}
EOF
  mv "${TMP_PROM}" "${PROMETHEUS_TEXTFILE_DIR}/malibu_respaldo.prom"
fi

echo "[$(date -u +%FT%TZ)] Respaldo completado sin errores."
