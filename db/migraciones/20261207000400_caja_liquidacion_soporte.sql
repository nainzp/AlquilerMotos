-- migrate:up
-- T017 · Caja, firmas, liquidación, sincronización, sesiones, notificaciones y auditoría
-- Fuente: SRS v1.3, sección 6.3. Copiado literal salvo los ajustes marcados con «D-n» (data-model.md §2).
SET search_path TO alquiler, public;

-- ---------------------------------------------------------------------
-- Caja, firmas y liquidación
-- ---------------------------------------------------------------------
CREATE TABLE cierre_caja (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id       UUID NOT NULL UNIQUE REFERENCES jornada(id),
  total_vendido    monto NOT NULL DEFAULT 0,
  total_dron       monto NOT NULL DEFAULT 0,
  total_egresos    monto NOT NULL DEFAULT 0,
  total_esperado   monto_signo NOT NULL DEFAULT 0,
  total_contado    monto NOT NULL DEFAULT 0,
  diferencia_total NUMERIC(14,2) GENERATED ALWAYS AS (total_contado - total_esperado) STORED,
  observaciones    VARCHAR(1000),
  preparado_por    UUID REFERENCES usuario(id),
  preparado_en     TIMESTAMPTZ,
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cierre_caja_medio (
  cierre_caja_id UUID     NOT NULL REFERENCES cierre_caja(id),
  jornada_id     UUID     NOT NULL REFERENCES jornada(id),   -- redundante, para el trigger de bloqueo
  medio_pago_id  SMALLINT NOT NULL REFERENCES medio_pago(id),
  valor_esperado monto_signo NOT NULL,
  valor_contado  monto,
  diferencia     NUMERIC(14,2) GENERATED ALWAYS AS (valor_contado - valor_esperado) STORED,
  soporte_id     UUID REFERENCES archivo(id),
  novedad_id     UUID REFERENCES novedad(id),                -- novedad de descuadre
  PRIMARY KEY (cierre_caja_id, medio_pago_id)
);

CREATE TABLE firma_jornada (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id          UUID NOT NULL REFERENCES jornada(id),
  version_liquidacion SMALLINT NOT NULL,
  etapa               etapa_firma NOT NULL,
  usuario_id          UUID NOT NULL REFERENCES usuario(id),
  firmado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  hash_resumen        CHAR(64) NOT NULL CHECK (hash_resumen ~ '^[0-9a-f]{64}$'),
  comentario          VARCHAR(500),
  vigente             BOOLEAN NOT NULL DEFAULT true,
  invalidada_en       TIMESTAMPTZ,
  invalidada_motivo   VARCHAR(300),
  CONSTRAINT ck_firma_invalidada CHECK (vigente = (invalidada_en IS NULL))
);

CREATE TABLE liquidacion_moto (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id         UUID NOT NULL REFERENCES jornada(id),
  moto_id            UUID NOT NULL REFERENCES moto(id),
  version            SMALLINT NOT NULL CHECK (version >= 1),
  vigente            BOOLEAN  NOT NULL DEFAULT true,
  servicios          INTEGER  NOT NULL CHECK (servicios >= 0),
  minutos_facturados INTEGER  NOT NULL CHECK (minutos_facturados >= 0),
  valor_venta        monto NOT NULL,
  pct_empresa        porcentaje NOT NULL,
  ingreso_empresa    monto NOT NULL,
  neto               monto NOT NULL,
  galones            NUMERIC(7,2) NOT NULL CHECK (galones >= 0),
  gasolina           monto NOT NULL,                          -- galones × precio fijo (RN-08)
  otros_playa        monto NOT NULL,
  planillera         monto NOT NULL,
  almuerzo           monto NOT NULL,
  base_calculo       monto_signo NOT NULL,
  motorista          monto NOT NULL,                          -- comisión 20 % (bruto)
  mantenimiento      monto NOT NULL,                          -- 10 % del motorista, descontado de su pago
  motorista_neto     monto NOT NULL,                          -- lo que se transfiere a los motoristas
  ingreso_dueno      monto_signo NOT NULL,
  parametros         JSONB NOT NULL,                          -- valores usados en el cálculo
  hash_calculo       CHAR(64) NOT NULL,
  calculado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_liq_moto_version UNIQUE (jornada_id, moto_id, version),
  CONSTRAINT ck_liq_neto        CHECK (neto = valor_venta - ingreso_empresa),
  CONSTRAINT ck_liq_base        CHECK (base_calculo = neto - gasolina - otros_playa - planillera - almuerzo),
  CONSTRAINT ck_liq_dueno       CHECK (ingreso_dueno = base_calculo - motorista),
  CONSTRAINT ck_liq_motorista   CHECK (motorista_neto = motorista - mantenimiento),
  CONSTRAINT ck_liq_identidad   CHECK (valor_venta = ingreso_empresa + gasolina + otros_playa + planillera
                                                     + almuerzo + motorista + ingreso_dueno)
);

CREATE TABLE liquidacion_beneficiario (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id            UUID NOT NULL REFERENCES jornada(id),
  version               SMALLINT NOT NULL CHECK (version >= 1),
  vigente               BOOLEAN NOT NULL DEFAULT true,
  tipo                  tipo_beneficiario NOT NULL,
  dueno_id              UUID REFERENCES dueno(id),
  empleado_id           UUID REFERENCES empleado(id),
  moto_id               UUID REFERENCES moto(id),             -- para fondo de mantenimiento
  operador_nombre       VARCHAR(120),
  valor                 monto_signo NOT NULL,
  delta_version_anterior monto_signo NOT NULL DEFAULT 0,
  estado_transferencia  estado_transferencia NOT NULL DEFAULT 'pendiente',
  referencia            VARCHAR(60),
  transferido_por       UUID REFERENCES usuario(id),
  transferido_en        TIMESTAMPTZ,
  comprobante_id        UUID REFERENCES archivo(id),
  motivo_retencion      VARCHAR(300),
  CONSTRAINT ck_benef_dueno     CHECK ((tipo = 'dueno') = (dueno_id IS NOT NULL)),
  CONSTRAINT ck_benef_empleado  CHECK ((tipo IN ('motorista','planillero')) = (empleado_id IS NOT NULL)),
  CONSTRAINT ck_benef_fondo     CHECK ((tipo = 'fondo_mantenimiento') = (moto_id IS NOT NULL)),
  CONSTRAINT ck_benef_dron      CHECK ((tipo = 'operador_dron') = (operador_nombre IS NOT NULL)),
  CONSTRAINT ck_benef_transfer  CHECK (estado_transferencia <> 'transferido'
                                      OR (referencia IS NOT NULL AND transferido_en IS NOT NULL AND valor > 0)),
  CONSTRAINT ck_benef_retenido  CHECK (estado_transferencia <> 'retenido' OR motivo_retencion IS NOT NULL)
);

CREATE TABLE jornada_motorista (                               -- RN-24: ahorro y firma por motorista
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id         UUID NOT NULL REFERENCES jornada(id),
  empleado_id        UUID NOT NULL REFERENCES empleado(id),
  ahorro_voluntario  monto NOT NULL DEFAULT 0 CHECK (ahorro_voluntario = round(ahorro_voluntario, 0)),
  firmado_en         TIMESTAMPTZ,
  firmado_por        UUID REFERENCES usuario(id),
  dispositivo_id     UUID REFERENCES dispositivo(id),
  hash_firma         CHAR(64) CHECK (hash_firma IS NULL OR hash_firma ~ '^[0-9a-f]{64}$'),
  actualizado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_jornada_motorista UNIQUE (jornada_id, empleado_id),
  CONSTRAINT ck_jm_firma CHECK ((firmado_en IS NULL) = (hash_firma IS NULL)
                            AND (firmado_en IS NULL) = (firmado_por IS NULL))
);
-- Invalidar la firma (RF-065) = poner en NULL firmado_en, firmado_por y hash_firma; la auditoría guarda la anterior.

CREATE TABLE jornada_reapertura (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id        UUID NOT NULL REFERENCES jornada(id),
  version_anterior  SMALLINT NOT NULL,
  motivo            TEXT NOT NULL CHECK (length(motivo) >= 30),
  autorizado_por    UUID NOT NULL REFERENCES usuario(id),
  reabierta_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Sincronización, sesiones y notificaciones
-- ---------------------------------------------------------------------
CREATE TABLE operacion_sync (
  id              UUID PRIMARY KEY,                           -- clave de idempotencia del dispositivo
  dispositivo_id  UUID NOT NULL REFERENCES dispositivo(id),
  usuario_id      UUID NOT NULL REFERENCES usuario(id),
  tipo            VARCHAR(40) NOT NULL,                       -- p. ej. 'servicio.crear', 'servicio.salida'
  entidad_id      UUID,
  creada_en_disp  TIMESTAMPTZ NOT NULL,                       -- hora del dispositivo (corregida)
  recibida_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  resultado       resultado_sync NOT NULL,
  detalle         JSONB
);

CREATE TABLE sesion (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id     UUID NOT NULL REFERENCES usuario(id),
  dispositivo_id UUID REFERENCES dispositivo(id),
  refresh_hash   CHAR(64) NOT NULL UNIQUE,
  creada_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_en      TIMESTAMPTZ NOT NULL,
  revocada_en    TIMESTAMPTZ,
  ip             INET,
  user_agent     TEXT,
  CONSTRAINT ck_sesion_expira CHECK (expira_en > creada_en)
);

CREATE TABLE notificacion (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  UUID REFERENCES usuario(id),
  rol_destino rol_usuario,
  tipo        VARCHAR(40)  NOT NULL,
  titulo      VARCHAR(120) NOT NULL,
  cuerpo      VARCHAR(500),
  enlace      VARCHAR(200),
  datos       JSONB,
  creada_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  leida_en    TIMESTAMPTZ,
  CONSTRAINT ck_notif_destino CHECK (num_nonnulls(usuario_id, rol_destino) >= 1)
);

-- ---------------------------------------------------------------------
-- Auditoría (solo inserción)
-- ---------------------------------------------------------------------
CREATE TABLE auditoria.registro (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ocurrido_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  tabla          VARCHAR(63) NOT NULL,
  registro_id    TEXT,
  accion         CHAR(1) NOT NULL CHECK (accion IN ('I','U','D')),
  usuario_id     UUID,
  dispositivo_id UUID,
  ip             INET,
  motivo         TEXT,
  antes          JSONB,
  despues        JSONB
);

CREATE TABLE auditoria.evento_seguridad (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ocurrido_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  tipo              VARCHAR(40) NOT NULL,   -- login_ok, login_fallido, bloqueo, acceso_denegado, exportacion, cambio_rol...
  usuario_id        UUID,
  usuario_intentado VARCHAR(60),
  ip                INET,
  user_agent        TEXT,
  detalle           JSONB
);

RESET search_path;

-- migrate:down
