-- migrate:up
-- T131 · RF-043: si cambia un dato después de una firma del cierre, las firmas de la versión en curso
-- quedan sin efecto y la jornada vuelve a «en_cierre» con `version` + 1 (D-1), para que la oficina lo
-- detecte. Lo garantiza la base de datos, igual que el bloqueo de la jornada cerrada (RF-044).
--
-- Alcance (decisión de la fase 7):
-- * Datos de la operación (servicios, pagos, dron, tanqueos, compras, gastos, novedades, ahorro de los
--   motoristas, precio real y planillera): invalidan en «revisada» y en «conciliada».
-- * Datos de la caja (arqueo y novedades de descuadre): son el material de la conciliación de la
--   secretaria, que llega después de la revisión del jefe; solo invalidan en «conciliada».
-- * La firma del motorista (columnas de firma de jornada_motorista) y el estado de la moto en la
--   jornada no cambian el resumen firmado: no invalidan.
-- * La aprobación pasa los servicios a «liquidado» con la jornada «conciliada»: marca la transacción
--   con app.aprobando_cierre = 'on' para no invalidar su propia cadena.
SET search_path TO alquiler, public;

CREATE OR REPLACE FUNCTION alquiler.fn_invalidar_firmas_jornada(p_jornada UUID, p_solo_conciliada BOOLEAN)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_estado  alquiler.estado_jornada;
  v_version SMALLINT;
BEGIN
  IF coalesce(current_setting('app.aprobando_cierre', true), '') = 'on' THEN
    RETURN;
  END IF;
  SELECT estado, version_liquidacion INTO v_estado, v_version
  FROM alquiler.jornada WHERE id = p_jornada;
  IF v_estado IS NULL OR v_estado NOT IN ('revisada', 'conciliada') THEN
    RETURN;
  END IF;
  IF p_solo_conciliada AND v_estado <> 'conciliada' THEN
    RETURN;
  END IF;
  UPDATE alquiler.firma_jornada
     SET vigente = false,
         invalidada_en = now(),
         invalidada_motivo = 'Cambio de datos posterior a la firma'
   WHERE jornada_id = p_jornada
     AND version_liquidacion = v_version + 1
     AND vigente;
  UPDATE alquiler.jornada
     SET estado = 'en_cierre', version = version + 1
   WHERE id = p_jornada;
END $$;

-- Tablas de la operación con jornada_id.
CREATE OR REPLACE FUNCTION alquiler.fn_cambio_tras_firma() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_caja BOOLEAN := false;
BEGIN
  -- PL/pgSQL no corta la evaluación de AND: NEW.ahorro_voluntario solo se lee en jornada_motorista.
  IF TG_TABLE_NAME = 'jornada_motorista' AND TG_OP = 'UPDATE' THEN
    IF NEW.ahorro_voluntario IS NOT DISTINCT FROM OLD.ahorro_voluntario THEN
      RETURN NULL;                                 -- solo cambió la firma del motorista
    END IF;
  END IF;
  IF TG_TABLE_NAME IN ('cierre_caja', 'cierre_caja_medio') THEN
    v_caja := true;
  ELSIF TG_TABLE_NAME = 'novedad' THEN
    v_caja := EXISTS (SELECT 1 FROM alquiler.tipo_novedad t
                      WHERE t.id = NEW.tipo_novedad_id AND t.codigo = 'descuadre');
  END IF;
  PERFORM alquiler.fn_invalidar_firmas_jornada(NEW.jornada_id, v_caja);
  RETURN NULL;
END $$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['servicio','pago','registro_dron','tanqueo','compra_gasolina','gasto',
      'novedad','jornada_motorista','cierre_caja','cierre_caja_medio']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_tras_firma AFTER INSERT OR UPDATE ON alquiler.%1$I
                    FOR EACH ROW EXECUTE FUNCTION alquiler.fn_cambio_tras_firma()', t);
  END LOOP;
END $$;

-- La jornada misma: el precio real del galón y la planillera entran en la liquidación.
CREATE OR REPLACE FUNCTION alquiler.fn_jornada_cambio_tras_firma() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.precio_real_galon IS DISTINCT FROM OLD.precio_real_galon
     OR NEW.planillero_id IS DISTINCT FROM OLD.planillero_id THEN
    PERFORM alquiler.fn_invalidar_firmas_jornada(NEW.id, false);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_jornada_tras_firma AFTER UPDATE OF precio_real_galon, planillero_id
  ON alquiler.jornada FOR EACH ROW EXECUTE FUNCTION alquiler.fn_jornada_cambio_tras_firma();

RESET search_path;

-- migrate:down
DROP TRIGGER IF EXISTS trg_jornada_tras_firma ON alquiler.jornada;
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['servicio','pago','registro_dron','tanqueo','compra_gasolina','gasto',
      'novedad','jornada_motorista','cierre_caja','cierre_caja_medio']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%1$s_tras_firma ON alquiler.%1$I', t);
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS alquiler.fn_jornada_cambio_tras_firma();
DROP FUNCTION IF EXISTS alquiler.fn_cambio_tras_firma();
DROP FUNCTION IF EXISTS alquiler.fn_invalidar_firmas_jornada(UUID, BOOLEAN);
