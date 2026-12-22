-- migrate:up
-- Ola 2 · Rendimiento (PERF-01, PERF-03, PERF-04, PERF-08, NEG-04, M-05):
--   1) Índices faltantes en tablas calientes (servicios, pagos, novedades, firmas, beneficiarios,
--      compras, dron, caja, notificaciones, auditoría de seguridad y dispositivos por jornada).
--   2) Tabla inmutable `alquiler.liquidacion_version` para instantáneas definitivas por versión
--      (elimina mezcla v1/v2 en consultas históricas y el bucle N+1 en reportes de motoristas).
--   3) Reescritura de `alquiler.fn_anonimizar_clientes` para actualizar en auditoría solo los
--      servicios recién anonimizados y rechazar fechas futuras.
--   4) `registro_id` compuesto en `auditoria.fn_auditar` para tablas sin columna `id`.
--   5) Permisos de limpieza técnica para `trabajo_reporte` y archivos pendientes nunca confirmados.
SET search_path TO alquiler, public;

-- 1) Índices de rendimiento (PERF-01) -----------------------------------------------------------
CREATE INDEX IF NOT EXISTS ix_novedad_servicio
  ON alquiler.novedad (servicio_id) WHERE servicio_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_pago_dron
  ON alquiler.pago (registro_dron_id) WHERE registro_dron_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_servicio_creado
  ON alquiler.servicio (creado_en DESC, id);
CREATE INDEX IF NOT EXISTS ix_servicio_moto_creado
  ON alquiler.servicio (moto_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS ix_firma_jornada_version
  ON alquiler.firma_jornada (jornada_id, version_liquidacion, etapa);
CREATE INDEX IF NOT EXISTS ix_firma_jornada_invalidada
  ON alquiler.firma_jornada (jornada_id, invalidada_en) WHERE invalidada_en IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_benef_vigente_tipo
  ON alquiler.liquidacion_beneficiario (tipo, jornada_id)
  INCLUDE (valor, moto_id, empleado_id) WHERE vigente;
CREATE INDEX IF NOT EXISTS ix_compra_jornada
  ON alquiler.compra_gasolina (jornada_id) WHERE NOT anulado;
CREATE INDEX IF NOT EXISTS ix_dron_jornada
  ON alquiler.registro_dron (jornada_id) WHERE NOT anulado;
CREATE INDEX IF NOT EXISTS ix_cierre_caja_medio_jornada
  ON alquiler.cierre_caja_medio (jornada_id, medio_pago_id);
CREATE INDEX IF NOT EXISTS ix_notif_tipo_fecha
  ON alquiler.notificacion (tipo, creada_en DESC);
CREATE INDEX IF NOT EXISTS ix_seg_usuario_tipo
  ON auditoria.evento_seguridad (usuario_id, tipo, ocurrido_en DESC) WHERE usuario_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_seg_intentado_tipo
  ON auditoria.evento_seguridad (lower(usuario_intentado), tipo, ocurrido_en DESC)
  WHERE usuario_intentado IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_servicio_jornada_disp
  ON alquiler.servicio (jornada_id, dispositivo_id) WHERE dispositivo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_pago_jornada_disp
  ON alquiler.pago (jornada_id, dispositivo_id) WHERE dispositivo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_tanqueo_jornada_disp
  ON alquiler.tanqueo (jornada_id, dispositivo_id) WHERE dispositivo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_gasto_jornada_disp
  ON alquiler.gasto (jornada_id, dispositivo_id) WHERE dispositivo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_novedad_jornada_disp
  ON alquiler.novedad (jornada_id, dispositivo_id) WHERE dispositivo_id IS NOT NULL;

-- 2) Instantánea inmutable de cada versión definitiva de liquidación (NEG-04, PERF-03) ----------
CREATE TABLE IF NOT EXISTS alquiler.liquidacion_version (
  jornada_id         UUID        NOT NULL REFERENCES alquiler.jornada (id),
  version            SMALLINT    NOT NULL CHECK (version > 0),
  hash_calculo       CHAR(64)    NOT NULL,
  resumen_final      JSONB       NOT NULL,
  motoristas         JSONB       NOT NULL,
  por_motorista_moto JSONB       NOT NULL,
  creado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (jornada_id, version)
);

