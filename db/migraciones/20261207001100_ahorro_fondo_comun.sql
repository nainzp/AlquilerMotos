-- migrate:up
-- Respuestas del cliente a P-K y P-L (7-dic-2026).
-- P-L: la línea «ahorro_motorista» pertenece a un empleado, como las de motorista y planillero.
-- P-K: el fondo de mantenimiento es una bolsa común de la flota. Cada moto sigue aportando en su
-- propia línea (trazabilidad), pero el saldo es uno solo; el aporte por moto queda como detalle.
SET search_path TO alquiler, public;

ALTER TABLE liquidacion_beneficiario DROP CONSTRAINT ck_benef_empleado;
ALTER TABLE liquidacion_beneficiario ADD CONSTRAINT ck_benef_empleado
  CHECK ((tipo IN ('motorista','planillero','ahorro_motorista')) = (empleado_id IS NOT NULL));

DROP VIEW v_fondo_mantenimiento;

-- Saldo de la bolsa común (solo liquidaciones definitivas vigentes). Los usos del fondo son del
-- módulo de mantenimiento (fuera del alcance): mientras tanto el saldo es la suma de los aportes.
CREATE VIEW v_fondo_mantenimiento AS
SELECT coalesce(sum(b.valor), 0)::NUMERIC(14,2) AS saldo_acumulado, max(j.fecha) AS ultimo_aporte
FROM liquidacion_beneficiario b
JOIN jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'fondo_mantenimiento';

-- Detalle informativo: cuánto ha aportado cada moto a la bolsa común.
CREATE VIEW v_fondo_mantenimiento_aportes AS
SELECT b.moto_id, sum(b.valor) AS aportado, max(j.fecha) AS ultimo_aporte
FROM liquidacion_beneficiario b
JOIN jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'fondo_mantenimiento'
GROUP BY b.moto_id;

-- Ahorro que la empresa ha retenido a cada motorista (P-L). Las entregas a solicitud del motorista
-- se descontarán cuando exista su registro.
CREATE VIEW v_ahorro_motorista AS
SELECT b.empleado_id, sum(b.valor) AS retenido_acumulado, max(j.fecha) AS ultimo_aporte
FROM liquidacion_beneficiario b
JOIN jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'ahorro_motorista'
GROUP BY b.empleado_id;

GRANT SELECT ON v_fondo_mantenimiento, v_fondo_mantenimiento_aportes, v_ahorro_motorista
  TO app_runtime, app_reportes;

RESET search_path;

-- migrate:down
SET search_path TO alquiler, public;
DROP VIEW v_ahorro_motorista;
DROP VIEW v_fondo_mantenimiento_aportes;
DROP VIEW v_fondo_mantenimiento;
CREATE VIEW v_fondo_mantenimiento AS
SELECT b.moto_id, sum(b.valor) AS saldo_acumulado, max(j.fecha) AS ultimo_aporte
FROM liquidacion_beneficiario b
JOIN jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'fondo_mantenimiento'
GROUP BY b.moto_id;
GRANT SELECT ON v_fondo_mantenimiento TO app_runtime, app_reportes;
ALTER TABLE liquidacion_beneficiario DROP CONSTRAINT ck_benef_empleado;
ALTER TABLE liquidacion_beneficiario ADD CONSTRAINT ck_benef_empleado
  CHECK ((tipo IN ('motorista','planillero')) = (empleado_id IS NOT NULL));
RESET search_path;
