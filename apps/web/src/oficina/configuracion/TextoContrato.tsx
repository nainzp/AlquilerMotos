// O-21 · Texto del contrato que firman los clientes. Cada cambio crea una versión nueva; los contratos ya
// firmados conservan la suya. Edita el administrador (M01 A); la secretaria y el jefe de playa lo consultan.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { PlantillaContrato, POR_DEFINIR } from '@malibu/contratos';
import { api, ErrorApi } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearFecha } from '../../comun/formato.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { CLAVE_JORNADA } from '../../comun/tiempo-real.js';
import { Encabezado } from '../comun/Encabezado.js';
import { type ErroresCampo, erroresDe } from '../comun/formularios.js';

type Texto = Pick<PlantillaContrato, 'titulo' | 'clausulas' | 'declaracion' | 'instrucciones'>;
const CLAVE = ['contrato', 'plantilla'];
const CAMPOS: {
  id: keyof Texto;
  etiqueta: string;
  ayuda: string;
  filas: number;
  maximo: number;
}[] = [
  { id: 'titulo', etiqueta: 'Título', ayuda: '', filas: 1, maximo: 120 },
  {
    id: 'clausulas',
    etiqueta: 'Condiciones',
    ayuda: 'Separe los párrafos con una línea en blanco.',
    filas: 16,
    maximo: 10_000,
  },
  {
    id: 'declaracion',
    etiqueta: 'Declaración del cliente',
    ayuda: 'Lo que acepta al firmar.',
    filas: 8,
    maximo: 5_000,
  },
  {
    id: 'instrucciones',
    etiqueta: 'Instrucciones recibidas',
    ayuda: 'El cliente responde Sí o No.',
    filas: 3,
    maximo: 1_000,
  },
];

const textoDe = (p: PlantillaContrato): Texto => ({
  titulo: p.titulo,
  clausulas: p.clausulas,
  declaracion: p.declaracion,
  instrucciones: p.instrucciones,
});

export default function TextoContrato() {
  const { tienePermiso } = useSesion();
  const edita = tienePermiso('M01', 'A');
  const consultas = useQueryClient();
  const toast = useToast();
  const consulta = useQuery({
    queryKey: CLAVE,
    queryFn: () => api.get('/contrato/plantilla', { esquema: PlantillaContrato }),
  });
  const vigente = consulta.data;
  const [texto, setTexto] = useState<Texto | null>(null);
  const [errores, setErrores] = useState<{ campos: ErroresCampo; general: string | null }>({
    campos: {},
    general: null,
  });
  const id = vigente?.id;
  useEffect(() => {
    if (vigente) setTexto(textoDe(vigente));
    // Solo con una versión nueva: no pisa lo que se está escribiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const guardar = useMutation({
    mutationFn: () =>
      api.put('/contrato/plantilla', { id: vigente!.id, ...texto }, { esquema: PlantillaContrato }),
    onSuccess: (p) => {
      consultas.setQueryData(CLAVE, p);
      void consultas.invalidateQueries({ queryKey: CLAVE_JORNADA });
      setErrores({ campos: {}, general: null });
      toast('exito', 'Contrato guardado: rige para los que se firmen desde ahora');
    },
    onError: (e) => {
      setErrores(erroresDe(e));
      if (e instanceof ErrorApi && e.codigo === 'VERSION_DESACTUALIZADA') {
        void consultas.invalidateQueries({ queryKey: CLAVE });
      }
    },
  });

  const encabezado = (
    <Encabezado
      titulo="Contrato"
      descripcion={
        edita
          ? 'Texto que lee y firma el cliente al alquilar.'
          : 'Solo el administrador puede cambiar este texto.'
      }
    />
  );
  if (consulta.isError) {
    return (
      <div className="space-y-4">
        {encabezado}
        <p role="alert" className="text-sm text-rose-700">
          {consulta.error instanceof Error ? consulta.error.message : 'No se pudo cargar'}
        </p>
      </div>
    );
  }
  if (!vigente || !texto) {
    return (
      <div className="space-y-4">
        {encabezado}
        <EsqueletoFilas />
      </div>
    );
  }
  const pendiente = CAMPOS.map((c) => POR_DEFINIR.exec(texto[c.id])?.[0]).find(Boolean);
  const sinCambios = CAMPOS.every((c) => texto[c.id] === vigente[c.id]);
  return (
    <div className="space-y-4">
      {encabezado}
      {pendiente ? (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
          Falta completar «{pendiente}» en el texto. Los clientes lo verán así hasta que se cambie.
        </p>
      ) : null}
      <form
        noValidate
        className="superficie max-w-4xl space-y-4 p-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          guardar.mutate();
        }}
      >
        {CAMPOS.map((c) => (
          <div key={c.id}>
            <label htmlFor={`contrato-${c.id}`} className="text-sm font-medium text-slate-700">
              {c.etiqueta}
            </label>
            <textarea
              id={`contrato-${c.id}`}
              rows={c.filas}
              maxLength={c.maximo}
              readOnly={!edita}
              aria-invalid={Boolean(errores.campos[c.id])}
              className="mt-1 block w-full rounded-lg border-campo text-sm leading-relaxed"
              value={texto[c.id]}
              onChange={(e) => setTexto({ ...texto, [c.id]: e.target.value })}
            />
            <p
              className={`mt-1 text-xs ${errores.campos[c.id] ? 'text-rose-700' : 'text-slate-500'}`}
            >
              {errores.campos[c.id] ?? c.ayuda}
            </p>
          </div>
        ))}
        <p className="text-xs text-slate-500">
          Versión {vigente.id}, del {formatearFecha(vigente.creado_en)}. Los contratos ya firmados
          conservan el texto que se aceptó.
        </p>
        {errores.general ? (
          <p role="alert" className="text-sm text-rose-700">
            {errores.general}
          </p>
        ) : null}
        {edita ? (
          <div className="flex justify-end gap-2">
            <Boton
              type="button"
              variante="secundario"
              disabled={sinCambios || guardar.isPending}
              onClick={() => {
                setTexto(textoDe(vigente));
                setErrores({ campos: {}, general: null });
              }}
            >
              Descartar cambios
            </Boton>
            <Boton type="submit" icono="save" cargando={guardar.isPending} disabled={sinCambios}>
              Guardar
            </Boton>
          </div>
        ) : null}
      </form>
    </div>
  );
}