CREATE OR REPLACE FUNCTION alquiler.fn_liquidacion_version_inmutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = alquiler, pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las versiones de liquidación no se borran' USING ERRCODE = 'P0002';
  END IF;
  RAISE EXCEPTION 'La versión de liquidación es inmutable' USING ERRCODE = 'P0003';
END $$;

DROP TRIGGER IF EXISTS trg_liq_version_inmutable ON alquiler.liquidacion_version;
CREATE TRIGGER trg_liq_version_inmutable
  BEFORE UPDATE OR DELETE ON alquiler.liquidacion_version
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_liquidacion_version_inmutable();

GRANT SELECT, INSERT ON alquiler.liquidacion_version TO app_runtime;
GRANT SELECT ON alquiler.liquidacion_version TO app_reportes;

-- 3) Anonimización eficiente sin escaneo histórico de auditoría (PERF-04) -----------------------
CREATE OR REPLACE FUNCTION alquiler.fn_anonimizar_clientes(p_antes DATE) RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = alquiler, auditoria, pg_catalog AS $$
DECLARE
  v_total INTEGER := 0;
  v_ids   TEXT[];
  v_vacio CONSTANT JSONB := '{"cliente_nombre": null, "cliente_telefono": null}';
BEGIN
  IF p_antes > current_date THEN
    RAISE EXCEPTION 'La fecha de corte (%) no puede ser futura', p_antes USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.motivo', 'Anonimización de datos del cliente a los 24 meses (RNF-17)', true);

  WITH actualizados AS (
    UPDATE alquiler.servicio s
       SET cliente_nombre = NULL, cliente_telefono = NULL
      FROM alquiler.jornada j
     WHERE j.id = s.jornada_id
       AND j.estado = 'cerrada'
       AND j.fecha < p_antes
       AND (s.cliente_nombre IS NOT NULL OR s.cliente_telefono IS NOT NULL)
    RETURNING s.id::text AS id
  )
  SELECT array_agg(id), count(*)::integer INTO v_ids, v_total FROM actualizados;

  IF coalesce(v_total, 0) > 0 THEN
    -- Sentencia separada: también limpia el campo `antes` de la fila recién insertada por el trigger.
    UPDATE auditoria.registro r
       SET antes   = CASE WHEN r.antes   IS NULL THEN NULL ELSE r.antes   || v_vacio END,
           despues = CASE WHEN r.despues IS NULL THEN NULL ELSE r.despues || v_vacio END
     WHERE r.tabla = 'servicio'
       AND r.registro_id = ANY(v_ids)
       AND (r.antes ->> 'cliente_nombre' IS NOT NULL OR r.antes ->> 'cliente_telefono' IS NOT NULL
            OR r.despues ->> 'cliente_nombre' IS NOT NULL OR r.despues ->> 'cliente_telefono' IS NOT NULL);
  END IF;

  RETURN coalesce(v_total, 0);
END $$;

REVOKE ALL ON FUNCTION alquiler.fn_anonimizar_clientes(DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION alquiler.fn_anonimizar_clientes(DATE) TO app_runtime;

-- 4) `registro_id` compuesto en auditoría para tablas sin columna `id` (M-05) -------------------
CREATE OR REPLACE FUNCTION auditoria.fn_auditar() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = alquiler, auditoria, pg_catalog AS $$
DECLARE
  v_antes   JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'password_hash' - 'pin_hash' - 'p256dh' - 'auth' - 'secreto_hash' END;
  v_despues JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'password_hash' - 'pin_hash' - 'p256dh' - 'auth' - 'secreto_hash' END;
  v_doc     JSONB := COALESCE(v_despues, v_antes);
  v_reg_id  TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND v_antes = v_despues THEN
    RETURN NULL;
  END IF;
  v_reg_id := COALESCE(
    v_doc->>'id',
    CASE
      WHEN TG_TABLE_NAME = 'cierre_caja_medio'
        THEN (v_doc->>'cierre_caja_id') || ':' || (v_doc->>'medio_pago_id')
      WHEN TG_TABLE_NAME = 'novedad_archivo'
        THEN (v_doc->>'novedad_id') || ':' || (v_doc->>'archivo_id')
      ELSE NULL
    END
  );
  INSERT INTO auditoria.registro (tabla, registro_id, accion, usuario_id, dispositivo_id, ip, motivo, antes, despues)
  VALUES (TG_TABLE_NAME,
          v_reg_id,
          left(TG_OP, 1),
          nullif(current_setting('app.usuario_id', true), '')::uuid,
          nullif(current_setting('app.dispositivo_id', true), '')::uuid,
          nullif(current_setting('app.ip', true), '')::inet,
          nullif(current_setting('app.motivo', true), ''),
          v_antes, v_despues);
  RETURN NULL;
