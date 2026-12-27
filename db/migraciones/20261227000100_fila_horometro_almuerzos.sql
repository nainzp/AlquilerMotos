-- migrate:up
-- Nueve ajustes pedidos por el cliente (27-dic-2026).
--
-- 1) Fila de espera: un servicio se registra sin moto (`servicio.moto_id` nulo) y la moto se elige al marcar la
--    salida. `es_reserva` distingue a quien espera turno de una venta: sin pagos, se puede retirar de la fila
--    sin autorización del administrador.
-- 2) Menores: `con_menor` y el motorista que lo acompañó.
-- 3) Dron con el alquiler: `registro_dron.servicio_id`. Un solo cobro puede cubrir alquiler y dron: se guarda en
--    dos filas de `pago`, y la segunda apunta a la primera con `pago_principal_id`. La referencia del
--    comprobante sigue siendo única entre los pagos principales.
-- 4) Acompañantes editables: cada cambio crea una revisión nueva (`contrato_revision`) con sus personas; lo que
--    se firmó antes no se modifica ni se borra.
-- 5) Horómetro de cada moto al abrir y al cerrar la jornada, con foto.
-- 6) Parámetros: repetición de la alerta, almuerzo por motorista y horómetro obligatorio.
ALTER TYPE alquiler.tipo_archivo ADD VALUE IF NOT EXISTS 'foto_horometro';

SET search_path TO alquiler, public;

-- 1) y 2) Servicio ----------------------------------------------------------------------------------
ALTER TABLE alquiler.servicio
  ALTER COLUMN moto_id DROP NOT NULL,
  ADD COLUMN es_reserva         BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN con_menor          BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN motorista_menor_id UUID REFERENCES alquiler.empleado (id),
  ADD CONSTRAINT ck_servicio_moto_estado
    CHECK (moto_id IS NOT NULL OR estado IN ('vendido', 'pagado', 'anulado')),
  ADD CONSTRAINT ck_servicio_menor CHECK (con_menor OR motorista_menor_id IS NULL);

-- La moto con la que se firmó el contrato: nula si se firmó antes de asignarla.
ALTER TABLE alquiler.contrato ALTER COLUMN moto_id DROP NOT NULL;

CREATE OR REPLACE VIEW alquiler.v_ventas_moto_jornada AS
SELECT s.jornada_id,
       s.moto_id,
       count(*)                                         AS servicios,
       sum(s.minutos_contratados + s.minutos_exceso)    AS minutos_facturados,
       sum(s.valor_total)                               AS valor_venta
FROM alquiler.servicio s
WHERE s.estado <> 'anulado' AND s.moto_id IS NOT NULL
GROUP BY s.jornada_id, s.moto_id;

-- 3) Dron y pagos -----------------------------------------------------------------------------------
ALTER TABLE alquiler.registro_dron ADD COLUMN servicio_id UUID REFERENCES alquiler.servicio (id);
CREATE UNIQUE INDEX ux_dron_servicio ON alquiler.registro_dron (servicio_id)
  WHERE servicio_id IS NOT NULL AND NOT anulado;

ALTER TABLE alquiler.pago ADD COLUMN pago_principal_id UUID REFERENCES alquiler.pago (id);
CREATE INDEX ix_pago_principal ON alquiler.pago (pago_principal_id) WHERE pago_principal_id IS NOT NULL;
DROP INDEX alquiler.ux_pago_referencia;
CREATE UNIQUE INDEX ux_pago_referencia ON alquiler.pago (medio_pago_id, referencia)
  WHERE referencia IS NOT NULL AND NOT anulado AND pago_principal_id IS NULL;

-- 4) Revisiones de los acompañantes -----------------------------------------------------------------
-- La revisión 1 es la que se firmó con el contrato y no tiene fila aquí.
CREATE TABLE alquiler.contrato_revision (
  contrato_id    UUID     NOT NULL REFERENCES alquiler.contrato (id),
  revision       SMALLINT NOT NULL CHECK (revision > 1),
  jornada_id     UUID     NOT NULL REFERENCES alquiler.jornada (id),
  hash_contenido CHAR(64) NOT NULL,
  creado_por     UUID     NOT NULL REFERENCES alquiler.usuario (id),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (contrato_id, revision)
);

ALTER TABLE alquiler.contrato_persona
  ADD COLUMN revision SMALLINT NOT NULL DEFAULT 1 CHECK (revision > 0),
  DROP CONSTRAINT contrato_persona_pkey,
  ADD PRIMARY KEY (contrato_id, revision, orden),
  ADD CONSTRAINT ck_contrato_persona_titular CHECK (orden > 0 OR revision = 1);

CREATE TRIGGER trg_contrato_revision_auditar AFTER INSERT OR UPDATE OR DELETE ON alquiler.contrato_revision
  FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar();
