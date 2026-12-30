// Snapshot de parámetros de la jornada (data-model.md §6, RN-21). El esquema Zod equivalente está en
// @malibu/contratos (snapshot.ts); aquí solo el tipo, para que el motor no dependa de otro paquete.

export interface ParametrosJornada {
  fecha: string;
  parametros: {
    'empresa.porcentaje': string;
    'motorista.porcentaje': string;
    /** P-L: la empresa descuenta el ahorro voluntario de la transferencia y lo guarda. */
    'motorista.retiene_ahorro': boolean;
    /**
     * Cómo se paga la comisión (respuesta del cliente, 22-dic-2026): `partes_iguales` junta la de todas las
     * motos y la divide entre los motoristas del día; `por_servicio` paga a quien atendió cada alquiler. Falta
     * en las jornadas abiertas antes de esa fecha, que se liquidan por servicio.
     */
    'motorista.reparto'?: 'partes_iguales' | 'por_servicio';
    'mantenimiento.porcentaje': string;
    'tarifa.valor_minuto': string;
    'tarifa.repite_bloque_60': boolean;
    'exceso.tolerancia_minutos': number;
    'exceso.redondeo': 'arriba';
    'gasolina.precio_fijo_galon': string;
    'dron.porcentaje_empresa': string;
    'dron.recaudo_en_caja': boolean;
    'planillera.redondeo_hora': 'arriba' | 'abajo' | 'proporcional';
    /**
     * Sobre qué minutos se paga la planillera (respuesta del cliente, 30-dic-2026): `jornada` suma los de todas
     * las motos y reparte el pago entre ellas según sus minutos; `por_moto` paga cada moto por separado. Falta en
     * las jornadas abiertas antes de esa fecha, que se liquidan por moto.
     */
    'planillera.base'?: 'jornada' | 'por_moto';
    'planillera.valor_hora_adicional': string;
    'liquidacion.base_negativa': 'cargo_dueno';
    'caja.tolerancia': string;
    'alerta.minutos_previos': number;
    'alerta.repetir_minutos'?: number;
    /**
     * Almuerzo por cada motorista del día, repartido entre las motos con servicios. Con 0, o en las jornadas
     * abiertas antes del 27-dic-2026, el almuerzo es el que se anote como gasto de cada moto.
     */
    'almuerzo.valor_motorista'?: string;
    'horometro.obligatorio'?: boolean;
    'salida.permite_sin_pago': boolean;
    'dueno.ve_preliminar': boolean;
    'reapertura.dias_maximos': number;
  };
  planes: { id: number; nombre: string; minutos: number; valor: string }[];
  tramos_planillera: { desde: number; hasta: number; valor: string }[];
  /** Porcentaje propio de la empresa por moto (RF-002), congelado al abrir la jornada. */
  porcentaje_empresa_por_moto: Record<string, string>;
}
