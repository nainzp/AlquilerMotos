-- migrate:up
-- Contrato de alquiler con firma dibujada y recargo por medio de pago (pedido del cliente, 22-dic-2026).
--
-- 1) Recargo: `medio_pago.recargo_pct` (8 % en el datáfono). Cada pago guarda el porcentaje y el valor que se
--    cobró de más en `pago.recargo`, aparte de `pago.valor`: el saldo, el valor del servicio y toda la
--    liquidación siguen usando `valor`, así que el recargo no llega al motorista ni al dueño. La caja sí lo
--    espera, porque entra por el datáfono.
-- 2) Contrato: uno por servicio, con numeración propia, el texto aceptado y las personas que firman. Es
--    inmutable (app_runtime solo inserta y lee); el tiempo total y la llegada se leen del servicio.
--    Los datos personales y las firmas están solo en `contrato_persona`, que no se copia a la auditoría.
-- 3) `fn_anonimizar_clientes` borra también los datos personales y las firmas del contrato (RNF-17).
SET search_path TO alquiler, public;

-- 1) Recargo por medio de pago ----------------------------------------------------------------------
ALTER TABLE alquiler.medio_pago
  ADD COLUMN recargo_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (recargo_pct BETWEEN 0 AND 100);

ALTER TABLE alquiler.pago
  ADD COLUMN recargo_pct NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (recargo_pct BETWEEN 0 AND 100),
  ADD COLUMN recargo     NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (recargo >= 0),
  ADD CONSTRAINT ck_pago_recargo CHECK (recargo_pct > 0 OR recargo = 0);

ALTER TABLE alquiler.cierre_caja
  ADD COLUMN total_recargos NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_recargos >= 0);

-- El datáfono en las bases que ya tienen los datos iniciales (en una base nueva lo cargan las semillas).
INSERT INTO alquiler.medio_pago (codigo, nombre, es_efectivo, requiere_referencia, requiere_soporte_cierre, orden)
SELECT 'datafono', 'Datáfono', false, true, true, 6
 WHERE EXISTS (SELECT 1 FROM alquiler.medio_pago)
ON CONFLICT (codigo) DO NOTHING;
UPDATE alquiler.medio_pago SET recargo_pct = 8 WHERE codigo = 'datafono';

CREATE OR REPLACE VIEW alquiler.v_esperado_caja AS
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

-- 2) Contrato ---------------------------------------------------------------------------------------
-- Texto del contrato: cada cambio crea una versión nueva y los contratos firmados conservan la suya.
CREATE TABLE alquiler.contrato_plantilla (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  titulo        VARCHAR(120) NOT NULL CHECK (btrim(titulo) <> ''),
  clausulas     TEXT NOT NULL CHECK (length(btrim(clausulas)) BETWEEN 1 AND 10000),
  declaracion   TEXT NOT NULL CHECK (length(btrim(declaracion)) BETWEEN 1 AND 5000),
  instrucciones TEXT NOT NULL CHECK (length(btrim(instrucciones)) BETWEEN 1 AND 1000),
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por    UUID REFERENCES alquiler.usuario (id)
);

CREATE TABLE alquiler.contrato (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero                  BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,   -- puede saltar si una venta falla
  servicio_id             UUID NOT NULL UNIQUE REFERENCES alquiler.servicio (id),
  jornada_id              UUID NOT NULL REFERENCES alquiler.jornada (id),
  plantilla_id            INTEGER NOT NULL REFERENCES alquiler.contrato_plantilla (id),
  moto_id                 UUID NOT NULL REFERENCES alquiler.moto (id),   -- la que se firmó
  minutos_iniciales       SMALLINT NOT NULL CHECK (minutos_iniciales > 0),
  valor_inicial           NUMERIC(14,2) NOT NULL CHECK (valor_inicial >= 0),
  usa_dron                BOOLEAN NOT NULL,
  valor_dron              NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (valor_dron >= 0),
  instrucciones_recibidas BOOLEAN NOT NULL,
  firmado_en              TIMESTAMPTZ NOT NULL,
  hash_contenido          CHAR(64) NOT NULL,
  dispositivo_id          UUID REFERENCES alquiler.dispositivo (id),
  creado_por              UUID NOT NULL REFERENCES alquiler.usuario (id),
  creado_en               TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_contrato_dron CHECK (usa_dron = (valor_dron > 0))
);
CREATE INDEX ix_contrato_jornada ON alquiler.contrato (jornada_id);

