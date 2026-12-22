-- migrate:up
-- Motoristas por rotación y bolsa de comisiones (respuesta del cliente, 22-dic-2026).
--
-- Las motos no se asignan a un motorista: rotan según quién esté libre. La comisión de todas las motos se junta y
-- se divide en partes iguales entre los motoristas que trabajan ese día (RN-11).
--
-- 1) `jornada_motorista.en_turno`: la lista de motoristas del día. Las filas que ya existían (ahorro o firma) son
--    de gente que trabajó, así que quedan en la lista. `jornada_moto.motorista_id` queda solo como historia.
-- 2) `servicio.motorista_id` puede faltar: se elige al salir la moto, no al vender.
-- 3) Cambiar la lista cambia el pago de todos: deja sin efecto las firmas del cierre, igual que el ahorro.
-- 4) Parámetro `motorista.reparto`. Las jornadas ya abiertas no lo tienen en su copia de parámetros y terminan
--    con la regla anterior (cada quien, según lo que atendió).
SET search_path TO alquiler, public;

ALTER TABLE alquiler.jornada_motorista ADD COLUMN en_turno BOOLEAN NOT NULL DEFAULT true;

INSERT INTO alquiler.jornada_motorista (jornada_id, empleado_id)
SELECT DISTINCT x.jornada_id, x.motorista_id
  FROM (SELECT jornada_id, motorista_id FROM alquiler.jornada_moto
        UNION
        SELECT jornada_id, motorista_id FROM alquiler.servicio WHERE estado <> 'anulado') x
  JOIN alquiler.jornada j ON j.id = x.jornada_id
 WHERE j.estado = 'abierta' AND x.motorista_id IS NOT NULL
ON CONFLICT (jornada_id, empleado_id) DO NOTHING;

ALTER TABLE alquiler.servicio ALTER COLUMN motorista_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION alquiler.fn_cambio_tras_firma() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_caja BOOLEAN := false;
BEGIN
  -- PL/pgSQL no corta la evaluación de AND: NEW.ahorro_voluntario solo se lee en jornada_motorista.
  IF TG_TABLE_NAME = 'jornada_motorista' AND TG_OP = 'UPDATE' THEN
    IF NEW.ahorro_voluntario IS NOT DISTINCT FROM OLD.ahorro_voluntario
       AND NEW.en_turno IS NOT DISTINCT FROM OLD.en_turno THEN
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

-- En las bases que ya tienen los datos iniciales (en una base nueva lo cargan las semillas).
INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde)
SELECT 'motorista.reparto', '"partes_iguales"', 'Reparto de la comisión entre los motoristas del día', DATE '2026-12-07'
 WHERE EXISTS (SELECT 1 FROM alquiler.parametro)
   AND NOT EXISTS (SELECT 1 FROM alquiler.parametro WHERE clave = 'motorista.reparto');

RESET search_path;

-- migrate:down
-- Falla si ya hay servicios sin motorista: hay que asignarlos antes, porque la columna vuelve a ser obligatoria.
ALTER TABLE alquiler.servicio ALTER COLUMN motorista_id SET NOT NULL;
DELETE FROM alquiler.parametro WHERE clave = 'motorista.reparto';

CREATE OR REPLACE FUNCTION alquiler.fn_cambio_tras_firma() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_caja BOOLEAN := false;
BEGIN
  IF TG_TABLE_NAME = 'jornada_motorista' AND TG_OP = 'UPDATE' THEN
    IF NEW.ahorro_voluntario IS NOT DISTINCT FROM OLD.ahorro_voluntario THEN
      RETURN NULL;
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

ALTER TABLE alquiler.jornada_motorista DROP COLUMN en_turno;
