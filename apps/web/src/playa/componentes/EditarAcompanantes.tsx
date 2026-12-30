// Agregar acompañantes a un contrato ya firmado, corregir los que tiene o quitarlos, mientras la moto no haya
// vuelto (M-06 y O-05). Lo firmado antes queda guardado; exige señal porque los datos no se guardan en el celular.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ContratoRespuesta, type ServicioRespuesta } from '@malibu/contratos';
import { api } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { HojaInferior } from '../../comun/componentes/HojaInferior.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { RecuadroFirma } from '../../comun/contrato/RecuadroFirma.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { nuevoId } from '../../offline/cola.js';
import {
  type AcompananteForm,
  acompanantesDe,
  cuerpoAcompanantes,
  esMenor,
  problemaAcompanantes,
} from '../contrato.js';
import { useJornada } from '../hooks/useJornada.js';
import { CamposAcompanantes, MotoristaDelMenor } from './FormularioContrato.js';

function Editor({
  servicio,
  contrato,
  alCerrar,
}: {
  servicio: ServicioRespuesta;
  contrato: ContratoRespuesta;
  alCerrar: () => void;
}) {
  const toast = useToast();
  const consultas = useQueryClient();
  const { data: estado } = useJornada();
  const [lista, setLista] = useState<AcompananteForm[]>(() => acompanantesDe(contrato, nuevoId));
  const [inicial] = useState(lista);
  const [menorId, setMenorId] = useState(servicio.motorista_menor?.id ?? '');
  const [intento, setIntento] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problema = problemaAcompanantes(lista);
  const conMenor = lista.some(esMenor);
  const guardar = useMutation({
    mutationFn: () =>
      api.put(
        `/servicios/${servicio.id}/contrato/acompanantes`,
        {
          version: servicio.version,
          acompanantes: cuerpoAcompanantes(lista),
          motorista_menor_id: conMenor ? menorId || null : null,
        },
        { esquema: ContratoRespuesta },
      ),
    onSuccess: () => {
      toast('exito', 'Acompañantes actualizados');
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      void consultas.invalidateQueries({ queryKey: ['servicios'] });
      alCerrar();
    },
    onError: (e) => {
      setError(e.message);
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
    },
  });
  /** Una firma es de quien firmó: si cambia la persona, firma otra vez. */
  const cambiar = (nueva: AcompananteForm[]) =>
    setLista(
      nueva.map((a) => {
        const antes = lista.find((x) => x.clave === a.clave);
        const otra =
          antes &&
          antes.firma === a.firma &&
          (antes.nombre !== a.nombre || antes.numero_documento !== a.numero_documento);
        return otra ? { ...a, firma: [] } : a;
      }),
    );
  const aviso = error ?? (intento ? problema : null);
  return (
    <HojaInferior
      abierta
      titulo="Acompañantes"
      alCerrar={alCerrar}
      conCambios={lista !== inicial}
      pie={
        <>
          {aviso ? (
            <p
              role="alert"
              className={`mb-2 text-sm ${error ? 'text-rose-700' : 'text-amber-700'}`}
            >
              {aviso}
            </p>
          ) : null}
          <Boton
            tactil
            className="w-full"
            cargando={guardar.isPending}
            onClick={() => {
              setIntento(true);
              setError(null);
              if (!problema) guardar.mutate();
            }}
          >
            Guardar acompañantes
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        {lista.length === 0 ? (
          <p className="text-sm text-slate-600">El contrato no tiene acompañantes.</p>
        ) : null}
        <CamposAcompanantes valor={lista} alCambiar={cambiar} />
        {conMenor ? (
          <MotoristaDelMenor
            motoristas={estado?.motoristas ?? []}
            valor={menorId}
            alCambiar={setMenorId}
          />
        ) : null}
        {lista.map((a, i) => (
          <RecuadroFirma
            key={a.clave}
            etiqueta={`Firma del acompañante ${i + 1}${esMenor(a) ? ' (opcional)' : ''}`}
            valor={a.firma}
            alCambiar={(firma) =>
              setLista((l) => l.map((x) => (x.clave === a.clave ? { ...x, firma } : x)))
            }
          />
        ))}
      </div>
    </HojaInferior>
  );
}

export function EditarAcompanantes({
  servicio,
  alCerrar,
}: {
  servicio: ServicioRespuesta;
  alCerrar: () => void;
}) {
  const consulta = useQuery({
    queryKey: ['servicios', 'contrato', servicio.id, servicio.version],
    queryFn: () => api.get(`/servicios/${servicio.id}/contrato`, { esquema: ContratoRespuesta }),
    gcTime: 0,
  });
  if (consulta.data)
    return <Editor servicio={servicio} contrato={consulta.data} alCerrar={alCerrar} />;
  return (
    <HojaInferior abierta titulo="Acompañantes" alCerrar={alCerrar}>
      <p className="text-sm text-slate-600">
        {consulta.isError ? consulta.error.message : 'Cargando el contrato…'}
      </p>
    </HojaInferior>
  );
}
