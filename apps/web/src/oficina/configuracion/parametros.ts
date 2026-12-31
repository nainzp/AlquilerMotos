// Descripción de cada parámetro para la pantalla O-16: rótulo, tipo de control y conversión del valor
// escrito al tipo que valida la API (el mismo esquema del snapshot de la jornada).
import type { ClaveParametro, ValorParametro } from '@malibu/contratos';

export type TipoParametro = 'porcentaje' | 'monto' | 'entero' | 'booleano' | 'opcion' | 'texto';

export interface DescripcionParametro {
  rotulo: string;
  tipo: TipoParametro;
  grupo:
    | 'Porcentajes'
    | 'Tarifas'
    | 'Gasolina y dron'
    | 'Planillera'
    | 'Alertas'
    | 'Reglas'
    | 'Privacidad';
  opciones?: readonly string[];
}

export const PARAMETROS: Record<ClaveParametro, DescripcionParametro> = {
  'empresa.porcentaje': {
    rotulo: 'Ingreso de la empresa',
    tipo: 'porcentaje',
    grupo: 'Porcentajes',
  },
  'motorista.porcentaje': {
    rotulo: 'Comisión del motorista',
    tipo: 'porcentaje',
    grupo: 'Porcentajes',
  },
  'mantenimiento.porcentaje': {
    rotulo: 'Fondo de mantenimiento (sobre el motorista)',
    tipo: 'porcentaje',
    grupo: 'Porcentajes',
  },
  'dron.porcentaje_empresa': {
    rotulo: 'Empresa sobre el dron',
    tipo: 'porcentaje',
    grupo: 'Gasolina y dron',
  },
  'tarifa.valor_minuto': { rotulo: 'Valor del minuto adicional', tipo: 'monto', grupo: 'Tarifas' },
  'tarifa.repite_bloque_60': {
    rotulo: 'Cada 60 minutos completos se cobran como otro bloque',
    tipo: 'booleano',
    grupo: 'Tarifas',
  },
  'exceso.tolerancia_minutos': {
    rotulo: 'Tolerancia de exceso (minutos)',
    tipo: 'entero',
    grupo: 'Tarifas',
  },
  'exceso.redondeo': {
    rotulo: 'Redondeo del exceso',
    tipo: 'opcion',
    grupo: 'Tarifas',
    opciones: ['arriba'],
  },
  'gasolina.precio_fijo_galon': {
    rotulo: 'Precio fijo del galón',
    tipo: 'monto',
    grupo: 'Gasolina y dron',
  },
  'dron.recaudo_en_caja': {
    rotulo: 'El dron se recauda en la caja',
    tipo: 'booleano',
    grupo: 'Gasolina y dron',
  },
  'planillera.redondeo_hora': {
    rotulo: 'Hora incompleta de la planillera',
    tipo: 'opcion',
    grupo: 'Planillera',
    opciones: ['media_hora', 'proporcional', 'arriba', 'abajo'],
  },
  'planillera.reparto': {
    rotulo: 'Cómo asumen las motos el pago de la planillera',
    tipo: 'opcion',
    grupo: 'Planillera',
    opciones: ['iguales_por_moto', 'por_minutos'],
  },
  'planillera.reparto_multiplo': {
    rotulo: 'Partes de la planillera en múltiplos de',
    tipo: 'monto',
    grupo: 'Planillera',
  },
  'planillera.base': {
    rotulo: 'Minutos con los que se paga la planillera',
    tipo: 'opcion',
    grupo: 'Planillera',
    opciones: ['jornada', 'por_moto'],
  },
  'planillera.valor_hora_adicional': {
    rotulo: 'Valor de cada hora adicional',
    tipo: 'monto',
    grupo: 'Planillera',
  },
  'motorista.retiene_ahorro': {
    rotulo: 'La empresa retiene el ahorro del motorista',
    tipo: 'booleano',
    grupo: 'Reglas',
  },
  'motorista.reparto': {
    rotulo: 'Reparto de la comisión de los motoristas',
    tipo: 'opcion',
    grupo: 'Reglas',
    opciones: ['partes_iguales', 'por_servicio'],
  },
  'liquidacion.base_negativa': {
    rotulo: 'Base negativa',
    tipo: 'opcion',
    grupo: 'Reglas',
    opciones: ['cargo_dueno'],
  },
  'caja.tolerancia': { rotulo: 'Tolerancia del cierre de caja', tipo: 'monto', grupo: 'Reglas' },
  'alerta.minutos_previos': {
    rotulo: 'Primera alerta: minutos antes de que se acabe el tiempo',
    tipo: 'entero',
    grupo: 'Alertas',
  },
  'alerta.repetir_minutos': {
    rotulo: 'Repetir la alerta cada (minutos)',
    tipo: 'entero',
    grupo: 'Alertas',
  },
  'almuerzo.valor_motorista': {
    rotulo: 'Almuerzo por motorista del día (0: se anota como gasto)',
    tipo: 'monto',
    grupo: 'Reglas',
  },
  'almuerzo.reparto': {
    rotulo: 'Cómo asumen las motos los almuerzos',
    tipo: 'opcion',
    grupo: 'Reglas',
    opciones: ['uno_por_moto', 'iguales_por_moto'],
  },
  'horometro.obligatorio': {
    rotulo: 'Exigir el horómetro con foto al abrir y al cerrar',
    tipo: 'booleano',
    grupo: 'Reglas',
  },
  'salida.permite_sin_pago': {
    rotulo: 'Permitir salida sin pago',
    tipo: 'booleano',
    grupo: 'Reglas',
  },
  'contrato.obligatorio': {
    rotulo: 'La venta exige el contrato firmado',
    tipo: 'booleano',
    grupo: 'Reglas',
  },
  'dueno.ve_preliminar': {
    rotulo: 'El dueño ve la liquidación preliminar',
    tipo: 'booleano',
    grupo: 'Reglas',
  },
  'reapertura.dias_maximos': {
    rotulo: 'Días máximos para reabrir',
    tipo: 'entero',
    grupo: 'Reglas',
  },
  'clientes.meses_anonimizacion': {
    rotulo: 'Meses para borrar los datos del cliente',
    tipo: 'entero',
    grupo: 'Privacidad',
  },
};

