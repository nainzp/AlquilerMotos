-- migrate:up
-- T014 · Extensiones, esquemas, dominios y tipos enumerados
-- Fuente: SRS v1.3, sección 6.3. Copiado literal salvo los ajustes marcados con «D-n» (data-model.md §2).

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;   -- restricciones de exclusión por vigencia

CREATE SCHEMA IF NOT EXISTS alquiler;
CREATE SCHEMA IF NOT EXISTS auditoria;
SET search_path TO alquiler, public;

-- La base trabaja en UTC; la API convierte a America/Bogota.
-- ALTER DATABASE alquiler_motos SET timezone TO 'UTC';   -- reemplazar por el nombre real de la BD

-- ---------------------------------------------------------------------
-- Dominios y tipos
-- ---------------------------------------------------------------------
CREATE DOMAIN monto       AS NUMERIC(14,2) CHECK (VALUE >= 0);
CREATE DOMAIN monto_signo AS NUMERIC(14,2);
CREATE DOMAIN porcentaje  AS NUMERIC(5,2)  CHECK (VALUE >= 0 AND VALUE <= 100);
CREATE DOMAIN telefono    AS VARCHAR(10)   CHECK (VALUE ~ '^[0-9]{7,10}$');

CREATE TYPE rol_usuario          AS ENUM ('administrador','secretaria','jefe_playa','planillero','motorista','vendedor','dueno');
CREATE TYPE cargo_empleado       AS ENUM ('jefe_playa','planillero','motorista','vendedor');
CREATE TYPE estado_jornada       AS ENUM ('abierta','en_cierre','revisada','conciliada','cerrada');
CREATE TYPE estado_moto_jornada  AS ENUM ('disponible','en_agua','tanqueando','mantenimiento','fuera_servicio');
CREATE TYPE estado_servicio      AS ENUM ('vendido','pagado','en_agua','finalizado','liquidado','anulado');
CREATE TYPE concepto_pago        AS ENUM ('plan','exceso','ajuste','dron');
CREATE TYPE estado_novedad       AS ENUM ('reportada','aprobada','rechazada');
CREATE TYPE etapa_firma          AS ENUM ('revision_jefe','conciliacion','aprobacion');
CREATE TYPE tipo_beneficiario    AS ENUM ('empresa','diferencia_gasolina','costos_operacion','dueno','motorista','planillero','operador_dron','fondo_mantenimiento');
CREATE TYPE estado_transferencia AS ENUM ('pendiente','transferido','retenido','no_aplica');
CREATE TYPE tipo_archivo         AS ENUM ('foto_novedad','recibo_tanqueo','comprobante_pago','soporte_gasto','soporte_caja','soporte_transferencia','pdf_cierre','pdf_dueno');
CREATE TYPE resultado_sync       AS ENUM ('aplicada','duplicada','conflicto','rechazada');

-- D-9: origen de las horas de salida y llegada (RNF-23)
CREATE TYPE origen_hora          AS ENUM ('servidor','dispositivo','revision');

RESET search_path;

-- migrate:down
