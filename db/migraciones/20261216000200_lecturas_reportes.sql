-- migrate:up
-- RF-052: una notificación dirigida a un rol la ven varias personas. `notificacion.leida_en` solo sirve
-- para las de un usuario; las de un rol guardan aquí quién la leyó y cuándo.
-- RNF-04: los reportes de más de 30 s se generan en segundo plano. Cada solicitud queda en
-- `trabajo_reporte`, con su estado y el archivo que produjo; solo la consulta quien la pidió.
-- SRS 7.7: avisar de los dispositivos que llevan más de 15 minutos con operaciones por enviar exige saber
-- desde cuándo las tienen: `dispositivo.pendientes_desde` (nulo si no tiene).
SET search_path TO alquiler, public;

ALTER TABLE dispositivo ADD COLUMN pendientes_desde TIMESTAMPTZ;

CREATE TABLE notificacion_lectura (
  notificacion_id BIGINT NOT NULL REFERENCES notificacion(id) ON DELETE CASCADE,
  usuario_id      UUID   NOT NULL REFERENCES usuario(id),
  leida_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (notificacion_id, usuario_id)
);

CREATE TABLE trabajo_reporte (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id   UUID NOT NULL REFERENCES usuario(id),
  tipo         VARCHAR(40) NOT NULL,
  solicitud    JSONB NOT NULL,
  estado       VARCHAR(12) NOT NULL DEFAULT 'en_cola'
               CHECK (estado IN ('en_cola', 'en_proceso', 'listo', 'fallido')),
  clave_objeto VARCHAR(300),                         -- en el almacenamiento privado
  nombre       VARCHAR(200),
  error        VARCHAR(300),
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  terminado_en TIMESTAMPTZ,
  CONSTRAINT ck_trabajo_reporte_listo CHECK ((estado = 'listo') = (clave_objeto IS NOT NULL AND nombre IS NOT NULL))
);
CREATE INDEX ix_trabajo_reporte_usuario ON trabajo_reporte (usuario_id, creado_en DESC);

GRANT SELECT, INSERT ON notificacion_lectura TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON trabajo_reporte TO app_runtime;
GRANT SELECT ON notificacion_lectura, trabajo_reporte TO app_reportes;

RESET search_path;

-- migrate:down
ALTER TABLE alquiler.dispositivo DROP COLUMN IF EXISTS pendientes_desde;
DROP TABLE IF EXISTS alquiler.trabajo_reporte;
DROP TABLE IF EXISTS alquiler.notificacion_lectura;