CREATE TRIGGER trg_contrato_revision_bloqueo BEFORE INSERT OR UPDATE OR DELETE ON alquiler.contrato_revision
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_bloquear_jornada_cerrada();
GRANT SELECT, INSERT ON alquiler.contrato_revision TO app_runtime;
GRANT SELECT ON alquiler.contrato_revision TO app_reportes;

-- 5) Horómetro --------------------------------------------------------------------------------------
ALTER TABLE alquiler.jornada_moto
  ADD COLUMN horometro_inicial         NUMERIC(8,2) CHECK (horometro_inicial >= 0),
  ADD COLUMN horometro_inicial_foto_id UUID REFERENCES alquiler.archivo (id),
  ADD COLUMN horometro_final           NUMERIC(8,2) CHECK (horometro_final >= 0),
  ADD COLUMN horometro_final_foto_id   UUID REFERENCES alquiler.archivo (id),
  ADD CONSTRAINT ck_jornada_moto_horometro
    CHECK (horometro_final IS NULL OR (horometro_inicial IS NOT NULL AND horometro_final >= horometro_inicial)),
  -- Cada lectura lleva su foto.
  ADD CONSTRAINT ck_jornada_moto_horometro_foto
    CHECK ((horometro_inicial IS NULL) = (horometro_inicial_foto_id IS NULL)
       AND (horometro_final IS NULL) = (horometro_final_foto_id IS NULL));

-- 6) Parámetros, en las bases que ya tienen los datos iniciales (en una base nueva los cargan las semillas) --
-- Las jornadas ya abiertas no los tienen en su copia: terminan con las reglas anteriores.
INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde)
SELECT v.clave, v.valor::jsonb, v.descripcion, DATE '2026-12-07'
  FROM (VALUES
    ('alerta.repetir_minutos', '1', 'Cada cuántos minutos se repite la alerta del cronómetro'),
    ('almuerzo.valor_motorista', '15000', 'Almuerzo por cada motorista del día, repartido entre las motos que trabajaron'),
    ('horometro.obligatorio', 'true', 'La apertura y el cierre exigen el horómetro de cada moto con foto')
  ) AS v(clave, valor, descripcion)
 WHERE EXISTS (SELECT 1 FROM alquiler.parametro)
   AND NOT EXISTS (SELECT 1 FROM alquiler.parametro p WHERE p.clave = v.clave);

RESET search_path;

-- migrate:down
-- Falla si ya hay servicios o contratos sin moto, o contratos con acompañantes corregidos: son datos que el
-- esquema anterior no puede guardar. El valor `foto_horometro` del tipo se conserva (PostgreSQL no lo quita).
DELETE FROM alquiler.parametro
 WHERE clave IN ('alerta.repetir_minutos', 'almuerzo.valor_motorista', 'horometro.obligatorio');

ALTER TABLE alquiler.jornada_moto
  DROP CONSTRAINT ck_jornada_moto_horometro_foto,
  DROP CONSTRAINT ck_jornada_moto_horometro,
  DROP COLUMN horometro_final_foto_id,
  DROP COLUMN horometro_final,
  DROP COLUMN horometro_inicial_foto_id,
  DROP COLUMN horometro_inicial;

ALTER TABLE alquiler.contrato_persona
  DROP CONSTRAINT ck_contrato_persona_titular,
  DROP CONSTRAINT contrato_persona_pkey,
  ADD PRIMARY KEY (contrato_id, orden);
ALTER TABLE alquiler.contrato_persona DROP COLUMN revision;
DROP TABLE alquiler.contrato_revision;

DROP INDEX alquiler.ux_pago_referencia;
CREATE UNIQUE INDEX ux_pago_referencia ON alquiler.pago (medio_pago_id, referencia)
  WHERE referencia IS NOT NULL AND NOT anulado;
DROP INDEX alquiler.ix_pago_principal;
ALTER TABLE alquiler.pago DROP COLUMN pago_principal_id;
DROP INDEX alquiler.ux_dron_servicio;
ALTER TABLE alquiler.registro_dron DROP COLUMN servicio_id;

CREATE OR REPLACE VIEW alquiler.v_ventas_moto_jornada AS
SELECT s.jornada_id,
       s.moto_id,
       count(*)                                         AS servicios,
       sum(s.minutos_contratados + s.minutos_exceso)    AS minutos_facturados,
       sum(s.valor_total)                               AS valor_venta
FROM alquiler.servicio s
WHERE s.estado <> 'anulado'
GROUP BY s.jornada_id, s.moto_id;

ALTER TABLE alquiler.contrato ALTER COLUMN moto_id SET NOT NULL;
ALTER TABLE alquiler.servicio
  DROP CONSTRAINT ck_servicio_menor,
  DROP CONSTRAINT ck_servicio_moto_estado,
  DROP COLUMN motorista_menor_id,
  DROP COLUMN con_menor,
  DROP COLUMN es_reserva;
ALTER TABLE alquiler.servicio ALTER COLUMN moto_id SET NOT NULL;
