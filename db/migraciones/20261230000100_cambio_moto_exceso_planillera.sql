-- migrate:up
-- Ajustes pedidos por el cliente (30-dic-2026).
--
-- 1) Cambio de moto con el servicio en el agua: `servicio_cambio_moto` guarda qué moto salió, cuál la reemplazó,
--    cuándo y por qué. `servicio.moto_id` pasa a la moto que termina, y con ella va toda la venta. El motivo sale
--    de un catálogo editable, `motivo_cambio_moto`; `a_mantenimiento` propone dejar en mantenimiento la que vuelve.
-- 2) Exceso sin cobro: los minutos pasan de `minutos_exceso` a `minutos_exonerados`, con el motivo y quién lo
--    decidió. Así no entran en la venta, la liquidación ni el pago de la planillera.
-- 3) Planillera: $35.000 por las tres primeras horas del día, sumando los minutos de todas las motos, y $15.000
--    por cada hora siguiente, proporcional. Rige desde el primer día sin jornada: las que ya se abrieron tienen
--    sus reglas en `parametros_snapshot` y terminan con ellas.
SET search_path TO alquiler, public;

-- 1) Cambio de moto ---------------------------------------------------------------------------------
CREATE TABLE alquiler.motivo_cambio_moto (
  id              SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo          VARCHAR(20) NOT NULL UNIQUE,
  nombre          VARCHAR(60) NOT NULL,
  a_mantenimiento BOOLEAN NOT NULL DEFAULT false,
  activo          BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE alquiler.servicio_cambio_moto (
  id                 UUID PRIMARY KEY,                      -- UUID generado por el dispositivo
  servicio_id        UUID NOT NULL REFERENCES alquiler.servicio (id),
  jornada_id         UUID NOT NULL REFERENCES alquiler.jornada (id),
  moto_anterior_id   UUID NOT NULL REFERENCES alquiler.moto (id),
  moto_nueva_id      UUID NOT NULL REFERENCES alquiler.moto (id),
  motivo_id          SMALLINT NOT NULL REFERENCES alquiler.motivo_cambio_moto (id),
  nota               VARCHAR(300),
  cambiado_en        TIMESTAMPTZ NOT NULL,
  origen             alquiler.origen_hora NOT NULL,
  dispositivo_id     UUID REFERENCES alquiler.dispositivo (id),
  registrado_por     UUID NOT NULL REFERENCES alquiler.usuario (id),
  registrado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_cambio_moto_distintas CHECK (moto_anterior_id <> moto_nueva_id)
);
CREATE INDEX ix_cambio_moto_servicio ON alquiler.servicio_cambio_moto (servicio_id, cambiado_en);
CREATE INDEX ix_cambio_moto_jornada ON alquiler.servicio_cambio_moto (jornada_id);

CREATE TRIGGER trg_motivo_cambio_moto_auditar AFTER INSERT OR UPDATE OR DELETE ON alquiler.motivo_cambio_moto
  FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar();
CREATE TRIGGER trg_servicio_cambio_moto_auditar AFTER INSERT OR UPDATE OR DELETE ON alquiler.servicio_cambio_moto
  FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar();
CREATE TRIGGER trg_servicio_cambio_moto_bloqueo BEFORE INSERT OR UPDATE OR DELETE ON alquiler.servicio_cambio_moto
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_bloquear_jornada_cerrada();

GRANT SELECT, INSERT, UPDATE ON alquiler.motivo_cambio_moto TO app_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA alquiler TO app_runtime;
-- El historial no se corrige ni se borra: otro cambio es otra fila.
GRANT SELECT, INSERT ON alquiler.servicio_cambio_moto TO app_runtime;
GRANT SELECT ON alquiler.motivo_cambio_moto, alquiler.servicio_cambio_moto TO app_reportes;

-- En las bases que ya tienen los datos iniciales (en una base nueva los cargan las semillas).
INSERT INTO alquiler.motivo_cambio_moto (codigo, nombre, a_mantenimiento)
SELECT v.codigo, v.nombre, v.a_mantenimiento
  FROM (VALUES ('falla_mecanica', 'FALLA MECÁNICA', true), ('otra', 'OTRA', false))
       AS v(codigo, nombre, a_mantenimiento)
 WHERE EXISTS (SELECT 1 FROM alquiler.parametro);

-- 2) Exceso sin cobro -------------------------------------------------------------------------------
ALTER TABLE alquiler.servicio
  ADD COLUMN exceso_exonerado   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN minutos_exonerados INTEGER NOT NULL DEFAULT 0 CHECK (minutos_exonerados >= 0),
  ADD COLUMN exoneracion_motivo VARCHAR(500),
  ADD COLUMN exonerado_por      UUID REFERENCES alquiler.usuario (id),
  ADD COLUMN exonerado_en       TIMESTAMPTZ,
  ADD CONSTRAINT ck_servicio_exonerado CHECK (
    CASE WHEN exceso_exonerado
      THEN minutos_exceso = 0 AND length(coalesce(exoneracion_motivo, '')) >= 15
           AND exonerado_por IS NOT NULL AND exonerado_en IS NOT NULL
      ELSE minutos_exonerados = 0 AND exoneracion_motivo IS NULL
           AND exonerado_por IS NULL AND exonerado_en IS NULL
    END);

