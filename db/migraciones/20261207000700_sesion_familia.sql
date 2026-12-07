-- migrate:up
-- D-13 · Familia de tokens de renovación (RF-058, CP-21). El DDL del SRS guarda un token por fila en
-- `sesion`, pero no tiene cómo reconocer un token ya rotado ni a qué familia pertenece. Cada fila es
-- un token; al rotarlo se marca `reemplazada_en` y el nuevo hereda `familia_id`. Si llega un token con
-- `reemplazada_en` no nulo (reutilización), se revoca toda la familia.
ALTER TABLE alquiler.sesion
  ADD COLUMN familia_id     UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN reemplazada_en TIMESTAMPTZ;

CREATE INDEX ix_sesion_familia ON alquiler.sesion (familia_id) WHERE revocada_en IS NULL;

-- migrate:down
