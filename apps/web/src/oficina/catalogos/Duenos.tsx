// T078 · O-13 Dueños (RF-001, RF-005): listado con búsqueda, alta y edición en panel lateral,
// inactivación con confirmación (la API lista las motos activas que impiden inactivar) y exportación.
// La cuenta bancaria llega enmascarada desde la API salvo para ADM y SEC.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { type DuenoRespuesta, Paginado, DuenoRespuesta as EsquemaDueno } from '@malibu/contratos';
import { api, ErrorApi } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { type Columna, Tabla } from '../../comun/componentes/Tabla.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { Campo, Selector } from '../comun/Campo.js';
import { AccionFila, Encabezado, EstadoActivo, FiltrosCatalogo } from '../comun/Encabezado.js';
import { cambiados, type ErroresCampo, erroresDe, sinVacios } from '../comun/formularios.js';
import { exportar, useListado } from '../comun/listado.js';
import { PanelLateral } from '../comun/PanelLateral.js';

const TIPOS_DOCUMENTO = [
  { valor: 'CC', texto: 'Cédula de ciudadanía' },
  { valor: 'CE', texto: 'Cédula de extranjería' },
  { valor: 'NIT', texto: 'NIT' },
  { valor: 'PP', texto: 'Pasaporte' },
];
export const TIPOS_CUENTA = [
  { valor: '', texto: 'Sin cuenta' },
  { valor: 'ahorros', texto: 'Ahorros' },
  { valor: 'corriente', texto: 'Corriente' },
  { valor: 'billetera', texto: 'Billetera (Nequi, Daviplata)' },
];

type Formulario = {
  nombre_completo: string;
  tipo_documento: string;
  numero_documento: string;
  telefono: string;
  email: string;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
};

const VACIO: Formulario = {
  nombre_completo: '',
  tipo_documento: 'CC',
  numero_documento: '',
  telefono: '',
  email: '',
  banco: '',
  tipo_cuenta: '',
  numero_cuenta: '',
};

function desdeDueno(d: DuenoRespuesta): Formulario {
  return {
    nombre_completo: d.nombre_completo,
    tipo_documento: d.tipo_documento,
    numero_documento: d.numero_documento,
    telefono: d.telefono ?? '',
    email: d.email ?? '',
    banco: d.banco ?? '',
    tipo_cuenta: d.tipo_cuenta ?? '',
    numero_cuenta: d.numero_cuenta ?? '',
  };
}

