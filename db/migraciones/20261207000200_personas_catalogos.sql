-- migrate:up
-- T015 · Usuarios, dueños, empleados, flota, catálogos y configuración con vigencia
-- Fuente: SRS v1.3, sección 6.3. Copiado literal salvo los ajustes marcados con «D-n» (data-model.md §2).
SET search_path TO alquiler, public;

-- ---------------------------------------------------------------------
-- Seguridad y personas
-- ---------------------------------------------------------------------
CREATE TABLE usuario (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario            CITEXT       NOT NULL UNIQUE CHECK (usuario ~ '^[A-Za-z0-9._]{3,40}$'),
  nombre_completo    VARCHAR(120) NOT NULL CHECK (length(btrim(nombre_completo)) >= 3),
  email              CITEXT UNIQUE,
  telefono           telefono,
  rol                rol_usuario  NOT NULL,
  password_hash      TEXT         NOT NULL,            -- Argon2id
  pin_hash           TEXT,                             -- Argon2id, solo roles de playa
  debe_cambiar_clave BOOLEAN      NOT NULL DEFAULT true,
  intentos_fallidos  SMALLINT     NOT NULL DEFAULT 0 CHECK (intentos_fallidos >= 0),
  bloqueado_hasta    TIMESTAMPTZ,
  ultimo_acceso      TIMESTAMPTZ,
  activo             BOOLEAN      NOT NULL DEFAULT true,
  creado_en          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  creado_por         UUID REFERENCES usuario(id),
  actualizado_en     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  actualizado_por    UUID REFERENCES usuario(id)
);

CREATE TABLE dueno (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_completo  VARCHAR(120) NOT NULL CHECK (length(btrim(nombre_completo)) >= 3),
  tipo_documento   VARCHAR(4)   NOT NULL CHECK (tipo_documento IN ('CC','CE','NIT','PP')),
  numero_documento VARCHAR(20)  NOT NULL CHECK (numero_documento ~ '^[0-9A-Za-z-]{4,20}$'),
  telefono         telefono,
  email            CITEXT,
  banco            VARCHAR(60),
  tipo_cuenta      VARCHAR(10) CHECK (tipo_cuenta IN ('ahorros','corriente','billetera')),
  numero_cuenta    VARCHAR(30),
  usuario_id       UUID UNIQUE REFERENCES usuario(id),
  activo           BOOLEAN NOT NULL DEFAULT true,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por       UUID REFERENCES usuario(id),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por  UUID REFERENCES usuario(id),
  CONSTRAINT uq_dueno_documento UNIQUE (tipo_documento, numero_documento),
  CONSTRAINT ck_dueno_cuenta CHECK (banco IS NULL OR numero_cuenta IS NOT NULL)
);

CREATE TABLE empleado (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_completo  VARCHAR(120)   NOT NULL CHECK (length(btrim(nombre_completo)) >= 3),
  tipo_documento   VARCHAR(4)     NOT NULL CHECK (tipo_documento IN ('CC','CE','PP','PPT')),
  numero_documento VARCHAR(20)    NOT NULL,
  telefono         telefono,
  cargo            cargo_empleado NOT NULL,
  banco            VARCHAR(60),
  tipo_cuenta      VARCHAR(10) CHECK (tipo_cuenta IN ('ahorros','corriente','billetera')),
  numero_cuenta    VARCHAR(30),
  usuario_id       UUID UNIQUE REFERENCES usuario(id),
  activo           BOOLEAN NOT NULL DEFAULT true,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por       UUID REFERENCES usuario(id),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por  UUID REFERENCES usuario(id),
  CONSTRAINT uq_empleado_documento UNIQUE (tipo_documento, numero_documento)
);

