-- migrate:up
-- La liquidación, igual a la planilla de papel (pedido del usuario, 31-dic-2026; planillas del 15 y del 27).
--
-- 1) Planillera: después de las tres primeras horas del día se paga por medias horas, hacia arriba.
-- 2) Reparto: cada moto que trabajó asume una parte igual de la planillera, en múltiplos de $5.000, y un almuerzo
--    completo, en el orden de la lista. Rige, como lo anterior, desde el primer día sin jornada.
-- 3) `jornada_moto.*_ajuste`: lo que la oficina reparte a mano para la jornada, sin cambiar el total del día. Al
--    cambiarlo quedan sin efecto las firmas del cierre, porque cambia lo que recibe cada dueño.
SET search_path TO alquiler, public;

ALTER TABLE alquiler.jornada_moto
  ADD COLUMN planillera_ajuste alquiler.monto,
  ADD COLUMN almuerzo_ajuste   alquiler.monto,
  ADD CONSTRAINT ck_jornada_moto_ajuste CHECK (
    planillera_ajuste = trunc(planillera_ajuste) AND almuerzo_ajuste = trunc(almuerzo_ajuste));

CREATE TRIGGER trg_jornada_moto_tras_firma
  AFTER UPDATE OF planillera_ajuste, almuerzo_ajuste ON alquiler.jornada_moto
  FOR EACH ROW WHEN (NEW.planillera_ajuste IS DISTINCT FROM OLD.planillera_ajuste
                  OR NEW.almuerzo_ajuste IS DISTINCT FROM OLD.almuerzo_ajuste)
  EXECUTE FUNCTION alquiler.fn_cambio_tras_firma();

DO $$
DECLARE
  v_desde DATE;
  v_hasta DATE;
BEGIN
  -- En una base nueva los cargan las semillas.
  IF NOT EXISTS (SELECT 1 FROM alquiler.parametro) THEN
    RETURN;
  END IF;
  SELECT greatest((now() AT TIME ZONE 'America/Bogota')::date, coalesce(max(fecha) + 1, '-infinity'::date))
    INTO v_desde FROM alquiler.jornada;

  INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde)
  VALUES
    ('planillera.reparto', '"iguales_por_moto"', 'Cómo asumen las motos el pago de la planillera', v_desde),
    ('planillera.reparto_multiplo', '5000', 'Múltiplo en pesos de la parte de cada moto', v_desde),
    ('almuerzo.reparto', '"uno_por_moto"', 'Cómo asumen las motos los almuerzos del día', v_desde);

  -- Lo programado para después también toma la regla nueva (nunca ha regido).
  UPDATE alquiler.parametro SET valor = '"media_hora"'
   WHERE clave = 'planillera.redondeo_hora' AND vigente_desde >= v_desde;
  SELECT min(vigente_desde) INTO v_hasta FROM alquiler.parametro
   WHERE clave = 'planillera.redondeo_hora' AND vigente_desde >= v_desde;
  UPDATE alquiler.parametro SET vigente_hasta = v_desde
   WHERE clave = 'planillera.redondeo_hora' AND vigente_desde < v_desde
     AND (vigente_hasta IS NULL OR vigente_hasta > v_desde);
  IF v_hasta IS NULL OR v_hasta > v_desde THEN
    INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde, vigente_hasta)
    VALUES ('planillera.redondeo_hora', '"media_hora"', 'Hora incompleta de la planillera', v_desde, v_hasta);
  END IF;
END $$;

RESET search_path;

-- migrate:down
-- Las jornadas abiertas con estas reglas conservan sus parámetros: la versión anterior no las puede liquidar.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM alquiler.jornada_moto
              WHERE planillera_ajuste IS NOT NULL OR almuerzo_ajuste IS NOT NULL) THEN
    RAISE EXCEPTION 'Hay repartos ajustados a mano: no se puede deshacer esta migración';
  END IF;
END $$;
DELETE FROM alquiler.parametro
 WHERE clave IN ('planillera.reparto', 'planillera.reparto_multiplo', 'almuerzo.reparto');
UPDATE alquiler.parametro SET valor = '"proporcional"'
 WHERE clave = 'planillera.redondeo_hora' AND valor = '"media_hora"';

DROP TRIGGER trg_jornada_moto_tras_firma ON alquiler.jornada_moto;
ALTER TABLE alquiler.jornada_moto
  DROP CONSTRAINT ck_jornada_moto_ajuste,
  DROP COLUMN almuerzo_ajuste,
  DROP COLUMN planillera_ajuste;