END $$;

-- 5) Limpieza técnica segura (PERF-08) ----------------------------------------------------------
GRANT DELETE ON alquiler.trabajo_reporte TO app_runtime;
GRANT DELETE ON alquiler.archivo TO app_runtime;

CREATE OR REPLACE FUNCTION alquiler.fn_archivo_proteger_confirmado() RETURNS trigger
LANGUAGE plpgsql SET search_path = alquiler, pg_catalog AS $$
BEGIN
  IF OLD.confirmado_en IS NOT NULL AND current_user = 'app_runtime' THEN
    RAISE EXCEPTION 'Un archivo confirmado no se puede borrar físicamente' USING ERRCODE = 'P0002';
  END IF;
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS trg_archivo_proteger_confirmado ON alquiler.archivo;
CREATE TRIGGER trg_archivo_proteger_confirmado
  BEFORE DELETE ON alquiler.archivo
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_archivo_proteger_confirmado();

RESET search_path;

-- migrate:down
DROP TRIGGER IF EXISTS trg_archivo_proteger_confirmado ON alquiler.archivo;
DROP FUNCTION IF EXISTS alquiler.fn_archivo_proteger_confirmado();
REVOKE DELETE ON alquiler.archivo FROM app_runtime;
REVOKE DELETE ON alquiler.trabajo_reporte FROM app_runtime;
DROP TRIGGER IF EXISTS trg_liq_version_inmutable ON alquiler.liquidacion_version;
DROP FUNCTION IF EXISTS alquiler.fn_liquidacion_version_inmutable();
DROP TABLE IF EXISTS alquiler.liquidacion_version;
DROP INDEX IF EXISTS alquiler.ix_novedad_jornada_disp;
DROP INDEX IF EXISTS alquiler.ix_gasto_jornada_disp;
DROP INDEX IF EXISTS alquiler.ix_tanqueo_jornada_disp;
DROP INDEX IF EXISTS alquiler.ix_pago_jornada_disp;
DROP INDEX IF EXISTS alquiler.ix_servicio_jornada_disp;
DROP INDEX IF EXISTS auditoria.ix_seg_intentado_tipo;
DROP INDEX IF EXISTS auditoria.ix_seg_usuario_tipo;
DROP INDEX IF EXISTS alquiler.ix_notif_tipo_fecha;
DROP INDEX IF EXISTS alquiler.ix_cierre_caja_medio_jornada;
DROP INDEX IF EXISTS alquiler.ix_dron_jornada;
DROP INDEX IF EXISTS alquiler.ix_compra_jornada;
DROP INDEX IF EXISTS alquiler.ix_benef_vigente_tipo;
DROP INDEX IF EXISTS alquiler.ix_firma_jornada_invalidada;
DROP INDEX IF EXISTS alquiler.ix_firma_jornada_version;
DROP INDEX IF EXISTS alquiler.ix_servicio_moto_creado;
DROP INDEX IF EXISTS alquiler.ix_servicio_creado;
DROP INDEX IF EXISTS alquiler.ix_pago_dron;
DROP INDEX IF EXISTS alquiler.ix_novedad_servicio;
