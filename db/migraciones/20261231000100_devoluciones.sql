-- migrate:up
-- Devolución de dinero al cliente (pedido del usuario, 31-dic-2026).
--
-- Cuando un servicio ya pagado baja de valor (horas corregidas, exceso sin cobro, ajuste o cambio de plan), lo que
-- se devuelve es una fila de `pago` con `valor` negativo, en el medio por el que salió el dinero. Así el saldo del
-- servicio, el esperado de la caja y los reportes la descuentan sin más cálculos, y la liquidación no cambia:
-- sale del valor del servicio, no de los pagos. Se anula como cualquier pago.
--
-- `nota` dice por qué se devolvió y `autorizado_por`, el administrador que la autorizó si la registró otra persona.
SET search_path TO alquiler, public;

-- La vista usa `valor`: se quita para cambiar el tipo (el dominio `monto` no admite negativos) y se vuelve a crear.
DROP VIEW alquiler.v_esperado_caja;

ALTER TABLE alquiler.pago DROP CONSTRAINT pago_valor_check;
ALTER TABLE alquiler.pago ALTER COLUMN valor TYPE alquiler.monto_signo;
ALTER TABLE alquiler.pago
  ADD COLUMN nota           VARCHAR(500),
  ADD COLUMN autorizado_por UUID REFERENCES alquiler.usuario (id),
  ADD CONSTRAINT ck_pago_valor CHECK (
    valor > 0 OR (valor < 0 AND recargo = 0 AND length(coalesce(nota, '')) >= 5));

CREATE VIEW alquiler.v_esperado_caja AS
WITH mov AS (
  SELECT jornada_id, medio_pago_id, valor + recargo AS valor FROM alquiler.pago WHERE NOT anulado
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.gasto           WHERE NOT anulado AND medio_pago_id IS NOT NULL
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.compra_gasolina WHERE NOT anulado AND medio_pago_id IS NOT NULL
)
SELECT jornada_id, medio_pago_id, sum(valor) AS valor_esperado
FROM mov
GROUP BY jornada_id, medio_pago_id;
GRANT SELECT ON alquiler.v_esperado_caja TO app_runtime, app_reportes;

RESET search_path;

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM alquiler.pago WHERE valor < 0) THEN
    RAISE EXCEPTION 'Hay devoluciones registradas: no se puede deshacer esta migración';
  END IF;
END $$;

DROP VIEW alquiler.v_esperado_caja;
ALTER TABLE alquiler.pago
  DROP CONSTRAINT ck_pago_valor,
  DROP COLUMN autorizado_por,
  DROP COLUMN nota;
ALTER TABLE alquiler.pago ALTER COLUMN valor TYPE alquiler.monto;
ALTER TABLE alquiler.pago ADD CONSTRAINT pago_valor_check CHECK (valor > 0);

CREATE VIEW alquiler.v_esperado_caja AS
WITH mov AS (
  SELECT jornada_id, medio_pago_id, valor + recargo AS valor FROM alquiler.pago WHERE NOT anulado
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.gasto           WHERE NOT anulado AND medio_pago_id IS NOT NULL
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.compra_gasolina WHERE NOT anulado AND medio_pago_id IS NOT NULL
)
SELECT jornada_id, medio_pago_id, sum(valor) AS valor_esperado
FROM mov
GROUP BY jornada_id, medio_pago_id;
GRANT SELECT ON alquiler.v_esperado_caja TO app_runtime, app_reportes;
