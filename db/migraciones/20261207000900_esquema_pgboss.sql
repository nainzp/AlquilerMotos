-- migrate:up
-- R-14 · Cola de trabajos pg-boss sobre la misma base (T050). pg-boss crea y migra sus tablas al
-- arrancar, así que el esquema pertenece al rol de la API.
-- En PostgreSQL 16+ un propietario que no es superusuario (Neon y otros servicios gestionados) crea el
-- rol, pero no puede asignarle un esquema sin poder asumirlo (SET ROLE).
DO $$
BEGIN
  IF NOT pg_has_role(current_user, 'app_runtime', 'SET') THEN
    EXECUTE format('GRANT app_runtime TO %I', current_user);
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION app_runtime;

-- migrate:down
DROP SCHEMA IF EXISTS pgboss CASCADE;
