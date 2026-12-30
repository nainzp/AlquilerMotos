// T152 · Una sola forma de registrar en la playa, con o sin señal (RF-062). Con señal y la cola al día, la
// operación va directa a su endpoint y los errores de negocio salen en el formulario. Sin señal —o si la
// respuesta se pierde, o si ya hay operaciones esperando— queda en la cola con el mismo identificador: la
// pantalla la muestra de inmediato como pendiente y el servidor nunca la aplica dos veces.
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  type EstadoJornadaActual,
  GastoRespuesta,
  MotoristaJornada,
  NovedadRespuesta,
  ResultadoPago,
  ServicioRespuesta,
  TanqueoRespuesta,
  type TipoOperacion,
} from '@malibu/contratos';
import { api, ErrorApi, esSinConexion } from '../comun/api/cliente.js';
import { enLinea } from '../comun/conexion.js';
import { formatearFecha } from '../comun/formato.js';
import { useYo } from '../comun/sesion/ContextoSesion.js';
import { CLAVE_ESTADO } from '../comun/tiempo-real.js';
import { fechaNegocio } from '../playa/logica.js';
import { type Carga, conArchivosDelServidor, nuevoId, siguienteLote } from './cola.js';
import { cola, fotos, operaSinConexion, sincronizador } from './offline.js';
import { reloj } from './reloj.js';

/** Espera máxima de una operación con señal débil antes de pasarla a la cola. */
const LIMITE_MS = 10_000;

export interface Peticion {
  tipo: TipoOperacion;
  /** Registro que se crea o se cambia: el servicio en ventas, cobros y marcas. */
  entidadId: string;
  /** En las creaciones incluye el `id` del registro. */
  carga: Carga;
  versionPrevia?: number;
}

export type Resultado<T> = { encolada: false; entidad: T } | { encolada: true };

/** Respuesta de cada operación cuando va directa. */
interface Entidades {
  'servicio.crear': ServicioRespuesta;
  'servicio.modificar': ServicioRespuesta;
  'servicio.ampliar': ServicioRespuesta;
  'servicio.salida': ServicioRespuesta;
  'servicio.llegada': ServicioRespuesta;
  'servicio.cambiar_moto': ServicioRespuesta;
  'pago.crear': ResultadoPago;
  'tanqueo.crear': TanqueoRespuesta;
  'gasto.crear': GastoRespuesta;
  'novedad.crear': NovedadRespuesta;
  'motorista.ahorro': MotoristaJornada;
}

function directa(p: Peticion, carga: Carga): Promise<unknown> {
  const crear = <T>(ruta: string, esquema: { parse: (v: unknown) => T }) =>
    api.post(ruta, carga, {
      esquema,
      limiteMs: LIMITE_MS,
      cabeceras: { 'Idempotency-Key': String(carga.id) },
    });
  const opciones = { esquema: ServicioRespuesta, limiteMs: LIMITE_MS };
  switch (p.tipo) {
    case 'servicio.crear':
      return crear('/servicios', ServicioRespuesta);
    case 'servicio.modificar':
      return api.patch(`/servicios/${p.entidadId}`, carga, opciones);
    case 'servicio.ampliar':
      return api.post(`/servicios/${p.entidadId}/ampliacion`, carga, opciones);
    case 'servicio.salida':
      return api.post(`/servicios/${p.entidadId}/salida`, carga, opciones);
    case 'servicio.llegada':
      return api.post(`/servicios/${p.entidadId}/llegada`, carga, opciones);
    case 'servicio.cambiar_moto':
      return api.post(`/servicios/${p.entidadId}/cambio-moto`, carga, opciones);
    case 'pago.crear':
      return crear('/pagos', ResultadoPago);
    case 'tanqueo.crear':
      return crear('/tanqueos', TanqueoRespuesta);
    case 'gasto.crear':
      return crear('/gastos', GastoRespuesta);
    case 'novedad.crear':
      return crear('/novedades', NovedadRespuesta);
    case 'motorista.ahorro':
      return api.put(
        `/jornadas/${String(carga.jornada_id)}/motoristas/${p.entidadId}/ahorro`,
        { valor: carga.valor },
        { esquema: MotoristaJornada, limiteMs: LIMITE_MS },
      );
  }
}

const archivosDe = (c: Carga): string[] =>
  [
    c.comprobante_id,
    c.recibo_id,
    c.soporte_id,
    ...(Array.isArray(c.archivos) ? c.archivos : []),
  ].filter((x): x is string => typeof x === 'string');

/**
 * La jornada se abre con señal, así que una copia de otro día no sirve para registrar sin señal: las
 * operaciones llegarían a una jornada que no es la suya.
 */
export function exigirJornadaDeHoy(estado: EstadoJornadaActual | null | undefined, ahora: Date) {
  if (!estado) {
    throw new Error('Sin conexión y sin la jornada de hoy en este dispositivo: busque señal.');
  }
  if (estado.jornada.fecha !== fechaNegocio(ahora)) {
    throw new Error(
      `La jornada guardada es la del ${formatearFecha(estado.jornada.fecha)}: conéctese para cargar la de hoy.`,
    );
  }
}

export function useOperacion() {
  const consultas = useQueryClient();
  const yo = useYo();

  return useCallback(
    async <T extends TipoOperacion>(
      p: Peticion & { tipo: T },
    ): Promise<Resultado<Entidades[T]>> => {
      // La hora es la del toque, no la del envío (R-15).
      const creadaEn = reloj.ahoraCorregido();
      const citados = archivosDe(p.carga);
      const conCola = operaSinConexion(yo.rol);
      // Lo que sigue en conflicto no frena a los demás registros, solo al suyo.
      const enCola = conCola ? cola.instantanea().operaciones : [];
      const hayPendientes =
        siguienteLote(enCola).length > 0 || enCola.some((o) => o.entidad_id === p.entidadId);

      // Sin cola (administrador) siempre va directa; con pendientes espera su turno para no adelantarse.
      if (!conCola || (enLinea() && !hayPendientes)) {
        try {
          const mapa = await fotos.resolver(citados);
          const entidad = (await directa(p, conArchivosDelServidor(p.carga, mapa))) as Entidades[T];
          await fotos.borrar([...mapa.keys()]);
          return { encolada: false, entidad };
        } catch (error) {
          if (!conCola || !esSinConexion(error)) throw error;
        }
      }

      const estado = consultas.getQueryData<EstadoJornadaActual | null>(CLAVE_ESTADO);
      exigirJornadaDeHoy(estado, creadaEn);
      try {
        await cola.encolar({
          id: typeof p.carga.id === 'string' ? p.carga.id : nuevoId(),
          tipo: p.tipo,
          entidadId: p.entidadId,
          carga: p.carga,
          usuarioId: yo.id,
          creadaEn,
          desfaseMs: reloj.desfaseConocido,
          archivos: await fotos.locales(citados),
          estadoVistoEn: estado!.hora_servidor,
          versionPrevia: p.versionPrevia ?? null,
        });
      } catch (error) {
        // Doble toque: la misma creación ya está en la cola.
        if (error instanceof Error && error.name === 'ConstraintError') return { encolada: true };
        throw new ErrorApi(
          0,
          'COLA_NO_DISPONIBLE',
          'Sin conexión, y este dispositivo no pudo guardar la operación. Libere espacio e intente de nuevo.',
        );
      }
      void sincronizador.ahora();
      return { encolada: true };
    },
    [consultas, yo.id, yo.rol],
  );
}