-- ---------------------------------------------------------------------
-- Flota y catálogos
-- ---------------------------------------------------------------------
CREATE TABLE moto (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre               CITEXT       NOT NULL UNIQUE,
  codigo               VARCHAR(10)  NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9]{2,10}$'),
  dueno_id             UUID         NOT NULL REFERENCES dueno(id),
  matricula            VARCHAR(20)  UNIQUE,
  marca                VARCHAR(40),
  modelo               VARCHAR(40),
  anio                 SMALLINT CHECK (anio BETWEEN 1990 AND 2100),
  capacidad_tanque_gal NUMERIC(5,2) NOT NULL CHECK (capacidad_tanque_gal > 0),
  horometro            NUMERIC(9,1) NOT NULL DEFAULT 0 CHECK (horometro >= 0),
  porcentaje_empresa   porcentaje,                         -- NULL = usa el global
  activo               BOOLEAN NOT NULL DEFAULT true,
  notas                VARCHAR(500),
  creado_en            TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por           UUID REFERENCES usuario(id),
  actualizado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por      UUID REFERENCES usuario(id),
  -- Nombre canónico: mayúsculas y espacios simples ("MISS NATALY II")
  CONSTRAINT ck_moto_nombre_canonico
    CHECK (nombre::text = upper(regexp_replace(btrim(nombre::text), '\s+', ' ', 'g')))
);

CREATE TABLE medio_pago (
  id                  SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo              VARCHAR(20) NOT NULL UNIQUE,
  nombre              VARCHAR(40) NOT NULL UNIQUE,
  es_efectivo         BOOLEAN NOT NULL DEFAULT false,
  requiere_referencia BOOLEAN NOT NULL DEFAULT true,
  requiere_soporte_cierre BOOLEAN NOT NULL DEFAULT false,
  orden               SMALLINT NOT NULL DEFAULT 0,
  activo              BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE tipo_gasto (
  id                  SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo              VARCHAR(20) NOT NULL UNIQUE,
  nombre              VARCHAR(60) NOT NULL,
  columna_liquidacion VARCHAR(12) CHECK (columna_liquidacion IN ('otros_playa','almuerzo')), -- NULL = no entra
  activo              BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE tipo_novedad (
  id                   SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo               VARCHAR(20) NOT NULL UNIQUE,
  nombre               VARCHAR(60) NOT NULL,
  requiere_foto        BOOLEAN NOT NULL DEFAULT false,
  permite_ajuste_valor BOOLEAN NOT NULL DEFAULT false,
  activo               BOOLEAN NOT NULL DEFAULT true
);

-- ---------------------------------------------------------------------
-- Configuración con vigencia
-- ---------------------------------------------------------------------
CREATE TABLE parametro (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clave          VARCHAR(60) NOT NULL CHECK (clave ~ '^[a-z_]+\.[a-z0-9_]+$'),  -- D-12: admite dígitos tras el punto (tarifa.repite_bloque_60)
  valor          JSONB       NOT NULL,
  descripcion    VARCHAR(200),
  vigente_desde  DATE        NOT NULL,
  vigente_hasta  DATE,                                   -- exclusiva; NULL = indefinida
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por     UUID REFERENCES usuario(id),
  CONSTRAINT ck_parametro_vigencia CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  CONSTRAINT ex_parametro_solape EXCLUDE USING gist
    (clave WITH =, daterange(vigente_desde, vigente_hasta, '[)') WITH &&)
);

CREATE TABLE plan_tarifa (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre         VARCHAR(40) NOT NULL,
  minutos        SMALLINT    NOT NULL CHECK (minutos BETWEEN 1 AND 480),
  valor          monto       NOT NULL CHECK (valor > 0),
  vigente_desde  DATE        NOT NULL,
  vigente_hasta  DATE,
  activo         BOOLEAN     NOT NULL DEFAULT true,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por     UUID REFERENCES usuario(id),
  CONSTRAINT ck_plan_vigencia CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  CONSTRAINT ex_plan_solape EXCLUDE USING gist
    (minutos WITH =, daterange(vigente_desde, vigente_hasta, '[)') WITH &&) WHERE (activo)
);

CREATE TABLE tramo_pago_planillera (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  minutos_desde  INTEGER NOT NULL CHECK (minutos_desde >= 1),
  minutos_hasta  INTEGER NOT NULL,
  valor          monto   NOT NULL,
  vigente_desde  DATE    NOT NULL,
  vigente_hasta  DATE,
  CONSTRAINT ck_tramo_rango CHECK (minutos_hasta >= minutos_desde),
  CONSTRAINT ck_tramo_vigencia CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  CONSTRAINT ex_tramo_solape EXCLUDE USING gist
    (int4range(minutos_desde, minutos_hasta, '[]') WITH &&,
     daterange(vigente_desde, vigente_hasta, '[)') WITH &&)
);

RESET search_path;

-- migrate:down
