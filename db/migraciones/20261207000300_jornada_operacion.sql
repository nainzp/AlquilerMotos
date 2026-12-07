-- migrate:up
-- T016 · Dispositivos, archivos, jornada, servicios, pagos, dron, gasolina, gastos y novedades
-- Fuente: SRS v1.3, sección 6.3. Copiado literal salvo los ajustes marcados con «D-n» (data-model.md §2).
SET search_path TO alquiler, public;

-- ---------------------------------------------------------------------
-- Dispositivos y archivos
-- ---------------------------------------------------------------------
CREATE TABLE dispositivo (
  id              UUID PRIMARY KEY,                     -- generado por la PWA al instalarse
  nombre          VARCHAR(80) NOT NULL,
  usuario_id      UUID REFERENCES usuario(id),          -- último usuario activo
  user_agent      TEXT,
  version_app     VARCHAR(20),
  ultimo_latido   TIMESTAMPTZ,
  pendientes      INTEGER NOT NULL DEFAULT 0 CHECK (pendientes >= 0),
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE archivo (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo            tipo_archivo NOT NULL,
  clave_objeto    TEXT         NOT NULL UNIQUE,         -- ruta en el bucket privado
  nombre_original VARCHAR(200),
  mime            VARCHAR(60)  NOT NULL
                  CHECK (mime IN ('image/jpeg','image/png','image/webp','application/pdf')),
  tamano_bytes    INTEGER      NOT NULL CHECK (tamano_bytes > 0 AND tamano_bytes <= 10485760),
  sha256          CHAR(64)     NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  subido_por      UUID REFERENCES usuario(id),
  subido_en       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Jornada
-- ---------------------------------------------------------------------
CREATE TABLE jornada (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha                   DATE           NOT NULL UNIQUE,      -- fecha local America/Bogota
  estado                  estado_jornada NOT NULL DEFAULT 'abierta',
  planillero_id           UUID REFERENCES empleado(id),
  parametros_snapshot     JSONB          NOT NULL,             -- parámetros, planes y tramos vigentes
  precio_real_galon       NUMERIC(14,2)  CHECK (precio_real_galon IS NULL OR precio_real_galon > 0),  -- RF-025
  precio_real_motivo      VARCHAR(300),                        -- si se corrigió el valor sugerido
  version_liquidacion     SMALLINT       NOT NULL DEFAULT 0 CHECK (version_liquidacion >= 0),
  version                 INTEGER        NOT NULL DEFAULT 1,  -- D-1: control de concurrencia optimista (RNF-06)
  apertura_forzada_motivo TEXT,
  abierta_por             UUID NOT NULL REFERENCES usuario(id),
  abierta_en              TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrada_en              TIMESTAMPTZ,
  actualizado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_jornada_cierre CHECK ((estado = 'cerrada') = (cerrada_en IS NOT NULL))
);

CREATE TABLE jornada_moto (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id           UUID NOT NULL REFERENCES jornada(id),
  moto_id              UUID NOT NULL REFERENCES moto(id),
  estado               estado_moto_jornada NOT NULL DEFAULT 'disponible',
  gasolina_inicial_pct SMALLINT NOT NULL CHECK (gasolina_inicial_pct BETWEEN 0 AND 100),
  motorista_id         UUID REFERENCES empleado(id),
  observacion          VARCHAR(300),
  actualizado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_jornada_moto UNIQUE (jornada_id, moto_id),
  CONSTRAINT ck_jornada_moto_obs CHECK (estado NOT IN ('mantenimiento','fuera_servicio') OR observacion IS NOT NULL)
);

-- ---------------------------------------------------------------------
-- Servicios, pagos y dron
-- ---------------------------------------------------------------------
CREATE TABLE servicio (
  id                  UUID PRIMARY KEY,                      -- UUID generado por el dispositivo
  jornada_id          UUID     NOT NULL REFERENCES jornada(id),
  moto_id             UUID     NOT NULL REFERENCES moto(id),
  plan_tarifa_id      INTEGER  NOT NULL REFERENCES plan_tarifa(id),
  minutos_adicionales SMALLINT NOT NULL DEFAULT 0 CHECK (minutos_adicionales BETWEEN 0 AND 480),
  minutos_contratados SMALLINT NOT NULL CHECK (minutos_contratados > minutos_adicionales),  -- plan + adicionales
  valor_plan          monto    NOT NULL CHECK (valor_plan > 0),
  valor_minuto        monto    NOT NULL,                       -- tarifa.valor_minuto: adicionales y exceso
  valor_adicional     monto    NOT NULL DEFAULT 0,             -- RN-01
  motorista_id        UUID     NOT NULL REFERENCES empleado(id),
  vendedor_id         UUID     REFERENCES empleado(id),
  cliente_nombre      VARCHAR(120),
  cliente_telefono    telefono,
  personas            SMALLINT NOT NULL DEFAULT 1 CHECK (personas BETWEEN 1 AND 3),
  estado              estado_servicio NOT NULL DEFAULT 'vendido',
  salida_en           TIMESTAMPTZ,
  llegada_en          TIMESTAMPTZ,
  salida_origen       origen_hora,                           -- D-9: nulo mientras no haya salida
  llegada_origen      origen_hora,                           -- D-9: nulo mientras no haya llegada
  minutos_reales      INTEGER CHECK (minutos_reales >= 0),
  minutos_exceso      INTEGER  NOT NULL DEFAULT 0 CHECK (minutos_exceso >= 0),
  valor_exceso        monto    NOT NULL DEFAULT 0,
  valor_ajuste        monto_signo NOT NULL DEFAULT 0,
  valor_total         NUMERIC(14,2) GENERATED ALWAYS AS (valor_plan + valor_adicional + valor_exceso + valor_ajuste) STORED,
  anulado_motivo      TEXT,
  anulado_por         UUID REFERENCES usuario(id),
  autorizado_por      UUID REFERENCES usuario(id),
  anulado_en          TIMESTAMPTZ,
  dispositivo_id      UUID REFERENCES dispositivo(id),
  version             INTEGER NOT NULL DEFAULT 1,             -- control de concurrencia optimista
  creado_en           TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por          UUID REFERENCES usuario(id),
  actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por     UUID REFERENCES usuario(id),
  CONSTRAINT ck_servicio_total_no_negativo CHECK (valor_plan + valor_adicional + valor_exceso + valor_ajuste >= 0),
  CONSTRAINT ck_servicio_adicional CHECK ((minutos_adicionales = 0) = (valor_adicional = 0)),
  CONSTRAINT ck_servicio_exceso    CHECK (valor_exceso = minutos_exceso * valor_minuto),
  CONSTRAINT ck_servicio_llegada CHECK (llegada_en IS NULL OR (salida_en IS NOT NULL AND llegada_en > salida_en)),
  CONSTRAINT ck_servicio_salida_estado CHECK (estado NOT IN ('en_agua','finalizado','liquidado') OR salida_en IS NOT NULL),
  CONSTRAINT ck_servicio_llegada_estado CHECK (estado NOT IN ('finalizado','liquidado') OR llegada_en IS NOT NULL),
  CONSTRAINT ck_servicio_anulado CHECK (
    (estado = 'anulado') = (anulado_en IS NOT NULL AND anulado_por IS NOT NULL
                            AND length(coalesce(anulado_motivo,'')) >= 15))
);

CREATE TABLE registro_dron (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id       UUID NOT NULL REFERENCES jornada(id),
  operador_nombre  VARCHAR(120) NOT NULL,
  descripcion      VARCHAR(200),
  valor_producido  monto NOT NULL CHECK (valor_producido > 0),
  pct_empresa      porcentaje NOT NULL,
  valor_empresa    NUMERIC(14,2) GENERATED ALWAYS AS (round(valor_producido * pct_empresa / 100, 0)) STORED,
  valor_operador   NUMERIC(14,2) GENERATED ALWAYS AS (valor_producido - round(valor_producido * pct_empresa / 100, 0)) STORED,
  recaudo_en_caja  BOOLEAN NOT NULL,
  anulado          BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo   TEXT,
  anulado_por      UUID REFERENCES usuario(id),
  anulado_en       TIMESTAMPTZ,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por       UUID REFERENCES usuario(id),
  CONSTRAINT ck_dron_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

CREATE TABLE pago (
  id               UUID PRIMARY KEY,                         -- UUID del dispositivo
  jornada_id       UUID NOT NULL REFERENCES jornada(id),
  servicio_id      UUID REFERENCES servicio(id),
  registro_dron_id UUID REFERENCES registro_dron(id),
  concepto         concepto_pago NOT NULL,
  medio_pago_id    SMALLINT NOT NULL REFERENCES medio_pago(id),
  valor            monto NOT NULL CHECK (valor > 0),
  referencia       VARCHAR(60) CHECK (referencia IS NULL OR length(referencia) >= 4),
  comprobante_id   UUID REFERENCES archivo(id),
  anulado          BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo   TEXT,
  anulado_por      UUID REFERENCES usuario(id),
  anulado_en       TIMESTAMPTZ,
  dispositivo_id   UUID REFERENCES dispositivo(id),
  registrado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por   UUID REFERENCES usuario(id),
  CONSTRAINT ck_pago_origen CHECK (num_nonnulls(servicio_id, registro_dron_id) = 1),
  CONSTRAINT ck_pago_concepto CHECK ((concepto = 'dron') = (registro_dron_id IS NOT NULL)),
  CONSTRAINT ck_pago_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

-- ---------------------------------------------------------------------
-- Gasolina, gastos y novedades
-- ---------------------------------------------------------------------
CREATE TABLE tanqueo (
  id              UUID PRIMARY KEY,
  jornada_id      UUID NOT NULL REFERENCES jornada(id),
  moto_id         UUID NOT NULL REFERENCES moto(id),
  galones         NUMERIC(6,2) NOT NULL CHECK (galones > 0),
  precio_galon    monto NOT NULL CHECK (precio_galon > 0),    -- precio fijo del snapshot (gasolina.precio_fijo_galon)
  valor           NUMERIC(14,2) GENERATED ALWAYS AS (round(galones * precio_galon, 0)) STORED,
  recibo_id       UUID REFERENCES archivo(id),
  aprobado_por    UUID REFERENCES usuario(id),
  aprobado_en     TIMESTAMPTZ,
  anulado         BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo  TEXT,
  anulado_por     UUID REFERENCES usuario(id),
  anulado_en      TIMESTAMPTZ,
  dispositivo_id  UUID REFERENCES dispositivo(id),
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por  UUID REFERENCES usuario(id),
  CONSTRAINT ck_tanqueo_aprobacion CHECK ((aprobado_por IS NULL) = (aprobado_en IS NULL)),
  CONSTRAINT ck_tanqueo_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

CREATE TABLE compra_gasolina (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id      UUID NOT NULL REFERENCES jornada(id),
  galones         NUMERIC(7,2) NOT NULL CHECK (galones > 0),
  valor           monto NOT NULL CHECK (valor > 0),
  proveedor       VARCHAR(80),
  medio_pago_id   SMALLINT REFERENCES medio_pago(id),         -- NULL = no sale de la caja
  soporte_id      UUID REFERENCES archivo(id),
  anulado         BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo  TEXT,
  anulado_por     UUID REFERENCES usuario(id),
  anulado_en      TIMESTAMPTZ,
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por  UUID REFERENCES usuario(id),
  CONSTRAINT ck_compra_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

CREATE TABLE gasto (
  id              UUID PRIMARY KEY,
  jornada_id      UUID NOT NULL REFERENCES jornada(id),
  tipo_gasto_id   SMALLINT NOT NULL REFERENCES tipo_gasto(id),
  moto_id         UUID REFERENCES moto(id),                   -- obligatoria si el tipo entra en la liquidación (trigger)
  valor           monto NOT NULL CHECK (valor > 0),
  descripcion     VARCHAR(200) NOT NULL CHECK (length(btrim(descripcion)) >= 3),
  medio_pago_id   SMALLINT REFERENCES medio_pago(id),         -- NULL = no sale de la caja
  soporte_id      UUID REFERENCES archivo(id),
  anulado         BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo  TEXT,
  anulado_por     UUID REFERENCES usuario(id),
  anulado_en      TIMESTAMPTZ,
  dispositivo_id  UUID REFERENCES dispositivo(id),
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por  UUID REFERENCES usuario(id),
  CONSTRAINT ck_gasto_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

CREATE TABLE novedad (
  id                    UUID PRIMARY KEY,
  jornada_id            UUID NOT NULL REFERENCES jornada(id),
  tipo_novedad_id       SMALLINT NOT NULL REFERENCES tipo_novedad(id),
  moto_id               UUID REFERENCES moto(id),
  servicio_id           UUID REFERENCES servicio(id),
  medio_pago_id         SMALLINT REFERENCES medio_pago(id),   -- para descuadres de caja
  responsable_empleado  UUID REFERENCES empleado(id),
  responsable_usuario   UUID REFERENCES usuario(id),
  descripcion           TEXT NOT NULL CHECK (length(descripcion) BETWEEN 10 AND 1000),
  valor_ajuste          monto_signo NOT NULL DEFAULT 0,
  estado                estado_novedad NOT NULL DEFAULT 'reportada',
  reportado_por         UUID NOT NULL REFERENCES usuario(id),
  reportado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  resuelto_por          UUID REFERENCES usuario(id),
  resuelto_en           TIMESTAMPTZ,
  comentario_resolucion VARCHAR(500),
  dispositivo_id        UUID REFERENCES dispositivo(id),
  CONSTRAINT ck_novedad_resolucion CHECK ((estado = 'reportada') = (resuelto_en IS NULL))
);

CREATE TABLE novedad_archivo (
  novedad_id UUID NOT NULL REFERENCES novedad(id),
  archivo_id UUID NOT NULL REFERENCES archivo(id),
  PRIMARY KEY (novedad_id, archivo_id)
);

RESET search_path;

-- migrate:down
