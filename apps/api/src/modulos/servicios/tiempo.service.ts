// T092 · Salida, llegada y corrección de horas (RF-017, RF-020, RF-022, D-7, D-9). Las horas del
// dispositivo se aceptan ya corregidas por su desfase; si difieren más de 2 minutos de la hora del
// servidor quedan como «revision» para el jefe de playa (RNF-23).
import { Inject, Injectable } from '@nestjs/common';
import { calcularExceso, Decimal } from '@malibu/dominio';
import { DESFASE_MAXIMO_MS } from '@malibu/contratos';
import type {
  CambioMotoristaServicio,
  CorreccionHoras,
  DecisionExceso,
  MarcaLlegada,
  MarcaSalida,
  ServicioRespuesta,
} from '@malibu/contratos';
import type { z } from 'zod';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { fechaLocal } from '../../comun/fecha.js';
import type { Alcance } from '../../comun/permisos.js';
import { pesos } from '../../comun/pesos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { exigirAbierta, jornadaPorId, type JornadaVigente } from '../jornadas/jornada-actual.js';
import { EventosOperacion } from './eventos.service.js';
import {
  armarServicio,
  type FilaServicio,
  restar,
  saldoAlquiler,
  ServiciosLectura,
} from './lectura.service.js';
import {
  centavos,
  ESTADO_INVALIDO,
  acompananteDelMenor,
  exigirMotoDisponible,
  exigirEnTurno,
  exigirVersion,
  propiedadEnPlaya,
  quienAtiende,
  VERSION_DESACTUALIZADA,
} from './reglas.js';
import { DevolucionesService } from './devoluciones.service.js';
import { CambiosLiquidacion } from '../liquidacion/cambios.service.js';

/** Duración a partir de la cual la llegada pide confirmación (RF-020). */
export const MINUTOS_LARGA = 240;

const HORA_INVALIDA = (mensaje: string) => new ErrorNegocio(422, 'HORA_INVALIDA', mensaje);

type Salida = z.output<typeof import('@malibu/contratos').MarcaSalida>;
type Llegada = z.output<typeof import('@malibu/contratos').MarcaLlegada>;

/** Desfase que declaró el dispositivo al sincronizar; `null` si nunca lo midió (RNF-23). */
export interface RelojDispositivo {
  desfaseMs: number | null;
}

/**
 * Hora y origen de una marca: la del servidor o la del dispositivo (D-9). En línea, una hora que difiera
 * más de 2 minutos de la del servidor va a revisión. Al sincronizar (`reloj`) la marca es de hace rato,
 * así que la revisión depende del desfase del dispositivo; con el reloj adelantado y sin desfase
 * conocido, la hora futura se recorta a la del servidor y queda en revisión.
 */
export function horaDeMarca(
  origen: 'servidor' | 'dispositivo',
  declarada: string | undefined,
  ahora: number,
  reloj?: RelojDispositivo,
): { hora: Date; origen: 'servidor' | 'dispositivo' | 'revision' } {
  if (origen === 'servidor' || !declarada) return { hora: new Date(ahora), origen: 'servidor' };
  const hora = new Date(declarada);
  if (reloj) {
    const futura = hora.getTime() > ahora + DESFASE_MAXIMO_MS;
    const dudoso = reloj.desfaseMs === null || Math.abs(reloj.desfaseMs) > DESFASE_MAXIMO_MS;
    return {
      hora: hora.getTime() > ahora ? new Date(ahora) : hora,
      origen: futura || dudoso ? 'revision' : 'dispositivo',
    };
  }
  if (hora.getTime() > ahora + DESFASE_MAXIMO_MS)
    throw HORA_INVALIDA('La hora no puede ser posterior a la hora actual');
  return {
    hora,
    origen: Math.abs(ahora - hora.getTime()) > DESFASE_MAXIMO_MS ? 'revision' : 'dispositivo',
  };
}