const OPCIONES_TEXTO: Record<string, string> = {
  arriba: 'Hacia arriba',
  abajo: 'Hacia abajo',
  media_hora: 'Por medias horas, hacia arriba',
  proporcional: 'Por la fracción de la hora',
  iguales_por_moto: 'En partes iguales entre las motos que salieron',
  por_minutos: 'Según los minutos de cada moto',
  uno_por_moto: 'Un almuerzo por moto, en el orden de la lista',
  jornada: 'El total del día, entre todas las motos',
  por_moto: 'Los de cada moto por aparte',
  cargo_dueno: 'La asume el dueño',
  partes_iguales: 'En partes iguales entre los del día',
  por_servicio: 'A quien atendió cada alquiler',
};

/** Valor legible en la tabla. */
export function mostrarValor(clave: string, valor: ValorParametro): string {
  const d = PARAMETROS[clave as ClaveParametro];
  if (!d) return String(valor);
  if (d.tipo === 'booleano') return valor === true ? 'Sí' : 'No';
  if (d.tipo === 'porcentaje') return `${String(valor)} %`;
  if (d.tipo === 'monto') return `$${Number(valor).toLocaleString('es-CO')}`;
  if (d.tipo === 'opcion') return OPCIONES_TEXTO[String(valor)] ?? String(valor);
  if (d.tipo === 'texto') return String(valor).trim() || 'Por configurar';
  return String(valor);
}

export function textoOpcion(opcion: string): string {
  return OPCIONES_TEXTO[opcion] ?? opcion;
}

/** Texto del formulario → valor que espera la API: decimales como texto, enteros y booleanos nativos. */
export function valorParaApi(clave: ClaveParametro, texto: string): ValorParametro {
  const d = PARAMETROS[clave];
  if (d.tipo === 'booleano') return texto === 'true';
  if (d.tipo === 'entero') return /^-?\d+$/.test(texto.trim()) ? Number(texto) : texto;
  if (d.tipo === 'texto') return texto.trim();
  return texto.trim().replace(',', '.');
}