-- Orden 0: el usuario que contrata; 1 y 2: sus acompañantes. La firma son trazos (enteros), no una imagen.
CREATE TABLE alquiler.contrato_persona (
  contrato_id      UUID     NOT NULL REFERENCES alquiler.contrato (id),
  orden            SMALLINT NOT NULL CHECK (orden BETWEEN 0 AND 2),
  nombre           VARCHAR(120),
  tipo_documento   VARCHAR(3) CHECK (tipo_documento IN ('CC', 'CE', 'PP', 'TI')),
  numero_documento VARCHAR(20),
  expedido_en      VARCHAR(80),
  edad             SMALLINT CHECK (edad BETWEEN 0 AND 120),
  celular          VARCHAR(20),
  direccion        VARCHAR(160),
  ciudad           VARCHAR(80),
  hospedaje        VARCHAR(120),
  firma            JSONB,
  anonimizado_en   TIMESTAMPTZ,
  PRIMARY KEY (contrato_id, orden),
  CONSTRAINT ck_contrato_persona CHECK (
    anonimizado_en IS NOT NULL
    OR (nombre IS NOT NULL AND tipo_documento IS NOT NULL AND numero_documento IS NOT NULL
        AND (orden > 0 OR firma IS NOT NULL)))
);

CREATE TRIGGER trg_contrato_auditar AFTER INSERT OR UPDATE OR DELETE ON alquiler.contrato
  FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar();
CREATE TRIGGER trg_contrato_bloqueo BEFORE INSERT OR UPDATE OR DELETE ON alquiler.contrato
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_bloquear_jornada_cerrada();
CREATE TRIGGER trg_contrato_plantilla_auditar AFTER INSERT OR UPDATE OR DELETE ON alquiler.contrato_plantilla
  FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar();

-- Firmado, no se cambia: la API solo inserta y lee. La consulta de reportes no ve datos personales.
GRANT SELECT, INSERT ON alquiler.contrato, alquiler.contrato_persona, alquiler.contrato_plantilla TO app_runtime;
GRANT SELECT ON alquiler.contrato, alquiler.contrato_plantilla TO app_reportes;

