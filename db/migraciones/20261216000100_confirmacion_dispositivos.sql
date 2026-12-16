-- migrate:up
-- RF-042: todos los dispositivos que operaron la jornada reportan 0 pendientes, o el jefe de playa lo
-- confirma de forma explícita. El SRS no tiene dónde guardar esa confirmación: una fila por jornada y
-- dispositivo, con el número de pendientes que se aceptó y el motivo. Si después el dispositivo reporta
-- más pendientes que los confirmados, la confirmación deja de cubrirlos. Los cambios quedan auditados.
SET search_path TO alquiler, public;

CREATE TABLE dispositivo_confirmacion (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id      UUID NOT NULL REFERENCES jornada(id),
  dispositivo_id  UUID NOT NULL REFERENCES dispositivo(id),
  pendientes      INTEGER NOT NULL CHECK (pendientes > 0),
  motivo          VARCHAR(500) NOT NULL CHECK (length(motivo) >= 15),
  confirmado_por  UUID NOT NULL REFERENCES usuario(id),
  confirmado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_dispositivo_confirmacion UNIQUE (jornada_id, dispositivo_id)
);

CREATE TRIGGER trg_dispositivo_confirmacion_auditar
  AFTER INSERT OR UPDATE OR DELETE ON dispositivo_confirmacion
  FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar();
CREATE TRIGGER trg_dispositivo_confirmacion_bloqueo
  BEFORE INSERT OR UPDATE OR DELETE ON dispositivo_confirmacion
  FOR EACH ROW EXECUTE FUNCTION fn_bloquear_jornada_cerrada();

GRANT SELECT, INSERT, UPDATE ON dispositivo_confirmacion TO app_runtime;
GRANT SELECT ON dispositivo_confirmacion TO app_reportes;

-- «¿Tuvo este usuario una sesión en este dispositivo?» (POST /sync).
CREATE INDEX ix_sesion_dispositivo_usuario ON sesion (dispositivo_id, usuario_id);

RESET search_path;

-- migrate:down
DROP INDEX IF EXISTS alquiler.ix_sesion_dispositivo_usuario;
DROP TABLE IF EXISTS alquiler.dispositivo_confirmacion;
