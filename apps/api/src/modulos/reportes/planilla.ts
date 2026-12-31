// RF-077 · El resumen diario empieza con los mismos cuadros de la planilla de papel (formato FR-01), con sus nombres
// y en su orden, para compararlos renglón por renglón. Las cifras son las de la liquidación.
import type { LiquidacionJornada, UsoMoto } from '@malibu/contratos';
import { Decimal, aTexto } from '@malibu/dominio';
import { cop } from './plantillas/comun.js';
import type { Celda, Hoja } from './hojas.js';

export interface VentaPorMedio {
  nombre: string;
  esEfectivo: boolean;
  /** Pagos de los alquileres, sin el recargo del datáfono y menos lo devuelto. */
  motos: string;
  dron: string;
}

const monto = (titulo: string) => ({ titulo, tipo: 'monto' as const, sumar: true });

export function hojasPlanilla(
  l: LiquidacionJornada,
  uso: readonly UsoMoto[],
  medios: readonly VentaPorMedio[],
): Hoja[] {
  const r = l.resumen_final!;
  return [
    {
      nombre: 'Planilla',
      columnas: [
        { titulo: 'Moto', ancho: 20 },
        { titulo: 'Minutos', tipo: 'numero', sumar: true },
        monto('Valor venta'),
        monto('Ingreso empresa (20 %)'),
        monto('Neto valor de venta'),
        { titulo: 'Galones', tipo: 'decimal', sumar: true },
        monto('Costo gasolina'),
        monto('Otros gastos playa'),
        monto('Planillera'),
        monto('Almuerzo'),
        monto('Motorista (20 %)'),
        monto('Ingreso dueño'),
      ],
      filas: l.por_moto.map((m) => [
        m.moto.nombre,
        m.minutos_facturados,
        m.valor_venta,
        m.ingreso_empresa,
        m.neto,
        m.galones,
        m.gasolina,
        m.otros_playa,
        m.planillera,
        m.almuerzo,
        m.motorista,
        m.ingreso_dueno,
      ]),
      control: {
        2: r.total_vendido,
        3: r.ingreso_empresa_motos,
        8: r.pago_planillera,
        10: r.comision_motoristas,
        11: r.ingreso_duenos,
      },
    },
    {
      nombre: 'Planilla - Control de tiempo',
      columnas: [
        { titulo: 'Moto', ancho: 20 },
        { titulo: 'Salida (horómetro)', tipo: 'decimal' },
        { titulo: 'Llegada (horómetro)', tipo: 'decimal' },
        { titulo: 'Tiempo total (min)', tipo: 'numero', sumar: true },
        { titulo: 'Cobrados (min)', tipo: 'numero', sumar: true },
        { titulo: 'Diferencia (min)', tipo: 'numero' },
      ],
      filas: uso.map((m) => [
        m.moto.nombre,
        m.horometro_inicial,
        m.horometro_final,
        m.minutos_horometro,
        m.minutos_cobrados,
        m.minutos_horometro === null ? null : m.minutos_horometro - m.minutos_cobrados,
      ]),
    },
    {
      nombre: 'Planilla - Funcionarios',
      columnas: [
        { titulo: 'Funcionario', ancho: 28 },
        monto('Comisión'),
        monto('Ahorro'),
        { titulo: 'Firma' },
      ],
      filas: l.motoristas.map((m) => [
        m.motorista.nombre,
        m.comision,
        m.ahorro,
        m.firma.estado === 'firmada' ? 'Firmada' : 'Pendiente',
      ]),
    },
    resumenCaja(l, medios),
    {
      nombre: 'Planilla - Resumen final',
      columnas: [{ titulo: 'Resumen final', ancho: 32 }, monto('Valor')],
      filas: [
        ['Ingreso dueño', r.ingreso_duenos],
        ['Ingreso empresa (20 %)', r.ingreso_empresa_motos],
        ['Diferencia gasolina', r.diferencia_gasolina],
        ['Dron', r.ingreso_empresa_dron],
        ['Ahorro empleados', r.ahorro_empleados],
        ['10 % mantenimiento', r.fondo_mantenimiento],
      ],
    },
  ];
}

/** En el papel, el efectivo va sin los almuerzos, que se anotan en su renglón, y sin el dron: suma la venta. */
function resumenCaja(l: LiquidacionJornada, medios: readonly VentaPorMedio[]): Hoja {
  const almuerzos = new Decimal(l.almuerzos?.total ?? 0);
  const efectivo = medios.findIndex((m) => m.esEfectivo);
  const filas: Celda[][] = medios.flatMap((m, i) =>
    i === efectivo
      ? [
          [m.nombre, aTexto(new Decimal(m.motos).minus(almuerzos))],
          ['Almuerzo', aTexto(almuerzos)],
        ]
      : [[m.nombre, m.motos]],
  );
  const dron = medios.filter((m) => !new Decimal(m.dron).isZero());
  return {
    nombre: 'Planilla - Resumen',
    columnas: [{ titulo: 'Resumen', ancho: 32 }, monto('Valor')],
    filas,
    control: { 1: l.resumen_final!.total_vendido },
    ...(dron.length > 0
      ? {
          nota: `No incluye el dron, que se cobró aparte: ${dron.map((m) => `${m.nombre} ${cop(m.dron)}`).join(', ')}.`,
        }
      : {}),
  };
}
