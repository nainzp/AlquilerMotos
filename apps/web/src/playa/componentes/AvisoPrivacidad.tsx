// T175 · Aviso de privacidad de M-04 (RNF-17, Ley 1581 de 2012): aparece cuando se escriben el nombre o el
// teléfono del cliente, para leérselo antes de anotarlos. Los datos del responsable (razón social, NIT y
// canal de contacto) se configuran en la oficina, en «Empresa y marca» (O-20, tabla `empresa`).
import { Icono } from '../../comun/componentes/Icono.js';

export interface ResponsablePrivacidad {
  razonSocial?: string | null;
  nit?: string | null;
  contacto?: string | null;
}

const valorOPendiente = (valor: string | null | undefined, que: string) => {
  const limpio = valor?.trim();
  return limpio ? limpio : `[${que} por configurar en Empresa y marca]`;
};

export function AvisoPrivacidad({
  meses,
  responsable,
  conContrato = false,
}: {
  meses: number;
  /** Con contrato, los datos son los del contrato y no son opcionales. */
  conContrato?: boolean;
  responsable?: ResponsablePrivacidad;
}) {
  return (
    <aside
      aria-label="Aviso de privacidad"
      className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-slate-700"
    >
      <Icono nombre="shield_person" className="!text-lg text-sky-700" />
      <p>
        <strong className="font-semibold text-slate-900">Aviso de privacidad. </strong>
        Léaselo al cliente antes de anotar sus datos.{' '}
        {conContrato
          ? 'Los datos, los documentos y las firmas del cliente y de sus acompañantes se usan solo para este contrato y para contactarles si hay una novedad.'
          : 'El nombre y el teléfono son opcionales y solo se usan para identificar este alquiler y contactarle si hay una novedad con él.'}{' '}
        Se borran a los {meses} meses. Puede conocerlos, corregirlos o pedir que se borren
        escribiendo a {valorOPendiente(responsable?.contacto, 'contacto')}. Responsable:{' '}
        {valorOPendiente(responsable?.razonSocial, 'razón social')}, NIT{' '}
        {valorOPendiente(responsable?.nit, 'NIT')} (Ley 1581 de 2012).
      </p>
    </aside>
  );
}
