-- migrate:up
-- T175 · RNF-17 (Ley 1581 de 2012): a los 24 meses (parámetro `clientes.meses_anonimizacion`) se borran el
-- nombre y el teléfono del cliente final de los servicios, también de las copias que guarda la auditoría.
--
-- 1) El bloqueo de jornadas cerradas admite un único cambio en `servicio`: dejar en nulo el nombre y el
--    teléfono del cliente sin tocar nada más (el trigger de actualizado_en sí cambia esa columna).
-- 2) `fn_anonimizar_clientes(p_antes)` lo hace en las jornadas cerradas con fecha anterior a `p_antes` y
--    limpia esos dos campos en `auditoria.registro`. Es SECURITY DEFINER porque la API no puede modificar la
--    auditoría (append-only): esta es la única excepción, exigida por la ley, y queda anotada con su motivo.
SET search_path TO alquiler, public;

CREATE OR REPLACE FUNCTION alquiler.fn_bloquear_jornada_cerrada() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_estado alquiler.estado_jornada;
  -- valor_total es generada: en un trigger BEFORE llega nula en NEW, así que no se compara.
  v_fijas  TEXT[] := ARRAY['cliente_nombre', 'cliente_telefono', 'actualizado_en', 'actualizado_por',
                           'valor_total'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Borrado físico no permitido en %: use anulación', TG_TABLE_NAME
      USING ERRCODE = 'P0002';
  END IF;
  SELECT estado INTO v_estado FROM alquiler.jornada WHERE id = NEW.jornada_id;
  IF v_estado = 'cerrada' THEN
    -- PL/pgSQL no corta la evaluación de AND: los campos del servicio se leen con to_jsonb y en un IF aparte.
    IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'servicio' THEN
      IF to_jsonb(NEW) ->> 'cliente_nombre' IS NULL
         AND to_jsonb(NEW) ->> 'cliente_telefono' IS NULL
         AND (to_jsonb(NEW) - v_fijas) = (to_jsonb(OLD) - v_fijas) THEN
        RETURN NEW;                                  -- RNF-17: anonimización del cliente
      END IF;
    END IF;
    RAISE EXCEPTION 'La jornada % está cerrada: use la reapertura auditada', NEW.jornada_id
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION alquiler.fn_anonimizar_clientes(p_antes DATE) RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = alquiler, auditoria, public AS $$
DECLARE
  v_total INTEGER;
  v_vacio CONSTANT JSONB := '{"cliente_nombre": null, "cliente_telefono": null}';
BEGIN
  PERFORM set_config('app.motivo', 'Anonimización de datos del cliente a los 24 meses (RNF-17)', true);

  UPDATE alquiler.servicio s
     SET cliente_nombre = NULL, cliente_telefono = NULL
    FROM alquiler.jornada j
   WHERE j.id = s.jornada_id
     AND j.estado = 'cerrada'
     AND j.fecha < p_antes
     AND (s.cliente_nombre IS NOT NULL OR s.cliente_telefono IS NOT NULL);
  GET DIAGNOSTICS v_total = ROW_COUNT;

  -- Copias en la auditoría: el alta, los cambios anteriores y el cambio que se acaba de registrar.
  UPDATE auditoria.registro r
     SET antes   = CASE WHEN r.antes   IS NULL THEN NULL ELSE r.antes   || v_vacio END,
         despues = CASE WHEN r.despues IS NULL THEN NULL ELSE r.despues || v_vacio END
    FROM alquiler.servicio s
    JOIN alquiler.jornada j ON j.id = s.jornada_id
   WHERE r.tabla = 'servicio'
     AND r.registro_id = s.id::text
     AND j.estado = 'cerrada'
     AND j.fecha < p_antes
     AND (r.antes ->> 'cliente_nombre' IS NOT NULL OR r.antes ->> 'cliente_telefono' IS NOT NULL
          OR r.despues ->> 'cliente_nombre' IS NOT NULL OR r.despues ->> 'cliente_telefono' IS NOT NULL);

  RETURN v_total;
END $$;

REVOKE ALL ON FUNCTION alquiler.fn_anonimizar_clientes(DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION alquiler.fn_anonimizar_clientes(DATE) TO app_runtime;

-- El parámetro, para las bases que ya tienen los datos iniciales (en una base nueva lo cargan las semillas).
INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde)
SELECT 'clientes.meses_anonimizacion', '24', 'Meses tras los que se borran nombre y teléfono del cliente (RNF-17)',
       DATE '2026-12-07'
 WHERE EXISTS (SELECT 1 FROM alquiler.parametro)
   AND NOT EXISTS (SELECT 1 FROM alquiler.parametro WHERE clave = 'clientes.meses_anonimizacion');

RESET search_path;

-- migrate:down
DELETE FROM alquiler.parametro WHERE clave = 'clientes.meses_anonimizacion';
DROP FUNCTION IF EXISTS alquiler.fn_anonimizar_clientes(DATE);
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