-- 3) Planillera -------------------------------------------------------------------------------------
DO $$
DECLARE
  v_desde DATE;
  v_hasta DATE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM alquiler.parametro) THEN
    RETURN;
  END IF;
  SELECT greatest((now() AT TIME ZONE 'America/Bogota')::date, coalesce(max(fecha) + 1, '-infinity'::date))
    INTO v_desde FROM alquiler.jornada;

  -- Base del cálculo: no existía.
  INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde)
  VALUES ('planillera.base', '"jornada"', 'Minutos sobre los que se paga la planillera', v_desde);

  -- Hora incompleta: lo programado para después también toma la regla nueva (nunca ha regido).
  UPDATE alquiler.parametro SET valor = '"proporcional"'
   WHERE clave = 'planillera.redondeo_hora' AND vigente_desde >= v_desde;
  SELECT min(vigente_desde) INTO v_hasta FROM alquiler.parametro
   WHERE clave = 'planillera.redondeo_hora' AND vigente_desde >= v_desde;
  UPDATE alquiler.parametro SET vigente_hasta = v_desde
   WHERE clave = 'planillera.redondeo_hora' AND vigente_desde < v_desde
     AND (vigente_hasta IS NULL OR vigente_hasta > v_desde);
  IF v_hasta IS NULL OR v_hasta > v_desde THEN
    INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde, vigente_hasta)
    VALUES ('planillera.redondeo_hora', '"proporcional"', 'Hora incompleta de la planillera', v_desde, v_hasta);
  END IF;

  -- Tramos: solo el básico de tres horas; desde ahí manda el valor por hora.
  DELETE FROM alquiler.tramo_pago_planillera WHERE vigente_desde >= v_desde;
  UPDATE alquiler.tramo_pago_planillera SET vigente_hasta = v_desde
   WHERE vigente_hasta IS NULL OR vigente_hasta > v_desde;
  INSERT INTO alquiler.tramo_pago_planillera (minutos_desde, minutos_hasta, valor, vigente_desde)
  VALUES (1, 180, 35000, v_desde);
END $$;

RESET search_path;

-- migrate:down
-- Falla si ya hay cambios de moto registrados. Las jornadas abiertas con la regla nueva de la planillera
-- conservan sus parámetros: la versión anterior del Sistema no las puede liquidar.
DO $$
DECLARE
  v_desde DATE;
BEGIN
  IF EXISTS (SELECT 1 FROM alquiler.servicio_cambio_moto) THEN
    RAISE EXCEPTION 'Hay cambios de moto registrados: no se puede deshacer esta migración';
  END IF;
  SELECT min(vigente_desde) INTO v_desde FROM alquiler.parametro WHERE clave = 'planillera.base';
  IF v_desde IS NOT NULL THEN
    DELETE FROM alquiler.tramo_pago_planillera WHERE vigente_desde >= v_desde;
    UPDATE alquiler.tramo_pago_planillera SET vigente_hasta = NULL WHERE vigente_hasta = v_desde;
    DELETE FROM alquiler.parametro WHERE clave = 'planillera.redondeo_hora' AND vigente_desde >= v_desde;
    UPDATE alquiler.parametro SET vigente_hasta = NULL
     WHERE clave = 'planillera.redondeo_hora' AND vigente_hasta = v_desde;
    DELETE FROM alquiler.parametro WHERE clave = 'planillera.base';
  END IF;
END $$;

ALTER TABLE alquiler.servicio
  DROP CONSTRAINT ck_servicio_exonerado,
  DROP COLUMN exonerado_en,
  DROP COLUMN exonerado_por,
  DROP COLUMN exoneracion_motivo,
  DROP COLUMN minutos_exonerados,
  DROP COLUMN exceso_exonerado;
DROP TABLE alquiler.servicio_cambio_moto;
DROP TABLE alquiler.motivo_cambio_moto;
