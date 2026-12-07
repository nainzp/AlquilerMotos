-- migrate:up
-- D-14 · SRS 9.1: la solicitud de carga crea el archivo «pendiente» y la confirmación lo valida. El DDL
-- no tiene dónde marcarlo y app_runtime no puede borrar archivos. NULL = pendiente de confirmar; las
-- filas que el servidor crea ya verificadas (PDF) toman la hora de inserción por defecto.
SET search_path TO alquiler, public;

ALTER TABLE archivo ADD COLUMN confirmado_en TIMESTAMPTZ DEFAULT now();
COMMENT ON COLUMN archivo.confirmado_en IS 'NULL = pendiente de confirmar (SRS 9.1, D-14)';

RESET search_path;

-- migrate:down
ALTER TABLE alquiler.archivo DROP COLUMN confirmado_en;