export default function Duenos() {
  const { tienePermiso } = useSesion();
  const consultas = useQueryClient();
  const toast = useToast();
  const listado = useListado();
  const [editando, setEditando] = useState<DuenoRespuesta | 'nuevo' | null>(null);
  const [form, setForm] = useState<Formulario>(VACIO);
  const [errores, setErrores] = useState<{ campos: ErroresCampo; general: string | null }>({
    campos: {},
    general: null,
  });
  const [inactivar, setInactivar] = useState<DuenoRespuesta | null>(null);

  const datos = useQuery({
    queryKey: ['duenos', listado.qs()],
    queryFn: () => api.get(`/duenos${listado.qs()}`, { esquema: Paginado(EsquemaDueno) }),
  });

  const guardar = useMutation({
    mutationFn: async () => {
      const valores = sinVacios(form);
      if (editando === 'nuevo') return api.post('/duenos', valores);
      const original = sinVacios(desdeDueno(editando!));
      return api.patch(`/duenos/${editando!.id}`, cambiados(original, valores));
    },
    onSuccess: () => {
      toast('exito', editando === 'nuevo' ? 'Dueño registrado' : 'Cambios guardados');
      setEditando(null);
      void consultas.invalidateQueries({ queryKey: ['duenos'] });
    },
    onError: (e) => setErrores(erroresDe(e)),
  });

  const confirmarInactivar = useMutation({
    mutationFn: (d: DuenoRespuesta) => api.post(`/duenos/${d.id}/inactivar`),
    onSuccess: () => {
      toast('exito', 'Dueño inactivado');
      void consultas.invalidateQueries({ queryKey: ['duenos'] });
    },
    onError: (e) => toast('error', e instanceof ErrorApi ? e.message : 'No se pudo inactivar'),
    onSettled: () => setInactivar(null),
  });

  const abrir = (d: DuenoRespuesta | 'nuevo') => {
    setForm(d === 'nuevo' ? VACIO : desdeDueno(d));
    setErrores({ campos: {}, general: null });
    setEditando(d);
  };
  const campo = (clave: keyof Formulario) => ({
    id: `dueno-${clave}`,
    value: form[clave],
    error: errores.campos[clave],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [clave]: e.target.value }),
  });

  const columnas: Columna<DuenoRespuesta>[] = [
    {
      clave: 'nombre',
      titulo: 'Nombre',
      celda: (d) => <span className="font-medium text-slate-900">{d.nombre_completo}</span>,
    },
    {
      clave: 'documento',
      titulo: 'Documento',
      celda: (d) => `${d.tipo_documento} ${d.numero_documento}`,
    },
    { clave: 'telefono', titulo: 'Teléfono', celda: (d) => d.telefono ?? '—' },
    {
      clave: 'motos',
      titulo: 'Motos',
      celda: (d) =>
        d.motos.length === 0
          ? '—'
          : d.motos.map((m) => (m.activo ? m.nombre : `${m.nombre} (inactiva)`)).join(', '),
    },
    {
      clave: 'cuenta',
      titulo: 'Banco / cuenta',
      celda: (d) => (d.banco ? `${d.banco} · ${d.numero_cuenta ?? ''}` : '—'),
    },
    { clave: 'usuario', titulo: 'Usuario de consulta', celda: (d) => d.usuario ?? '—' },
    { clave: 'estado', titulo: 'Estado', celda: (d) => <EstadoActivo activo={d.activo} /> },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      celda: (d) =>
        tienePermiso('M04', 'A') ? (
          <div className="flex gap-1">
            <AccionFila icono="edit" etiqueta="Editar" alPulsar={() => abrir(d)} />
            {d.activo ? (
              <AccionFila
                icono="block"
                etiqueta="Inactivar"
                peligro
                alPulsar={() => setInactivar(d)}
              />
            ) : null}
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Dueños"
        descripcion="Propietarios de las motos y su cuenta para la transferencia diaria"
        acciones={
          <>
            {tienePermiso('M04', 'E') ? (
              <Boton
                variante="secundario"
                icono="download"
                onClick={() =>
                  void exportar('/duenos', listado.filtros).catch(() =>
                    toast('error', 'No se pudo exportar'),
                  )
                }
              >
                Exportar
              </Boton>
            ) : null}
            {tienePermiso('M04', 'C') ? (
              <Boton icono="add" onClick={() => abrir('nuevo')}>
                Nuevo dueño
              </Boton>
            ) : null}
          </>
        }
      />
      <FiltrosCatalogo listado={listado} marcador="Nombre o documento" />
      {datos.isPending ? (
        <EsqueletoFilas />
      ) : (
        <Tabla
          columnas={columnas}
          filas={datos.data?.datos ?? []}
          claveFila={(d) => d.id}
          total={datos.data?.total ?? 0}
          pagina={listado.pagina}
          tamano={listado.tamano}
          alCambiarPagina={listado.setPagina}
          alCambiarTamano={listado.setTamano}
          vacio="No hay dueños con estos filtros"
        />
      )}

      <PanelLateral
        abierto={editando !== null}
        titulo={editando === 'nuevo' ? 'Nuevo dueño' : 'Editar dueño'}
        alCerrar={() => setEditando(null)}
        alGuardar={() => guardar.mutate()}
        guardando={guardar.isPending}
        error={errores.general}
      >
        <Campo etiqueta="Nombre completo" required {...campo('nombre_completo')} />
        <div className="grid grid-cols-2 gap-3">
          <Selector
            etiqueta="Tipo de documento"
            opciones={TIPOS_DOCUMENTO}
            {...campo('tipo_documento')}
          />
          <Campo etiqueta="Número" required {...campo('numero_documento')} />
        </div>
        <Campo etiqueta="Teléfono" inputMode="numeric" {...campo('telefono')} />
        <Campo etiqueta="Correo" type="email" {...campo('email')} />
        <Campo
          etiqueta="Banco"
          ayuda="Si indica el banco, el número de cuenta es obligatorio"
          {...campo('banco')}
        />
        <div className="grid grid-cols-2 gap-3">
          <Selector etiqueta="Tipo de cuenta" opciones={TIPOS_CUENTA} {...campo('tipo_cuenta')} />
          <Campo etiqueta="Número de cuenta" {...campo('numero_cuenta')} />
        </div>
      </PanelLateral>

      <ModalConfirmacion
        abierto={inactivar !== null}
        titulo="Inactivar dueño"
        resumen={`${inactivar?.nombre_completo ?? ''} dejará de aparecer en la operación. Sus motos activas deben reasignarse antes.`}
        textoConfirmar="Inactivar"
        variante="peligro"
        cargando={confirmarInactivar.isPending}
        alConfirmar={() => inactivar && confirmarInactivar.mutate(inactivar)}
        alCancelar={() => setInactivar(null)}
      />
    </div>
  );
}