-- Texto del contrato de papel del cliente. En la copia recibida, el valor de la multa por voltear la moto está
-- tachado: queda señalado para que el administrador lo complete en «Contrato» (O-21).
INSERT INTO alquiler.contrato_plantilla (titulo, clausulas, declaracion, instrucciones) VALUES (
  'Contrato de transporte de moto marina',
  'Durante el cumplimiento de este contrato el usuario se hace responsable del buen uso, correcto manejo y cuidado del bien que utiliza como medio de transporte conforme a las instrucciones que se le han dado y en ningún caso podrá alegar «a mí no me dijeron eso». Significando con esto que será de su exclusiva responsabilidad los daños de las embarcaciones o perjuicios causados a la moto, a terceros y al valor del tiempo que dure la reparación; así también será responsable por las multas a que haya lugar por infringir las leyes marinas, alejarse más de una milla de la playa, manejar sin chaleco, entrar en zona de baño o de embarcaciones menores, hacer trompos o piruetas, conducir bajo estado de embriaguez, y/o conducción del vehículo por menores de edad (sin acompañamiento de un motorista con licencia).

El usuario utilizará su moto marina fuera de la zona señalada por las boyas y dentro del campo visible desde la playa de Playa Blanca. Queda terminantemente prohibido navegar por el sector de El Rodadero, Inca Inca o el Acuario; el incumplimiento de estas normas da lugar a la retención de la moto marina y el usuario no podrá exigir por ningún motivo la devolución de su dinero.

Adicionalmente, si el usuario voltea la moto marina como consecuencia del mal uso, deberá cancelar una multa de [VALOR POR DEFINIR] pesos colombianos, que serán usados para el cambio de aceite y mantenimiento del sistema eléctrico.',
  'Declaro por medio del presente documento que he leído y acepto los términos del contrato, que recibo la moto marina en perfecto estado y que, ante la sociedad, las autoridades colombianas y la empresa MALIBU SKY PLAYABLANCA, me hago directo responsable por los daños que pueda ocasionar durante el tiempo de uso de la moto marina. Doy fe de que los datos suministrados, mi firma y documento de identidad plasmados en este contrato son auténticos y me hago responsable ante las autoridades colombianas por cualquier falsedad al respecto; acepto que este documento se constituya como título valor y en su momento se pueda iniciar un cobro jurídico. En constancia firmo plenamente consciente de la responsabilidad adquirida.',
  'He recibido de manera clara las indicaciones, instrucciones de uso y prevenciones de seguridad por parte de los motoristas y/o personal autorizado de la empresa.'
);

INSERT INTO alquiler.parametro (clave, valor, descripcion, vigente_desde)
SELECT 'contrato.obligatorio', 'true', 'La venta exige el contrato firmado por el cliente', DATE '2026-12-07'
 WHERE EXISTS (SELECT 1 FROM alquiler.parametro)
   AND NOT EXISTS (SELECT 1 FROM alquiler.parametro WHERE clave = 'contrato.obligatorio');

-- 3) Anonimización a los 24 meses, también del contrato -----------------------------------------------
CREATE OR REPLACE FUNCTION alquiler.fn_anonimizar_clientes(p_antes DATE) RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = alquiler, auditoria, pg_catalog AS $$
DECLARE
  v_total INTEGER := 0;
  v_ids   TEXT[];
  v_vacio CONSTANT JSONB := '{"cliente_nombre": null, "cliente_telefono": null}';
BEGIN
  IF p_antes > current_date THEN
    RAISE EXCEPTION 'La fecha de corte (%) no puede ser futura', p_antes USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.motivo', 'Anonimización de datos del cliente a los 24 meses (RNF-17)', true);

  WITH actualizados AS (
    UPDATE alquiler.servicio s
       SET cliente_nombre = NULL, cliente_telefono = NULL
      FROM alquiler.jornada j
     WHERE j.id = s.jornada_id
       AND j.estado = 'cerrada'
       AND j.fecha < p_antes
       AND (s.cliente_nombre IS NOT NULL OR s.cliente_telefono IS NOT NULL)
    RETURNING s.id::text AS id
  )
  SELECT array_agg(id), count(*)::integer INTO v_ids, v_total FROM actualizados;

  UPDATE alquiler.contrato_persona p
     SET nombre = NULL, tipo_documento = NULL, numero_documento = NULL, expedido_en = NULL, edad = NULL,
         celular = NULL, direccion = NULL, ciudad = NULL, hospedaje = NULL, firma = NULL,
         anonimizado_en = now()
    FROM alquiler.contrato c
    JOIN alquiler.jornada j ON j.id = c.jornada_id
   WHERE c.id = p.contrato_id
     AND j.estado = 'cerrada'
     AND j.fecha < p_antes
     AND p.anonimizado_en IS NULL;

  IF coalesce(v_total, 0) > 0 THEN
    -- Sentencia separada: también limpia el campo `antes` de la fila recién insertada por el trigger.
    UPDATE auditoria.registro r
       SET antes   = CASE WHEN r.antes   IS NULL THEN NULL ELSE r.antes   || v_vacio END,
           despues = CASE WHEN r.despues IS NULL THEN NULL ELSE r.despues || v_vacio END
     WHERE r.tabla = 'servicio'
       AND r.registro_id = ANY(v_ids)
       AND (r.antes ->> 'cliente_nombre' IS NOT NULL OR r.antes ->> 'cliente_telefono' IS NOT NULL
            OR r.despues ->> 'cliente_nombre' IS NOT NULL OR r.despues ->> 'cliente_telefono' IS NOT NULL);
  END IF;

  RETURN coalesce(v_total, 0);
