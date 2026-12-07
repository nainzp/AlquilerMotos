-- migrate:up
-- T018 · Triggers de auditoría, bloqueo e integridad
-- Fuente: SRS v1.3, sección 6.4. Copiado literal salvo los ajustes marcados con «D-n» (data-model.md §2).
SET search_path TO alquiler, public;

-- La API fija el contexto al inicio de cada transacción:
--   SELECT set_config('app.usuario_id', :usuario, true),
--          set_config('app.dispositivo_id', :dispositivo, true),
--          set_config('app.ip', :ip, true),
--          set_config('app.motivo', :motivo, true);

-- 1) Auditoría genérica ------------------------------------------------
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

-- 2) Bloqueo de jornada cerrada y prohibición de borrado ---------------
CREATE OR REPLACE FUNCTION alquiler.fn_bloquear_jornada_cerrada() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_estado alquiler.estado_jornada;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Borrado físico no permitido en %: use anulación', TG_TABLE_NAME
      USING ERRCODE = 'P0002';
  END IF;
  SELECT estado INTO v_estado FROM alquiler.jornada WHERE id = NEW.jornada_id;
  IF v_estado = 'cerrada' THEN
    RAISE EXCEPTION 'La jornada % está cerrada: use la reapertura auditada', NEW.jornada_id
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- 3) Liquidación definitiva inmutable (solo se registran transferencias)
CREATE OR REPLACE FUNCTION alquiler.fn_liquidacion_inmutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las liquidaciones no se borran' USING ERRCODE = 'P0002';
  END IF;
  IF TG_TABLE_NAME = 'liquidacion_moto' THEN
    IF (to_jsonb(NEW) - 'vigente') <> (to_jsonb(OLD) - 'vigente') THEN
      RAISE EXCEPTION 'La liquidación por moto es inmutable' USING ERRCODE = 'P0003';
    END IF;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['vigente','estado_transferencia','referencia','transferido_por',
                              'transferido_en','comprobante_id','motivo_retencion'])
       <> (to_jsonb(OLD) - ARRAY['vigente','estado_transferencia','referencia','transferido_por',
                                 'transferido_en','comprobante_id','motivo_retencion']) THEN
      RAISE EXCEPTION 'Solo se pueden registrar datos de transferencia' USING ERRCODE = 'P0003';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- 4) Gasto con moto cuando el tipo entra en la liquidación -------------
CREATE OR REPLACE FUNCTION alquiler.fn_validar_gasto() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.moto_id IS NULL AND EXISTS (
       SELECT 1 FROM alquiler.tipo_gasto t
       WHERE t.id = NEW.tipo_gasto_id AND t.columna_liquidacion IS NOT NULL) THEN
    RAISE EXCEPTION 'El tipo de gasto exige moto' USING ERRCODE = 'P0004';
  END IF;
  RETURN NEW;
END $$;

-- 5) Tanqueo dentro de la capacidad del tanque -------------------------
CREATE OR REPLACE FUNCTION alquiler.fn_validar_tanqueo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.galones > (SELECT capacidad_tanque_gal FROM alquiler.moto WHERE id = NEW.moto_id) THEN
    RAISE EXCEPTION 'Los galones superan la capacidad del tanque' USING ERRCODE = 'P0005';
  END IF;
  RETURN NEW;
END $$;

-- 6) Marca de actualización --------------------------------------------
CREATE OR REPLACE FUNCTION alquiler.fn_tocar_actualizado() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END $$;

-- Asignación de triggers -------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  -- Auditoría en todas las tablas de negocio
  FOREACH t IN ARRAY ARRAY['usuario','dueno','empleado','moto','medio_pago','tipo_gasto','tipo_novedad',
      'parametro','plan_tarifa','tramo_pago_planillera','jornada','jornada_moto','servicio','pago',
      'registro_dron','tanqueo','compra_gasolina','gasto','novedad','novedad_archivo','cierre_caja',
      'cierre_caja_medio','firma_jornada','liquidacion_moto','liquidacion_beneficiario','jornada_motorista',
      'jornada_reapertura']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_auditar AFTER INSERT OR UPDATE OR DELETE ON alquiler.%1$I
                    FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar()', t);
  END LOOP;

  -- Bloqueo por jornada cerrada en tablas transaccionales
  FOREACH t IN ARRAY ARRAY['jornada_moto','servicio','pago','registro_dron','tanqueo','compra_gasolina',
      'gasto','novedad','cierre_caja','cierre_caja_medio','jornada_motorista',
      'firma_jornada']   -- D-3: una jornada cerrada no acepta firmas (RF-044)
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_bloqueo BEFORE INSERT OR UPDATE OR DELETE ON alquiler.%1$I
                    FOR EACH ROW EXECUTE FUNCTION alquiler.fn_bloquear_jornada_cerrada()', t);
  END LOOP;

  -- actualizado_en
  FOREACH t IN ARRAY ARRAY['usuario','dueno','empleado','moto','jornada','jornada_moto','servicio','cierre_caja',
      'jornada_motorista']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_actualizado BEFORE UPDATE ON alquiler.%1$I
                    FOR EACH ROW EXECUTE FUNCTION alquiler.fn_tocar_actualizado()', t);
  END LOOP;
END $$;

CREATE TRIGGER trg_liq_moto_inmutable BEFORE UPDATE OR DELETE ON alquiler.liquidacion_moto
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_liquidacion_inmutable();
CREATE TRIGGER trg_liq_benef_inmutable BEFORE UPDATE OR DELETE ON alquiler.liquidacion_beneficiario
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_liquidacion_inmutable();
CREATE TRIGGER trg_gasto_validar BEFORE INSERT OR UPDATE ON alquiler.gasto
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_validar_gasto();
CREATE TRIGGER trg_tanqueo_validar BEFORE INSERT OR UPDATE ON alquiler.tanqueo
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_validar_tanqueo();

-- D-3: novedad_archivo no tiene jornada_id; se toma de la novedad y se aplica la misma regla (RF-044).
CREATE OR REPLACE FUNCTION alquiler.fn_bloquear_novedad_archivo() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_estado alquiler.estado_jornada;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Borrado físico no permitido en %: use anulación', TG_TABLE_NAME
      USING ERRCODE = 'P0002';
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

CREATE TRIGGER trg_novedad_archivo_bloqueo BEFORE INSERT OR UPDATE OR DELETE ON alquiler.novedad_archivo
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_bloquear_novedad_archivo();

RESET search_path;

-- migrate:down
