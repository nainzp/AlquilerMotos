-- migrate:up
-- Auditoría Ola 1 · Seguridad e integridad en base de datos:
-- 1) fn_bloquear_jornada_cerrada y fn_bloquear_novedad_archivo validan también OLD y prohíben mover
--    registros entre jornadas/novedades (cierra bypass de inmutabilidad RF-044).
-- 2) app_reportes deja de tener lectura sobre password_hash, pin_hash y alquiler.sesion.
-- 3) dispositivo.secreto_hash y sesion.motivo_revocacion para blindar POST /sync (SEG-01).
-- 4) firma_jornada.invalidada_motivo ampliada a VARCHAR(500) (evita 22001 al truncar a 500).
-- 5) Parámetros de privacidad (Ley 1581 de 2012) configurables desde backend.
SET search_path TO alquiler, public;

-- 1) Bloqueo estricto de jornada cerrada (valida OLD y NEW y prohíbe cambiar jornada_id) -----------
CREATE OR REPLACE FUNCTION alquiler.fn_bloquear_jornada_cerrada() RETURNS trigger
LANGUAGE plpgsql SET search_path = alquiler, public AS $$
DECLARE
  v_estado alquiler.estado_jornada;
  v_fijas  TEXT[] := ARRAY['cliente_nombre', 'cliente_telefono', 'actualizado_en', 'actualizado_por',
                           'valor_total'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Borrado físico no permitido en %: use anulación', TG_TABLE_NAME
      USING ERRCODE = 'P0002';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.jornada_id IS DISTINCT FROM OLD.jornada_id THEN
    RAISE EXCEPTION 'No se puede mover un registro de % a otra jornada', TG_TABLE_NAME
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    SELECT estado INTO v_estado FROM alquiler.jornada WHERE id = OLD.jornada_id;
    IF v_estado = 'cerrada' THEN
      IF TG_TABLE_NAME = 'servicio'
         AND to_jsonb(NEW) ->> 'cliente_nombre' IS NULL
         AND to_jsonb(NEW) ->> 'cliente_telefono' IS NULL
         AND (to_jsonb(NEW) - v_fijas) = (to_jsonb(OLD) - v_fijas) THEN
        RETURN NEW;                                  -- RNF-17: anonimización del cliente
      END IF;
      RAISE EXCEPTION 'La jornada % está cerrada: use la reapertura auditada', OLD.jornada_id
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  SELECT estado INTO v_estado FROM alquiler.jornada WHERE id = NEW.jornada_id;
  IF v_estado = 'cerrada' THEN
    RAISE EXCEPTION 'La jornada % está cerrada: use la reapertura auditada', NEW.jornada_id
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION alquiler.fn_bloquear_novedad_archivo() RETURNS trigger
LANGUAGE plpgsql SET search_path = alquiler, public AS $$
DECLARE
  v_estado alquiler.estado_jornada;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Borrado físico no permitido en %: use anulación', TG_TABLE_NAME
      USING ERRCODE = 'P0002';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.novedad_id IS DISTINCT FROM OLD.novedad_id THEN
    RAISE EXCEPTION 'No se puede reasignar un archivo de novedad a otra novedad'
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    SELECT j.estado INTO v_estado
    FROM alquiler.novedad n JOIN alquiler.jornada j ON j.id = n.jornada_id
    WHERE n.id = OLD.novedad_id;
    IF v_estado = 'cerrada' THEN
      RAISE EXCEPTION 'La jornada de la novedad % está cerrada: use la reapertura auditada', OLD.novedad_id
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  SELECT j.estado INTO v_estado
  FROM alquiler.novedad n JOIN alquiler.jornada j ON j.id = n.jornada_id
  WHERE n.id = NEW.novedad_id;
  IF v_estado = 'cerrada' THEN
    RAISE EXCEPTION 'La jornada de la novedad % está cerrada: use la reapertura auditada', NEW.novedad_id
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- 2) Mínimo privilegio en app_reportes (sin hashes de contraseñas, PIN ni tokens de sesión) --------
REVOKE SELECT ON alquiler.usuario, alquiler.sesion FROM app_reportes;
GRANT SELECT (id, usuario, nombre_completo, rol, email, telefono, activo, ultimo_acceso,
              debe_cambiar_clave, creado_en, actualizado_en)
  ON alquiler.usuario TO app_reportes;

-- 3) Secreto de dispositivo y motivo de revocación de sesión (SEG-01) ------------------------------
ALTER TABLE alquiler.dispositivo
  ADD COLUMN IF NOT EXISTS secreto_hash CHAR(64);

ALTER TABLE alquiler.sesion
  ADD COLUMN IF NOT EXISTS motivo_revocacion VARCHAR(40);

-- 4) Ampliar invalidada_motivo en firma_jornada a VARCHAR(500) -------------------------------------
ALTER TABLE alquiler.firma_jornada
  ALTER COLUMN invalidada_motivo TYPE VARCHAR(500);

-- 5) Parámetros de privacidad (Ley 1581 de 2012) para bases existentes -----------------------------
INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde)
SELECT v.clave, v.valor::jsonb, v.descripcion, DATE '2026-12-07'
FROM (VALUES
  ('privacidad.razon_social', '"Malibú Sky"', 'Razón social del responsable del tratamiento (Ley 1581 de 2012)'),
  ('privacidad.nit', '""', 'NIT del responsable del tratamiento (Ley 1581 de 2012)'),
  ('privacidad.contacto', '""', 'Correo o canal de contacto para solicitudes de datos personales (Ley 1581 de 2012)')
) AS v(clave, valor, descripcion)
WHERE EXISTS (SELECT 1 FROM alquiler.parametro)
  AND NOT EXISTS (SELECT 1 FROM alquiler.parametro p WHERE p.clave = v.clave);

RESET search_path;

-- migrate:down
SET search_path TO alquiler, public;

DELETE FROM alquiler.parametro
 WHERE clave IN ('privacidad.razon_social', 'privacidad.nit', 'privacidad.contacto');

ALTER TABLE alquiler.firma_jornada
  ALTER COLUMN invalidada_motivo TYPE VARCHAR(300) USING left(invalidada_motivo, 300);

ALTER TABLE alquiler.sesion DROP COLUMN IF EXISTS motivo_revocacion;
ALTER TABLE alquiler.dispositivo DROP COLUMN IF EXISTS secreto_hash;

GRANT SELECT ON alquiler.usuario, alquiler.sesion TO app_reportes;

RESET search_path;
