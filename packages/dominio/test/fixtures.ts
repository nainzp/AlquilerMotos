// Entradas compartidas por las pruebas de la jornada: el ejemplo 2 y el 3 del SRS (sección 5.8).
import type { EntradaJornada, ParametrosJornada } from '../src/index.js';

export const SNAPSHOT: ParametrosJornada = {
  fecha: '2026-12-07',
  parametros: {
    'empresa.porcentaje': '20',
    'motorista.porcentaje': '20',
    'motorista.retiene_ahorro': true,
    'mantenimiento.porcentaje': '10',
    'tarifa.valor_minuto': '8000',
    'tarifa.repite_bloque_60': true,
    'exceso.tolerancia_minutos': 0,
    'exceso.redondeo': 'arriba',
    'gasolina.precio_fijo_galon': '17500',
    'dron.porcentaje_empresa': '20',
    'dron.recaudo_en_caja': true,
    'planillera.redondeo_hora': 'arriba',
    'planillera.valor_hora_adicional': '15000',
    'liquidacion.base_negativa': 'cargo_dueno',
    'caja.tolerancia': '0',
    'alerta.minutos_previos': 3,
    'salida.permite_sin_pago': false,
    'dueno.ve_preliminar': false,
    'reapertura.dias_maximos': 30,
  },
  planes: [
    { id: 1, nombre: '15 minutos', minutos: 15, valor: '120000' },
    { id: 2, nombre: '60 minutos', minutos: 60, valor: '400000' },
  ],
  tramos_planillera: [
    { desde: 1, hasta: 180, valor: '35000' },
    { desde: 181, hasta: 240, valor: '50000' },
  ],
  porcentaje_empresa_por_moto: {},
};

/** Ejemplo 2: ESCORPION II con tres servicios, 8 galones, otros $10.000, almuerzo $15.000, PR $16.500. */
export const EJEMPLO_2: EntradaJornada = {
  motos: [
    {
      motoId: 'moto-esc2',
      duenoId: 'dueno-1',
      servicios: [
        { valorTotal: '400000', minutosContratados: 60, minutosExceso: 0, motoristaId: 'mot-1' },
        { valorTotal: '120000', minutosContratados: 15, minutosExceso: 0, motoristaId: 'mot-1' },
        { valorTotal: '152000', minutosContratados: 15, minutosExceso: 4, motoristaId: 'mot-1' },
      ],
      galones: '8',
      otrosPlaya: '10000',
      almuerzo: '15000',
    },
  ],
  drones: [],
  motoristasDelDia: ['mot-1'],
  precioRealGalon: '16500',
  planilleroId: 'pla-1',
  ahorros: [],
  snapshot: SNAPSHOT,
};

/** Ejemplo 3: el ejemplo 2 más un dron de $300.000 y la caja cuadrada. */
export const EJEMPLO_3: EntradaJornada = {
  ...EJEMPLO_2,
  drones: [{ operadorNombre: 'Operador del dron', valorProducido: '300000', recaudoEnCaja: true }],
  caja: { esperado: '947000', contado: '947000', egresos: '25000' },
};
