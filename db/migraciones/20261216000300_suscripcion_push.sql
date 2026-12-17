-- migrate:up
-- D-11 · Suscripciones Web Push (SRS 9.5, prioridad Media): opcionales por usuario, para el jefe de playa y
-- la planillera. Una por `endpoint`; si el servicio de push responde 404 o 410 queda inactiva.
SET search_path TO alquiler, public;

CREATE TABLE suscripcion_push (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id      UUID NOT NULL REFERENCES usuario(id),
  dispositivo_id  UUID REFERENCES dispositivo(id),
  endpoint        TEXT NOT NULL UNIQUE,
  p256dh          TEXT NOT NULL,
  auth            TEXT NOT NULL,
  activa          BOOLEAN NOT NULL DEFAULT true,
  creada_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_envio_en TIMESTAMPTZ
);
CREATE INDEX ix_suscripcion_push_usuario ON suscripcion_push (usuario_id) WHERE activa;

RESET search_path;

-- Las claves de la suscripción no van a la bitácora, como las contraseñas y los PIN.
CREATE OR REPLACE FUNCTION auditoria.fn_auditar() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = alquiler, auditoria, public AS $$
DECLARE
  v_antes   JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'password_hash' - 'pin_hash' - 'p256dh' - 'auth' END;
  v_despues JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'password_hash' - 'pin_hash' - 'p256dh' - 'auth' END;
BEGIN
  IF TG_OP = 'UPDATE' AND v_antes = v_despues THEN
    RETURN NULL;                                    -- sin cambios reales
  END IF;
  INSERT INTO auditoria.registro (tabla, registro_id, accion, usuario_id, dispositivo_id, ip, motivo, antes, despues)
  VALUES (TG_TABLE_NAME,
          COALESCE(v_despues->>'id', v_antes->>'id'),
          left(TG_OP, 1),
          nullif(current_setting('app.usuario_id', true), '')::uuid,
          nullif(current_setting('app.dispositivo_id', true), '')::uuid,
          nullif(current_setting('app.ip', true), '')::inet,
          nullif(current_setting('app.motivo', true), ''),
          v_antes, v_despues);
  RETURN NULL;
END $$;

-- El registro de cada envío (`ultimo_envio_en`) no es un cambio que se audite.
CREATE TRIGGER trg_suscripcion_push_auditar
  AFTER INSERT OR DELETE OR UPDATE OF usuario_id, dispositivo_id, endpoint, activa
  ON alquiler.suscripcion_push
  FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar();

GRANT SELECT, INSERT, UPDATE ON alquiler.suscripcion_push TO app_runtime;
GRANT SELECT (id, usuario_id, dispositivo_id, activa, creada_en, ultimo_envio_en)
  ON alquiler.suscripcion_push TO app_reportes;

-- migrate:down
DROP TABLE IF EXISTS alquiler.suscripcion_push;
CREATE OR REPLACE FUNCTION auditoria.fn_auditar() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = alquiler, auditoria, public AS $$
DECLARE
  v_antes   JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'password_hash' - 'pin_hash' END;
  v_despues JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'password_hash' - 'pin_hash' END;
BEGIN
  IF TG_OP = 'UPDATE' AND v_antes = v_despues THEN
    RETURN NULL;                                    -- sin cambios reales
  END IF;
  INSERT INTO auditoria.registro (tabla, registro_id, accion, usuario_id, dispositivo_id, ip, motivo, antes, despues)
  VALUES (TG_TABLE_NAME,
          COALESCE(v_despues->>'id', v_antes->>'id'),
          left(TG_OP, 1),
          nullif(current_setting('app.usuario_id', true), '')::uuid,
          nullif(current_setting('app.dispositivo_id', true), '')::uuid,
          nullif(current_setting('app.ip', true), '')::inet,
          nullif(current_setting('app.motivo', true), ''),
          v_antes, v_despues);
  RETURN NULL;
END $$;
