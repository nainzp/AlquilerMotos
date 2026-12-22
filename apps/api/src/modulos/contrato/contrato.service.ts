// Contrato de alquiler: consulta, PDF y texto. Lo firmado no cambia; la moto, el tiempo total, el valor, los
// pagos y las horas salen del servicio, así que el mismo contrato pasa de «en curso» a «cerrado» cuando se
// registra la llegada. El PDF se imprime al pedirlo y no se guarda: así no quedan copias con datos personales.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type {
  ContratoRespuesta,
  PersonaContrato,
  PlantillaContrato,
  PlantillaEntrada,
} from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { exigirAlcance } from '../../comun/alcance.js';
import { ErrorNegocio } from '../../comun/errores.js';
import { iso } from '../../comun/listados.js';
import type { Alcance } from '../../comun/permisos.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { GENERADOR_PDF, type GeneradorPdf } from '../../infra/pdf.js';
import { EmpresaService } from '../empresa/empresa.service.js';
import { plantillaContrato } from '../reportes/plantillas/contrato.js';
import { ServiciosLectura } from '../servicios/lectura.service.js';
import { propiedad } from '../servicios/reglas.js';
import { plantillaPorId, plantillaVigente } from './plantilla.js';

const SIN_PLANTILLA = () =>
  new ErrorNegocio(404, 'NO_ENCONTRADO', 'El texto del contrato no está configurado');

@Injectable()
export class ContratoService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly lectura: ServiciosLectura,
    private readonly empresa: EmpresaService,
    @Inject(GENERADOR_PDF) private readonly generador: GeneradorPdf,
    @Inject(CONFIG) private readonly config: Configuracion,
  ) {}

  async obtener(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    servicioId: string,
  ): Promise<ContratoRespuesta> {
    const bd = this.unidad.bd;
    const s = await this.lectura.fila(servicioId);
    exigirAlcance(usuario, alcance, propiedad(s));
    const c = await bd
      .selectFrom('contrato as c')
      .innerJoin('jornada as j', 'j.id', 'c.jornada_id')
      .innerJoin('moto as m', 'm.id', 'c.moto_id')
      .leftJoin('empleado as pl', 'pl.id', 'j.planillero_id')
      .selectAll('c')
      .select([sql<string>`m.nombre::text`.as('moto_firmada'), 'pl.nombre_completo as planillera'])
      .where('c.servicio_id', '=', servicioId)
      .executeTakeFirst();
    if (!c) throw new ErrorNegocio(404, 'SIN_CONTRATO', 'Este servicio no tiene contrato');
    const [personas, plantilla, pagos] = await Promise.all([
      bd
        .selectFrom('contrato_persona')
        .selectAll()
        .where('contrato_id', '=', c.id)
        .orderBy('orden')
        .execute(),
      plantillaPorId(bd, c.plantilla_id),
      this.lectura.pagos(servicioId),
    ]);
    const cerrado = s.llegada_en !== null;
    return {
      id: c.id,
      numero: Number(c.numero),
      estado: s.estado === 'anulado' ? 'anulado' : cerrado ? 'cerrado' : 'en_curso',
      servicio_id: servicioId,
      plantilla: plantilla!,
      personas: personas.map((p) => ({
        orden: p.orden,
        nombre: p.nombre,
        tipo_documento: p.tipo_documento as PersonaContrato['tipo_documento'],
        numero_documento: p.numero_documento,
        expedido_en: p.expedido_en,
        edad: p.edad,
        celular: p.celular,
        direccion: p.direccion,
        ciudad: p.ciudad,
        hospedaje: p.hospedaje,
        firma: p.firma as PersonaContrato['firma'],
      })),
      moto: s.moto_nombre,
      moto_al_firmar: c.moto_id === s.moto_id ? null : c.moto_firmada,
      motorista: s.motorista_id ? s.motorista_nombre : null,
      planillera: c.planillera,
      minutos_iniciales: c.minutos_iniciales,
      valor_inicial: c.valor_inicial,
      minutos_contratados: s.minutos_contratados,
      minutos_exceso: s.minutos_exceso,
      minutos_totales: cerrado ? s.minutos_contratados + s.minutos_exceso : null,
      valor_total: s.valor_total ?? '0.00',
      usa_dron: c.usa_dron,
      valor_dron: c.valor_dron,
      instrucciones_recibidas: c.instrucciones_recibidas,
      medios_pago: pagos
        .filter((p) => !p.anulado)
        .map((p) => ({ nombre: p.medio_pago.nombre, valor: p.valor, recargo: p.recargo })),
      salida_en: iso(s.salida_en),
      llegada_en: iso(s.llegada_en),
      firmado_en: iso(c.firmado_en)!,
      hash_contenido: c.hash_contenido,
    };
  }

  async pdf(
    usuario: UsuarioSesion,
    alcance: Alcance | undefined,
    servicioId: string,
  ): Promise<{ bytes: Uint8Array; nombre: string }> {
    const contrato = await this.obtener(usuario, alcance, servicioId);
    const empresa = await this.empresa.obtener();
    const html = plantillaContrato({
      contrato,
      empresa: {
        razon_social: empresa.razon_social || empresa.nombre_comercial,
        nit: empresa.nit,
        direccion: empresa.direccion,
        telefono: empresa.telefono,
      },
      marca: await this.empresa.marca(),
      zona: this.config.TZ_NEGOCIO,
      generado_en: new Date().toISOString(),
    });
    return {
      bytes: await this.generador.generar(html),
      nombre: `contrato-${contrato.numero}${contrato.estado === 'en_curso' ? '-en-curso' : ''}.pdf`,
    };
  }

  async plantilla(): Promise<PlantillaContrato> {
    const p = await plantillaVigente(this.unidad.bd);
    if (!p) throw SIN_PLANTILLA();
    return p;
  }

  /** Guarda una versión nueva del texto; rige para los contratos que se firmen desde ahora. */
  async cambiarPlantilla(usuario: UsuarioSesion, e: PlantillaEntrada): Promise<PlantillaContrato> {
    const bd = this.unidad.bd;
    // Dos administradores que guardan a la vez: el segundo espera y ve la versión del primero.
    await sql`SELECT pg_advisory_xact_lock(hashtext('contrato_plantilla'))`.execute(bd);
    const vigente = await this.plantilla();
    if (vigente.id !== e.id) {
      throw new ErrorNegocio(
        409,
        'VERSION_DESACTUALIZADA',
        'Otra persona cambió el contrato mientras editaba. Recargue y vuelva a intentar.',
      );
    }
    const { id: _id, ...texto } = e;
    const igual = (Object.keys(texto) as (keyof typeof texto)[]).every(
      (k) => texto[k] === vigente[k],
    );
    if (igual) return vigente;
    await bd
      .insertInto('contrato_plantilla')
      .values({ ...texto, creado_por: usuario.id })
      .execute();
    return this.plantilla();
  }
}
