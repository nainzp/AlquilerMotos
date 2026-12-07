-- migrate:up
-- P-L (respuesta del cliente, 7-dic-2026): la empresa retiene el ahorro voluntario del motorista y se
-- lo entrega cuando lo pide. La liquidación lo registra en una línea de beneficiario propia. El valor
-- nuevo del enum va solo en esta migración: PostgreSQL no deja usarlo en la misma transacción.
ALTER TYPE alquiler.tipo_beneficiario ADD VALUE IF NOT EXISTS 'ahorro_motorista';

-- migrate:down
-- PostgreSQL no permite quitar un valor de un enum. La reversión de 20261207001100 deja de usarlo.
SELECT 1;
