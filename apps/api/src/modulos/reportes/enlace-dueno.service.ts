// T161 · Enlace para compartir el reporte diario del dueño (RF-048, SRS 9.5): URL firmada de 7 días al PDF
// de la versión vigente y el mensaje de WhatsApp. El mensaje no lleva cifras: van en el PDF.
import { Inject, Injectable } from '@nestjs/common';
import type { EnlaceDueno } from '@malibu/contratos';
import { UnidadDeTrabajo } from '../../bd/unidad-trabajo.js';
import { fechaLocal } from '../../comun/fecha.js';
import { noEncontrado } from '../../comun/listados.js';
import { registrarEventoSeguridad } from '../../comun/permisos.guard.js';
import { exigirAlcanceDe } from '../../comun/registros.js';
import type { UsuarioSesion } from '../../comun/sesion.js';
import { CONFIG, type Configuracion } from '../../config.js';
import { EmpresaService } from '../empresa/empresa.service.js';
import { ALMACEN, type AlmacenObjetos } from '../../infra/almacen.js';
import { clavePdf } from '../cierre/pdf-claves.js';
import { fechaCorta } from './hojas.js';
import { PdfCierreService } from './pdf-cierre.service.js';

const DIAS = 7;
const SEGUNDOS = DIAS * 86_400;

/** Celular colombiano de 10 dígitos, con o sin el indicativo 57; si no lo es, `null`. */
export function celular(telefono: string | null): string | null {
  const digitos = (telefono ?? '').replace(/\D/g, '').replace(/^57(?=\d{10}$)/, '');
  return /^3\d{9}$/.test(digitos) ? digitos : null;
}

@Injectable()
export class EnlaceDuenoService {
  constructor(
    private readonly unidad: UnidadDeTrabajo,
    private readonly pdf: PdfCierreService,
    @Inject(ALMACEN) private readonly almacen: AlmacenObjetos,
    @Inject(CONFIG) private readonly config: Configuracion,
    private readonly empresa: EmpresaService,
  ) {}

  async crear(usuario: UsuarioSesion, jornadaId: string, duenoId: string): Promise<EnlaceDueno> {
    exigirAlcanceDe(usuario, ['administrador', 'secretaria'], 'El enlace lo comparte la oficina');
    const bd = this.unidad.bd;
    const dueno = await bd
      .selectFrom('dueno')
      .select(['nombre_completo', 'telefono'])
      .where('id', '=', duenoId)
      .executeTakeFirst();
    if (!dueno) throw noEncontrado('El dueño');
    // Genera el PDF si aún no existe: el enlace siempre abre un archivo.
    const { fecha, version } = await this.pdf.descargarDueno(usuario, jornadaId, duenoId);
    const url = await this.almacen.firmarLectura(
      clavePdf.dueno(jornadaId, version, duenoId),
      SEGUNDOS,
    );
    const vence = new Date(Date.now() + SEGUNDOS * 1000);
    await registrarEventoSeguridad(bd, {
      tipo: 'enlace_compartido',
      usuarioId: usuario.id,
      detalle: { jornada_id: jornadaId, dueno_id: duenoId, version, vence_en: vence.toISOString() },
    });
    const texto = [
      `Hola, ${dueno.nombre_completo}. Esta es la liquidación de sus motos del ${fechaCorta(fecha)}${
        version > 1 ? ` (versión ${version})` : ''
      }:`,
      url,
      `El enlace funciona hasta el ${fechaCorta(fechaLocal(this.config.TZ_NEGOCIO, vence))}.`,
      (await this.empresa.marca()).nombre,
    ].join('\n');
    const telefono = celular(dueno.telefono);
    return {
      url,
      vence_en: vence.toISOString(),
      whatsapp: `https://wa.me/${telefono ? `57${telefono}` : ''}?text=${encodeURIComponent(texto)}`,
      con_telefono: telefono !== null,
    };
  }
}
