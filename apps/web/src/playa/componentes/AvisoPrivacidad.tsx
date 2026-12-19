// T175 · Aviso de privacidad de M-04 (RNF-17, Ley 1581 de 2012): aparece cuando se escriben el nombre o el
// teléfono del cliente, para leérselo antes de anotarlos. Los datos del responsable (razón social, NIT y
// canal para ejercer los derechos) los debe dar el cliente: mientras tanto se muestran como pendientes
// (pregunta C-2 de docs/Despliegue y pendientes.md). El texto completo lo valida el cliente.
import { Icono } from '../../comun/componentes/Icono.js';

/** Datos del responsable del tratamiento. PENDIENTE (C-2): reemplazar los null por los datos del cliente. */
export const RESPONSABLE_DATOS: {
  razonSocial: string | null;
  nit: string | null;
  contacto: string | null;
} = { razonSocial: null, nit: null, contacto: null };

const pendiente = (valor: string | null, que: string) => valor ?? `[${que} por confirmar]`;

export function AvisoPrivacidad({ meses }: { meses: number }) {
  const r = RESPONSABLE_DATOS;
  return (
    <aside
      aria-label="Aviso de privacidad"
      className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-slate-700"
    >
      <Icono nombre="shield_person" className="!text-lg text-sky-700" />
      <p>
        <strong className="font-semibold text-slate-900">Aviso de privacidad. </strong>
        Léaselo al cliente antes de anotar sus datos. El nombre y el teléfono son opcionales y solo
        se usan para identificar este alquiler y contactarle si hay una novedad con él. Se borran a
        los {meses} meses. Puede conocerlos, corregirlos o pedir que se borren escribiendo a{' '}
        {pendiente(r.contacto, 'contacto')}. Responsable: {pendiente(r.razonSocial, 'razón social')}
        , NIT {pendiente(r.nit, 'número')} (Ley 1581 de 2012).
      </p>
    </aside>
  );
}
