-- migrate:up
-- Datos de la empresa y logo, configurables desde la oficina (personalización, O-20 «Empresa y marca»).
-- Los muestran la pantalla de ingreso, los encabezados de las tres experiencias, el aviso de privacidad de
-- M-04 y los PDF. Reemplazan los parámetros `privacidad.*` (20261219000200): no dependen de una fecha ni se
-- congelan en la jornada, así que viven en una fila única y se copian aquí antes de borrarlos.
--
-- El logo va en su propia tabla: la auditoría registra el cambio por `empresa.logo_version` y
-- `empresa.logo_sha256`, sin copiar los bytes de la imagen en `auditoria.registro`.
SET search_path TO alquiler, public;

CREATE TABLE alquiler.empresa (
  id               SMALLINT     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nombre_comercial VARCHAR(60)  NOT NULL CHECK (btrim(nombre_comercial) <> ''),
  eslogan          VARCHAR(80)  NOT NULL DEFAULT '',
  razon_social     VARCHAR(120) NOT NULL DEFAULT '',
  nit              VARCHAR(40)  NOT NULL DEFAULT '',
  direccion        VARCHAR(160) NOT NULL DEFAULT '',
  telefono         VARCHAR(40)  NOT NULL DEFAULT '',
  correo           VARCHAR(120) NOT NULL DEFAULT '',
  contacto_datos   VARCHAR(120) NOT NULL DEFAULT '',     -- canal para solicitudes de datos personales
  logo_version     INTEGER      NOT NULL DEFAULT 0 CHECK (logo_version >= 0),  -- sube en cada cambio
  logo_sha256      CHAR(64),                              -- NULL = sin logo
  version          INTEGER      NOT NULL DEFAULT 1 CHECK (version > 0),
  actualizado_en   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  actualizado_por  UUID REFERENCES alquiler.usuario (id)
);

CREATE TABLE alquiler.empresa_logo (
  id        SMALLINT    PRIMARY KEY DEFAULT 1 CHECK (id = 1) REFERENCES alquiler.empresa (id),
  mime      VARCHAR(20) NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  datos     BYTEA       NOT NULL CHECK (octet_length(datos) BETWEEN 1 AND 524288),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_empresa_auditar AFTER INSERT OR UPDATE OR DELETE ON alquiler.empresa
  FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar();
CREATE TRIGGER trg_empresa_actualizado BEFORE UPDATE ON alquiler.empresa
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_tocar_actualizado();

GRANT SELECT, INSERT, UPDATE ON alquiler.empresa TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON alquiler.empresa_logo TO app_runtime;
GRANT SELECT ON alquiler.empresa, alquiler.empresa_logo TO app_reportes;

-- Fila única, con lo que ya estuviera en los parámetros de privacidad.
INSERT INTO alquiler.empresa (nombre_comercial, eslogan, razon_social, nit, contacto_datos)
SELECT 'Malibú Sky',
       'Alquiler de motos acuáticas',
       left(coalesce((SELECT valor #>> '{}' FROM alquiler.parametro WHERE clave = 'privacidad.razon_social'
                       ORDER BY vigente_desde DESC LIMIT 1), ''), 120),
       left(coalesce((SELECT valor #>> '{}' FROM alquiler.parametro WHERE clave = 'privacidad.nit'
                       ORDER BY vigente_desde DESC LIMIT 1), ''), 40),
       left(coalesce((SELECT valor #>> '{}' FROM alquiler.parametro WHERE clave = 'privacidad.contacto'
                       ORDER BY vigente_desde DESC LIMIT 1), ''), 120);

DELETE FROM alquiler.parametro
 WHERE clave IN ('privacidad.razon_social', 'privacidad.nit', 'privacidad.contacto');

RESET search_path;

-- migrate:down
SET search_path TO alquiler, public;

INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde)
SELECT v.clave, to_jsonb(v.valor), v.descripcion, DATE '2026-12-07'
FROM alquiler.empresa e
CROSS JOIN LATERAL (VALUES
  ('privacidad.razon_social', e.razon_social, 'Razón social del responsable del tratamiento (Ley 1581 de 2012)'),
  ('privacidad.nit', e.nit, 'NIT del responsable del tratamiento (Ley 1581 de 2012)'),
  ('privacidad.contacto', e.contacto_datos, 'Correo o canal de contacto para solicitudes de datos personales (Ley 1581 de 2012)')
) AS v(clave, valor, descripcion)
WHERE EXISTS (SELECT 1 FROM alquiler.parametro)
  AND NOT EXISTS (SELECT 1 FROM alquiler.parametro p WHERE p.clave = v.clave);

DROP TABLE IF EXISTS alquiler.empresa_logo;
DROP TABLE IF EXISTS alquiler.empresa;

RESET search_path;
