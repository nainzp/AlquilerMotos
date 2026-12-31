-- T020 · Datos iniciales (SRS v1.3, sección 6.5), con vigencia desde el 7-dic-2026.
-- Se aplican una sola vez con pnpm db:semillas, después de las migraciones.

INSERT INTO alquiler.medio_pago (codigo, nombre, es_efectivo, requiere_referencia, requiere_soporte_cierre, orden, recargo_pct) VALUES
  ('efectivo','Efectivo', true, false, false, 1, 0),
  ('davivienda','Davivienda', false, true, false, 2, 0),
  ('nequi','Nequi', false, true, false, 3, 0),
  ('daviplata','Daviplata', false, true, false, 4, 0),
  ('bancolombia','Bancolombia', false, true, false, 5, 0),
  ('datafono','Datáfono', false, true, true, 6, 8)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO alquiler.tipo_gasto (codigo, nombre, columna_liquidacion) VALUES
  ('almuerzo','Almuerzo','almuerzo'),
  ('otros_playa','Otros gastos de playa','otros_playa'),
  ('insumos','Insumos', NULL),
  ('otro_egreso','Otro egreso', NULL)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO alquiler.tipo_novedad (codigo, nombre, requiere_foto, permite_ajuste_valor) VALUES
  ('dano','Daño', true, true),
  ('incidente','Incidente', true, true),
  ('exceso','Exceso de tiempo', false, true),
  ('devolucion','Devolución al cliente', false, true),
  ('descuadre','Descuadre de caja', false, false),
  ('otro','Otro', false, false)
ON CONFLICT (codigo) DO NOTHING;

-- Motivos para cambiar la moto con el servicio en el agua; el cliente los edita en Catálogos (30-dic-2026).
INSERT INTO alquiler.motivo_cambio_moto (codigo, nombre, a_mantenimiento) VALUES
  ('falla_mecanica','FALLA MECÁNICA', true),
  ('otra','OTRA', false)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO alquiler.plan_tarifa (nombre, minutos, valor, vigente_desde)
SELECT v.nombre, v.minutos, v.valor, v.vigente_desde
FROM (VALUES
  ('15 minutos', 15, 120000::numeric, DATE '2026-12-07'),
  ('60 minutos', 60, 400000::numeric, DATE '2026-12-07')
) AS v(nombre, minutos, valor, vigente_desde)
WHERE NOT EXISTS (
  SELECT 1 FROM alquiler.plan_tarifa p
  WHERE p.minutos = v.minutos AND p.vigente_desde = v.vigente_desde
);

INSERT INTO alquiler.tramo_pago_planillera (minutos_desde, minutos_hasta, valor, vigente_desde)
SELECT v.minutos_desde, v.minutos_hasta, v.valor, v.vigente_desde
FROM (VALUES
  (1, 180, 35000::numeric, DATE '2026-12-07')
) AS v(minutos_desde, minutos_hasta, valor, vigente_desde)
WHERE NOT EXISTS (SELECT 1 FROM alquiler.tramo_pago_planillera);

INSERT INTO alquiler.parametro (clave, valor, vigente_desde)
SELECT v.clave, v.valor::jsonb, v.vigente_desde
FROM (VALUES
  ('empresa.porcentaje', '20', DATE '2026-12-07'),
  ('motorista.porcentaje', '20', DATE '2026-12-07'),
  ('motorista.retiene_ahorro', 'true', DATE '2026-12-07'),
  ('motorista.reparto', '"partes_iguales"', DATE '2026-12-07'),
  ('mantenimiento.porcentaje', '10', DATE '2026-12-07'),
  ('tarifa.valor_minuto', '8000', DATE '2026-12-07'),
  ('tarifa.repite_bloque_60', 'true', DATE '2026-12-07'),
  ('exceso.tolerancia_minutos', '0', DATE '2026-12-07'),
  ('exceso.redondeo', '"arriba"', DATE '2026-12-07'),
  ('gasolina.precio_fijo_galon', '17500', DATE '2026-12-07'),
  ('dron.porcentaje_empresa', '20', DATE '2026-12-07'),
  ('dron.recaudo_en_caja', 'true', DATE '2026-12-07'),
  ('planillera.base', '"jornada"', DATE '2026-12-07'),
  ('planillera.redondeo_hora', '"media_hora"', DATE '2026-12-07'),
  ('planillera.reparto', '"iguales_por_moto"', DATE '2026-12-07'),
  ('planillera.reparto_multiplo', '5000', DATE '2026-12-07'),
  ('planillera.valor_hora_adicional', '15000', DATE '2026-12-07'),
  ('liquidacion.base_negativa', '"cargo_dueno"', DATE '2026-12-07'),
  ('caja.tolerancia', '0', DATE '2026-12-07'),
  ('alerta.minutos_previos', '3', DATE '2026-12-07'),
  ('salida.permite_sin_pago', 'false', DATE '2026-12-07'),
  ('dueno.ve_preliminar', 'false', DATE '2026-12-07'),
  ('reapertura.dias_maximos', '30', DATE '2026-12-07'),
  ('clientes.meses_anonimizacion', '24', DATE '2026-12-07'),
  ('contrato.obligatorio', 'true', DATE '2026-12-07'),
  ('alerta.repetir_minutos', '1', DATE '2026-12-07'),
  ('almuerzo.valor_motorista', '15000', DATE '2026-12-07'),
  ('almuerzo.reparto', '"uno_por_moto"', DATE '2026-12-07'),
  ('horometro.obligatorio', 'true', DATE '2026-12-07')
) AS v(clave, valor, vigente_desde)
WHERE NOT EXISTS (
  SELECT 1 FROM alquiler.parametro p
  WHERE p.clave = v.clave
);
-- Las motos (ESCORPION II, MELISSA I, MISS NATALY II, DEREK, CELI) se cargan con sus dueños reales en la semana 1 (S-08).
