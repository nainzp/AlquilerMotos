-- T020 · Datos iniciales (SRS v1.3, sección 6.5), con vigencia desde el 7-dic-2026.
-- Se aplican una sola vez con pnpm db:semillas, después de las migraciones.

INSERT INTO alquiler.medio_pago (codigo, nombre, es_efectivo, requiere_referencia, requiere_soporte_cierre, orden) VALUES
  ('efectivo','Efectivo', true, false, false, 1),
  ('davivienda','Davivienda', false, true, false, 2),
  ('nequi','Nequi', false, true, false, 3),
  ('daviplata','Daviplata', false, true, false, 4),
  ('bancolombia','Bancolombia', false, true, false, 5),
  ('datafono','Datáfono', false, true, true, 6);

INSERT INTO alquiler.tipo_gasto (codigo, nombre, columna_liquidacion) VALUES
  ('almuerzo','Almuerzo','almuerzo'),
  ('otros_playa','Otros gastos de playa','otros_playa'),
  ('insumos','Insumos', NULL),
  ('otro_egreso','Otro egreso', NULL);

INSERT INTO alquiler.tipo_novedad (codigo, nombre, requiere_foto, permite_ajuste_valor) VALUES
  ('dano','Daño', true, true),
  ('incidente','Incidente', true, true),
  ('exceso','Exceso de tiempo', false, true),
  ('devolucion','Devolución al cliente', false, true),
  ('descuadre','Descuadre de caja', false, false),
  ('otro','Otro', false, false);

INSERT INTO alquiler.plan_tarifa (nombre, minutos, valor, vigente_desde) VALUES
  ('15 minutos', 15, 120000, DATE '2026-12-07'),
  ('60 minutos', 60, 400000, DATE '2026-12-07');

INSERT INTO alquiler.tramo_pago_planillera (minutos_desde, minutos_hasta, valor, vigente_desde) VALUES
  (1, 180, 35000, DATE '2026-12-07'),
  (181, 240, 50000, DATE '2026-12-07');

INSERT INTO alquiler.parametro (clave, valor, vigente_desde) VALUES
  ('empresa.porcentaje', '20', DATE '2026-12-07'),
  ('motorista.porcentaje', '20', DATE '2026-12-07'),
  ('motorista.retiene_ahorro', 'true', DATE '2026-12-07'),
  ('mantenimiento.porcentaje', '10', DATE '2026-12-07'),
  ('tarifa.valor_minuto', '8000', DATE '2026-12-07'),
  ('tarifa.repite_bloque_60', 'true', DATE '2026-12-07'),
  ('exceso.tolerancia_minutos', '0', DATE '2026-12-07'),
  ('exceso.redondeo', '"arriba"', DATE '2026-12-07'),
  ('gasolina.precio_fijo_galon', '17500', DATE '2026-12-07'),
  ('dron.porcentaje_empresa', '20', DATE '2026-12-07'),
  ('dron.recaudo_en_caja', 'true', DATE '2026-12-07'),
  ('planillera.redondeo_hora', '"arriba"', DATE '2026-12-07'),
  ('planillera.valor_hora_adicional', '15000', DATE '2026-12-07'),
  ('liquidacion.base_negativa', '"cargo_dueno"', DATE '2026-12-07'),
  ('caja.tolerancia', '0', DATE '2026-12-07'),
  ('alerta.minutos_previos', '3', DATE '2026-12-07'),
  ('salida.permite_sin_pago', 'false', DATE '2026-12-07'),
  ('dueno.ve_preliminar', 'false', DATE '2026-12-07'),
  ('reapertura.dias_maximos', '30', DATE '2026-12-07'),
  ('clientes.meses_anonimizacion', '24', DATE '2026-12-07');
-- Las motos (ESCORPION II, MELISSA I, MISS NATALY II, DEREK, CELI) se cargan con sus dueños reales en la semana 1 (S-08).
