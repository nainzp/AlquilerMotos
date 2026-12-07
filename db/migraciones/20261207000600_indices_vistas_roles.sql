-- migrate:up
-- T019 · Índices, vistas de apoyo y roles de base de datos
-- Fuente: SRS v1.3, sección 6.5. Copiado literal salvo los ajustes marcados con «D-n» (data-model.md §2).

-- Índices para consultas frecuentes ------------------------------------
CREATE UNIQUE INDEX ux_servicio_moto_en_agua ON alquiler.servicio (moto_id) WHERE estado = 'en_agua';
CREATE INDEX ix_servicio_jornada_moto  ON alquiler.servicio (jornada_id, moto_id) WHERE estado <> 'anulado';
CREATE INDEX ix_servicio_jornada_estado ON alquiler.servicio (jornada_id, estado);
CREATE INDEX ix_servicio_motorista     ON alquiler.servicio (motorista_id, jornada_id);
CREATE INDEX ix_servicio_vendedor      ON alquiler.servicio (vendedor_id, jornada_id) WHERE vendedor_id IS NOT NULL;
CREATE UNIQUE INDEX ux_pago_referencia ON alquiler.pago (medio_pago_id, referencia)
  WHERE referencia IS NOT NULL AND NOT anulado;
CREATE INDEX ix_pago_jornada_medio     ON alquiler.pago (jornada_id, medio_pago_id) WHERE NOT anulado;
CREATE INDEX ix_pago_servicio          ON alquiler.pago (servicio_id) WHERE NOT anulado;
CREATE INDEX ix_tanqueo_jornada_moto   ON alquiler.tanqueo (jornada_id, moto_id) WHERE NOT anulado;
CREATE INDEX ix_gasto_jornada_moto     ON alquiler.gasto (jornada_id, moto_id) WHERE NOT anulado;
CREATE INDEX ix_novedad_jornada_estado ON alquiler.novedad (jornada_id, estado);
CREATE INDEX ix_moto_dueno             ON alquiler.moto (dueno_id);
CREATE UNIQUE INDEX ux_firma_vigente   ON alquiler.firma_jornada (jornada_id, version_liquidacion, etapa) WHERE vigente;
CREATE UNIQUE INDEX ux_liq_moto_vigente ON alquiler.liquidacion_moto (jornada_id, moto_id) WHERE vigente;
CREATE INDEX ix_benef_jornada          ON alquiler.liquidacion_beneficiario (jornada_id, version);
CREATE INDEX ix_benef_dueno            ON alquiler.liquidacion_beneficiario (dueno_id) WHERE dueno_id IS NOT NULL;
CREATE INDEX ix_benef_empleado         ON alquiler.liquidacion_beneficiario (empleado_id) WHERE empleado_id IS NOT NULL;
CREATE INDEX ix_benef_pendientes       ON alquiler.liquidacion_beneficiario (estado_transferencia) WHERE vigente;
CREATE INDEX ix_notif_usuario          ON alquiler.notificacion (usuario_id, leida_en);
CREATE INDEX ix_notif_rol              ON alquiler.notificacion (rol_destino, creada_en DESC);
CREATE INDEX ix_sync_dispositivo       ON alquiler.operacion_sync (dispositivo_id, recibida_en DESC);
CREATE INDEX ix_sesion_usuario         ON alquiler.sesion (usuario_id) WHERE revocada_en IS NULL;
CREATE INDEX ix_aud_tabla_registro     ON auditoria.registro (tabla, registro_id);
CREATE INDEX ix_aud_fecha              ON auditoria.registro USING brin (ocurrido_en);
CREATE INDEX ix_aud_usuario            ON auditoria.registro (usuario_id, ocurrido_en DESC);
CREATE INDEX ix_seg_fecha              ON auditoria.evento_seguridad USING brin (ocurrido_en);

-- Vistas de apoyo -------------------------------------------------------
CREATE VIEW alquiler.v_ventas_moto_jornada AS
SELECT s.jornada_id,
       s.moto_id,
       count(*)                                         AS servicios,
       sum(s.minutos_contratados + s.minutos_exceso)    AS minutos_facturados,
       sum(s.valor_total)                               AS valor_venta
FROM alquiler.servicio s
WHERE s.estado <> 'anulado'
GROUP BY s.jornada_id, s.moto_id;

CREATE VIEW alquiler.v_esperado_caja AS
WITH mov AS (
  SELECT jornada_id, medio_pago_id,  valor FROM alquiler.pago            WHERE NOT anulado
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.gasto           WHERE NOT anulado AND medio_pago_id IS NOT NULL
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.compra_gasolina WHERE NOT anulado AND medio_pago_id IS NOT NULL
)
SELECT jornada_id, medio_pago_id, sum(valor) AS valor_esperado
FROM mov
GROUP BY jornada_id, medio_pago_id;

-- Rubros acumulables (RF-035, RN-12): solo liquidaciones definitivas vigentes
CREATE VIEW alquiler.v_fondo_mantenimiento AS
SELECT b.moto_id, sum(b.valor) AS saldo_acumulado, max(j.fecha) AS ultimo_aporte
FROM alquiler.liquidacion_beneficiario b
JOIN alquiler.jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'fondo_mantenimiento'
GROUP BY b.moto_id;

CREATE VIEW alquiler.v_diferencia_gasolina AS
SELECT j.fecha, j.precio_real_galon, b.valor AS diferencia,
       sum(b.valor) OVER (ORDER BY j.fecha) AS acumulado
FROM alquiler.liquidacion_beneficiario b
JOIN alquiler.jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'diferencia_gasolina';

-- Roles de base de datos -------------------------------------------------
-- Los roles son del clúster: se crean solo si no existen (otra base del mismo servidor puede tenerlos).
-- Las contraseñas no van aquí: las fija db/scripts/claves-roles.mjs desde CLAVE_APP_RUNTIME y CLAVE_APP_REPORTES.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    CREATE ROLE app_runtime  LOGIN;   -- contraseña desde el gestor de secretos
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_reportes') THEN
    CREATE ROLE app_reportes LOGIN;   -- solo lectura para reportes
  END IF;
END $$;
GRANT USAGE ON SCHEMA alquiler, auditoria TO app_runtime, app_reportes;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA alquiler TO app_runtime;
GRANT DELETE ON alquiler.sesion, alquiler.notificacion TO app_runtime;   -- limpieza técnica
GRANT USAGE ON ALL SEQUENCES IN SCHEMA alquiler TO app_runtime;
GRANT SELECT ON auditoria.registro TO app_runtime;                       -- inserta solo el trigger
GRANT SELECT, INSERT ON auditoria.evento_seguridad TO app_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA alquiler, auditoria TO app_reportes;
REVOKE UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA auditoria FROM PUBLIC, app_runtime, app_reportes;


-- migrate:down
