#!/usr/bin/env bash
# T177 · Restauración verificada de un respaldo cifrado de Malibú Sky (simulacro mensual / DR).
# Descifra, comprueba SHA-256, restaura con `pg_restore` sobre la base destino y verifica la
# identidad contable RN-09 en las liquidaciones definitivas restauradas.
#
# Uso:
#   RESPALDO_CLAVE_CIFRADO=... DATABASE_URL_DESTINO=... ./infra/respaldo/restaurar.sh <archivo.dump.enc>

set -euo pipefail
umask 077

ARCHIVO_ENC="${1:?Indique la ruta al archivo .dump.enc}"
: "${DATABASE_URL_DESTINO:?Falta DATABASE_URL_DESTINO (use una base vacía o de pruebas)}"
: "${RESPALDO_CLAVE_CIFRADO:?Falta RESPALDO_CLAVE_CIFRADO}"

if [ ! -f "${ARCHIVO_ENC}" ]; then
  echo "Error: no existe ${ARCHIVO_ENC}" >&2
  exit 1
fi

if [ -f "${ARCHIVO_ENC}.sha256" ]; then
  echo "Verificando huella SHA-256..."
  sha256sum -c "${ARCHIVO_ENC}.sha256"
fi

TMP_DUMP="$(mktemp /tmp/malibu-restore-XXXXXX.dump)"
trap 'rm -f "${TMP_DUMP}"' EXIT

echo "Descifrando respaldo..."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "${ARCHIVO_ENC}" \
  -pass env:RESPALDO_CLAVE_CIFRADO -out "${TMP_DUMP}"

echo "Restaurando en base destino..."
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error \
  --dbname="${DATABASE_URL_DESTINO}" "${TMP_DUMP}"

echo "Verificando integridad financiera (RN-09) y conteos..."
psql "${DATABASE_URL_DESTINO}" -v ON_ERROR_STOP=1 <<'SQL'
SELECT
  (SELECT count(*) FROM alquiler.jornada) AS jornadas,
  (SELECT count(*) FROM alquiler.servicio) AS servicios,
  (SELECT count(*) FROM alquiler.liquidacion_moto WHERE vigente) AS liquidaciones_moto,
  (SELECT count(*) FROM auditoria.registro) AS registros_auditoria;

-- Verifica identidad de cuadre por moto en liquidaciones definitivas (RN-09):
-- valor_venta = ingreso_empresa + gasolina + otros_playa + planillera + almuerzo + motorista + ingreso_dueno
DO $$
DECLARE
  v_descuadres INTEGER;
BEGIN
  SELECT count(*) INTO v_descuadres
    FROM alquiler.liquidacion_moto
   WHERE valor_venta <> (ingreso_empresa + gasolina + otros_playa + planillera + almuerzo + motorista + ingreso_dueno);
  IF v_descuadres > 0 THEN
    RAISE EXCEPTION 'ALERTA: % fila(s) en liquidacion_moto no cumplen la identidad RN-09', v_descuadres;
  END IF;
END $$;
SQL

echo "Restauración e integridad RN-09 verificadas correctamente."