function exceso(
  j: JornadaVigente,
  salida: Date,
  llegada: Date,
  contratados: number,
  valorMinuto: string,
) {
  if (llegada.getTime() <= salida.getTime())
    throw HORA_INVALIDA('La llegada debe ser posterior a la salida');
  return calcularExceso({
    salidaEn: salida.toISOString(),
    llegadaEn: llegada.toISOString(),
    minutosContratados: contratados,
    params: {
      valorMinuto,
      toleranciaMinutos: j.snapshot.parametros['exceso.tolerancia_minutos'],
      redondeo: 'arriba',
    },
  });
}

/** La llegada no puede quedar antes del último cambio de moto, ni la salida después del primero (RF-072). */
function exigirHorasConCambios(f: FilaServicio, salida: Date, llegada: Date | null): void {
  const horas = f.cambios_moto.map((c) => Date.parse(c.en));
  if (horas.length === 0) return;
  if (salida.getTime() >= horas[0]!)
    throw HORA_INVALIDA('La salida debe ser anterior al cambio de moto');
  if (llegada && llegada.getTime() <= horas.at(-1)!)
    throw HORA_INVALIDA('La llegada debe ser posterior al cambio de moto');
}

@Injectable()
export class TiempoService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly eventos: EventosOperacion,
    private readonly cambios: CambiosLiquidacion,
    private readonly devoluciones: DevolucionesService,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  async salida(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    id: string,
    m: MarcaSalida,
    reloj?: RelojDispositivo,
  ): Promise<ServicioRespuesta> {
    const marca = m as Salida;
    const bd = this.unidad.bd;
    // Bloquea el servicio antes de validar versión y disponibilidad de moto (CP-10).
    await bd
      .selectFrom('servicio')
      .select('id')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    const f = await this.lectura.fila(id);
    exigirAlcance(usuario, alcance, await propiedadEnPlaya(bd, usuario, f));
    exigirVersion(f, marca.version);
    const s = armarServicio(f);
    if (s.estado !== 'pagado' && s.estado !== 'vendido') {
      throw ESTADO_INVALIDO('Solo sale al agua un servicio vendido o pagado');
    }
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    if (centavos(s.saldo) > 0n) {
      const excepcion =
        j.snapshot.parametros['salida.permite_sin_pago'] &&
        (usuario.rol === 'jefe_playa' || usuario.rol === 'administrador');
      if (!excepcion) {
        throw new ErrorNegocio(422, 'SALDO_PENDIENTE', `Saldo pendiente: ${pesos(s.saldo)}`);
      }
      if (!marca.motivo) {
        throw new ErrorNegocio(
          422,
          'MOTIVO_REQUERIDO',
          'La salida con saldo pendiente exige un motivo',
        );
      }
    }
    const motoId = marca.moto_id ?? f.moto_id;
    if (!motoId) {
      throw new ErrorNegocio(422, 'MOTO_REQUERIDA', 'Elija la moto con la que sale', [
        { campo: 'moto_id', mensaje: 'Elija una moto disponible' },
      ]);
    }
    await exigirMotoDisponible(bd, j.id, motoId);
    const motoristaId = await quienAtiende(bd, usuario, f, marca.motorista_id);
    const motoristaMenorId = await acompananteDelMenor(bd, f, marca.motorista_menor_id);
    const { hora, origen } = horaDeMarca(marca.hora_origen, marca.salida_en, Date.now(), reloj);

    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({
        estado: 'en_agua',
        salida_en: hora,
        salida_origen: origen,
        moto_id: motoId,
        motorista_id: motoristaId,
        motorista_menor_id: motoristaMenorId,
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', id)
      .where('version', '=', marca.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    await bd
      .updateTable('jornada_moto')
      .set({ estado: 'en_agua' })
      .where('jornada_id', '=', j.id)
      .where('moto_id', '=', motoId)
      .execute();
    await this.cambios.registrar(j.id);
    await this.eventos.servicio(id);
    await this.eventos.moto(j.id, motoId);
    if (f.moto_id !== motoId) await this.eventos.moto(j.id, f.moto_id);
    return this.lectura.obtener(id);
  }

  async llegada(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    id: string,
    m: MarcaLlegada,
    reloj?: RelojDispositivo,
  ): Promise<ServicioRespuesta> {
    const marca = m as Llegada;
    const bd = this.unidad.bd;
    const f = await this.lectura.fila(id);
    exigirAlcance(usuario, alcance, await propiedadEnPlaya(bd, usuario, f));
    exigirVersion(f, marca.version);
    if (f.estado !== 'en_agua' || !f.salida_en || !f.moto_id)
      throw ESTADO_INVALIDO('El servicio no está en el agua');
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    const { hora, origen } = horaDeMarca(marca.hora_origen, marca.llegada_en, Date.now(), reloj);
    exigirHorasConCambios(f, f.salida_en, hora);
    const r = exceso(j, f.salida_en, hora, f.minutos_contratados, f.valor_minuto);
    if (r.minutosReales > MINUTOS_LARGA && !marca.confirmar_larga) {
      throw new ErrorNegocio(
        422,
        'CONFIRMAR_DURACION',
        `El servicio duró ${r.minutosReales} minutos (más de 4 horas): confirme la llegada`,
      );
    }
    const motoristaId = await quienAtiende(bd, usuario, f);
    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({
        estado: 'finalizado',
        llegada_en: hora,
        llegada_origen: origen,
        minutos_reales: r.minutosReales,
        minutos_exceso: r.minutosExceso,
        valor_exceso: r.valorExceso,
        motorista_id: motoristaId,
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', id)
      .where('version', '=', marca.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    await bd
      .updateTable('jornada_moto')
      .set({ estado: 'disponible' })
      .where('jornada_id', '=', j.id)
      .where('moto_id', '=', f.moto_id)
      .where('estado', '=', 'en_agua')
      .execute();
    await this.cambios.registrar(j.id);
    await this.eventos.servicio(id);
    await this.eventos.moto(j.id, f.moto_id);
    return this.lectura.obtener(id);
  }

  /**
   * Define o corrige quién atendió un alquiler o acompañó al menor. Con la bolsa común no cambia el pago de nadie: queda como
   * constancia de quién respondía por la moto, y el cambio queda en la auditoría.
   */
  async cambiarMotorista(
    usuario: UsuarioSesion,
    id: string,
    c: CambioMotoristaServicio,
  ): Promise<ServicioRespuesta> {
    const bd = this.unidad.bd;
    const f = await this.lectura.fila(id);
    exigirVersion(f, c.version);
    if (f.estado === 'anulado' || f.estado === 'liquidado') {
      throw ESTADO_INVALIDO('No se cambia el motorista de un servicio anulado o liquidado');
    }
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    if (c.motorista_id) await exigirEnTurno(bd, j.id, c.motorista_id);
    const motoristaMenorId = await acompananteDelMenor(bd, f, c.motorista_menor_id);
    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({
        motorista_id: c.motorista_id === undefined ? f.motorista_id : c.motorista_id,
        motorista_menor_id: motoristaMenorId,
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', id)
      .where('version', '=', c.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    await this.cambios.registrar(j.id);
    await this.eventos.servicio(id);
    await this.eventos.moto(j.id, f.moto_id);
    return this.lectura.obtener(id);
  }

  /** RF-022: el motivo va en `app.motivo` y queda en la auditoría con las horas antes y después (D-7). */
  async corregir(
    usuario: UsuarioSesion,
    id: string,
    c: CorreccionHoras,
  ): Promise<ServicioRespuesta> {
    const bd = this.unidad.bd;
    const f = await this.lectura.fila(id);
    exigirVersion(f, c.version);
    if (f.estado !== 'en_agua' && f.estado !== 'finalizado') {
      throw ESTADO_INVALIDO('Solo se corrigen las horas de un servicio en el agua o finalizado');
    }
    if (c.llegada_en && f.estado !== 'finalizado') {
      throw ESTADO_INVALIDO('El servicio todavía no tiene llegada');
    }
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    const ahora = Date.now();
    const revisar = (valor: string | undefined): Date | null => {
      if (!valor) return null;
      const hora = new Date(valor);
      if (hora.getTime() > ahora)
        throw HORA_INVALIDA('La hora corregida no puede ser posterior a la hora actual');
      if (fechaLocal(this.config.TZ_NEGOCIO, hora) !== j.fecha) {
        throw HORA_INVALIDA(
          `La hora corregida debe estar dentro de la fecha de la jornada (${j.fecha})`,
        );
      }
      return hora;
    };
    const salida = revisar(c.salida_en) ?? f.salida_en!;
    const llegada = revisar(c.llegada_en) ?? f.llegada_en;
    exigirHorasConCambios(f, salida, llegada);
    const cambios: Record<string, unknown> = { salida_en: salida };
    if (llegada) {
      const r = exceso(j, salida, llegada, f.minutos_contratados, f.valor_minuto);
      Object.assign(cambios, {
        llegada_en: llegada,
        minutos_reales: r.minutosReales,
        // Si se había decidido no cobrar el exceso, la decisión sigue en pie con las horas nuevas.
        ...(f.exceso_exonerado
          ? { minutos_exonerados: r.minutosExceso }
          : { minutos_exceso: r.minutosExceso, valor_exceso: r.valorExceso }),
      });
    }
    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({ ...cambios, version: eb('version', '+', 1), actualizado_por: usuario.id }))
      .where('id', '=', id)
      .where('version', '=', c.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    return this.trasCambiarValor(usuario, j.id, id, 'tras corrección de horas');
  }

  /**
   * RF-073: no cobrar los minutos de más, o volver a cobrarlos. El motivo queda en el servicio y en la auditoría.
   * Los minutos exonerados no son venta ni minutos cobrados, así que tampoco entran en la liquidación.
   */
  async decidirExceso(
    usuario: UsuarioSesion,
    id: string,
    d: DecisionExceso,
  ): Promise<ServicioRespuesta> {
    const bd = this.unidad.bd;
    const f = await this.lectura.fila(id);
    exigirVersion(f, d.version);
    if (f.estado !== 'finalizado') {
      throw ESTADO_INVALIDO('El exceso se decide después de registrar la llegada');
    }
    const j = await jornadaPorId(bd, f.jornada_id);
    exigirAbierta(j);
    if (d.cobrar !== f.exceso_exonerado) {
      throw ESTADO_INVALIDO(
        d.cobrar ? 'El exceso ya se está cobrando' : 'El exceso ya quedó sin cobro',
      );
    }
    if (!d.cobrar && f.minutos_exceso === 0) {
      throw new ErrorNegocio(422, 'SIN_EXCESO', 'Este servicio no tiene minutos de más por cobrar');
    }
    const minutos = d.cobrar ? f.minutos_exonerados : f.minutos_exceso;
    const hecho = await bd
      .updateTable('servicio')
      .set((eb) => ({
        exceso_exonerado: !d.cobrar,
        minutos_exceso: d.cobrar ? minutos : 0,
        minutos_exonerados: d.cobrar ? 0 : minutos,
        valor_exceso: d.cobrar ? new Decimal(f.valor_minuto).times(minutos).toFixed(2) : '0.00',
        exoneracion_motivo: d.cobrar ? null : d.motivo,
        exonerado_por: d.cobrar ? null : usuario.id,
        exonerado_en: d.cobrar ? null : new Date(),
        version: eb('version', '+', 1),
        actualizado_por: usuario.id,
      }))
      .where('id', '=', id)
      .where('version', '=', d.version)
      .executeTakeFirst();
    if (hecho.numUpdatedRows === 0n) throw VERSION_DESACTUALIZADA();
    return this.trasCambiarValor(usuario, j.id, id, 'porque no se cobra el exceso');
  }

  /** Si el cliente ya había pagado más de lo que ahora vale, queda la devolución como novedad. */
  private async trasCambiarValor(
    usuario: UsuarioSesion,
    jornadaId: string,
    id: string,
    causa: string,
  ): Promise<ServicioRespuesta> {
    const actualizado = await this.lectura.fila(id);
    // El saldo a favor es solo del alquiler: el dron no cambia con las horas.
    const saldo = saldoAlquiler(actualizado);
    if (centavos(saldo) < 0n) {
      await this.devoluciones.abrir({
        jornadaId,
        motoId: actualizado.moto_id,
        servicioId: id,
        usuarioId: usuario.id,
        descripcion: `Saldo a favor del cliente por ${pesos(restar('0.00', saldo))} ${causa}`,
      });
    }
    await this.cambios.registrar(jornadaId);
    await this.eventos.servicio(id);
    return this.lectura.obtener(id);
  }
}