END $$;

RESET search_path;

-- migrate:down
SET search_path TO alquiler, public;

CREATE OR REPLACE FUNCTION alquiler.fn_anonimizar_clientes(p_antes DATE) RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = alquiler, auditoria, pg_catalog AS $$
DECLARE
  v_total INTEGER := 0;
  v_ids   TEXT[];
  v_vacio CONSTANT JSONB := '{"cliente_nombre": null, "cliente_telefono": null}';
BEGIN
  IF p_antes > current_date THEN
    RAISE EXCEPTION 'La fecha de corte (%) no puede ser futura', p_antes USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.motivo', 'Anonimización de datos del cliente a los 24 meses (RNF-17)', true);

  WITH actualizados AS (
    UPDATE alquiler.servicio s
       SET cliente_nombre = NULL, cliente_telefono = NULL
      FROM alquiler.jornada j
     WHERE j.id = s.jornada_id
       AND j.estado = 'cerrada'
       AND j.fecha < p_antes
       AND (s.cliente_nombre IS NOT NULL OR s.cliente_telefono IS NOT NULL)
    RETURNING s.id::text AS id
  )
  SELECT array_agg(id), count(*)::integer INTO v_ids, v_total FROM actualizados;

  IF coalesce(v_total, 0) > 0 THEN
    -- Sentencia separada: también limpia el campo `antes` de la fila recién insertada por el trigger.
    UPDATE auditoria.registro r
       SET antes   = CASE WHEN r.antes   IS NULL THEN NULL ELSE r.antes   || v_vacio END,
           despues = CASE WHEN r.despues IS NULL THEN NULL ELSE r.despues || v_vacio END
     WHERE r.tabla = 'servicio'
       AND r.registro_id = ANY(v_ids)
       AND (r.antes ->> 'cliente_nombre' IS NOT NULL OR r.antes ->> 'cliente_telefono' IS NOT NULL
            OR r.despues ->> 'cliente_nombre' IS NOT NULL OR r.despues ->> 'cliente_telefono' IS NOT NULL);
  END IF;

  RETURN coalesce(v_total, 0);
END $$;

DELETE FROM alquiler.parametro WHERE clave = 'contrato.obligatorio';
DROP TABLE IF EXISTS alquiler.contrato_persona;
DROP TABLE IF EXISTS alquiler.contrato;
DROP TABLE IF EXISTS alquiler.contrato_plantilla;

CREATE OR REPLACE VIEW alquiler.v_esperado_caja AS
WITH mov AS (
  SELECT jornada_id, medio_pago_id,  valor FROM alquiler.pago            WHERE NOT anulado
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.gasto           WHERE NOT anulado AND medio_pago_id IS NOT NULL
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.compra_gasolina WHERE NOT anulado AND medio_pago_id IS NOT NULL
)
SELECT jornada_id, medio_pago_id, sum(valor) AS valor_esperado
FROM mov
GROUP BY jornada_id, medio_pago_id;

ALTER TABLE alquiler.cierre_caja DROP COLUMN IF EXISTS total_recargos;
ALTER TABLE alquiler.pago DROP CONSTRAINT IF EXISTS ck_pago_recargo;
ALTER TABLE alquiler.pago DROP COLUMN IF EXISTS recargo, DROP COLUMN IF EXISTS recargo_pct;
ALTER TABLE alquiler.medio_pago DROP COLUMN IF EXISTS recargo_pct;

RESET search_path;
