-- migrate:up
-- R-14 · Cola de trabajos pg-boss sobre la misma base (T050). pg-boss crea y migra sus tablas al
-- arrancar, así que el esquema pertenece al rol de la API.
CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION app_runtime;

-- migrate:down
DROP SCHEMA IF EXISTS pgboss CASCADE;
