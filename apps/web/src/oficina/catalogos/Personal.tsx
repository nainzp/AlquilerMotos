// T079 · O-14 Personal (RF-004): motoristas, planilleras, jefes de playa y vendedores, con filtro por
// cargo, alta y edición en panel lateral e inactivación (no si está en una jornada abierta). La cuenta
// llega enmascarada desde la API salvo para ADM y SEC. M05 no tiene exportación en la matriz.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  type EmpleadoRespuesta,
  EmpleadoRespuesta as EsquemaEmpleado,
  Paginado,
} from '@malibu/contratos';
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
import { useListado } from '../comun/listado.js';
import { PanelLateral } from '../comun/PanelLateral.js';
import { TIPOS_CUENTA } from './Duenos.js';

export const CARGOS = [
  { valor: 'motorista', texto: 'Motorista' },
  { valor: 'planillero', texto: 'Planillero(a)' },
  { valor: 'jefe_playa', texto: 'Jefe de playa' },
  { valor: 'vendedor', texto: 'Vendedor' },
] as const;
const NOMBRE_CARGO = Object.fromEntries(CARGOS.map((c) => [c.valor, c.texto])) as Record<
  string,
  string
>;
const TIPOS_DOCUMENTO = [
  { valor: 'CC', texto: 'Cédula de ciudadanía' },
  { valor: 'CE', texto: 'Cédula de extranjería' },
  { valor: 'PP', texto: 'Pasaporte' },
  { valor: 'PPT', texto: 'Permiso por protección temporal' },
];

type Formulario = {
  nombre_completo: string;
  tipo_documento: string;
  numero_documento: string;
  telefono: string;
  cargo: string;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
};

const VACIO: Formulario = {
  nombre_completo: '',
  tipo_documento: 'CC',
  numero_documento: '',
  telefono: '',
  cargo: 'motorista',
  banco: '',
  tipo_cuenta: '',
  numero_cuenta: '',
};

function desdeEmpleado(e: EmpleadoRespuesta): Formulario {
  return {
    nombre_completo: e.nombre_completo,
    tipo_documento: e.tipo_documento,
    numero_documento: e.numero_documento,
    telefono: e.telefono ?? '',
    cargo: e.cargo,
    banco: e.banco ?? '',
    tipo_cuenta: e.tipo_cuenta ?? '',
    numero_cuenta: e.numero_cuenta ?? '',
  };
}

export default function Personal() {
  const { tienePermiso } = useSesion();
  const consultas = useQueryClient();
  const toast = useToast();
  const listado = useListado();
  const [cargo, setCargo] = useState('');
  const [editando, setEditando] = useState<EmpleadoRespuesta | 'nuevo' | null>(null);
  const [form, setForm] = useState<Formulario>(VACIO);
  const [errores, setErrores] = useState<{ campos: ErroresCampo; general: string | null }>({
    campos: {},
    general: null,
  });
  const [inactivar, setInactivar] = useState<EmpleadoRespuesta | null>(null);

  const qs = listado.qs({ cargo: cargo || null });
  const datos = useQuery({
    queryKey: ['empleados', qs],
    queryFn: () => api.get(`/empleados${qs}`, { esquema: Paginado(EsquemaEmpleado) }),
  });

  const guardar = useMutation({
    mutationFn: async () => {
      const valores = sinVacios(form);
      if (editando === 'nuevo') return api.post('/empleados', valores);
      return api.patch(
        `/empleados/${editando!.id}`,
        cambiados(sinVacios(desdeEmpleado(editando!)), valores),
      );
    },
    onSuccess: () => {
      toast('exito', editando === 'nuevo' ? 'Empleado registrado' : 'Cambios guardados');
      setEditando(null);
      void consultas.invalidateQueries({ queryKey: ['empleados'] });
    },
    onError: (e) => setErrores(erroresDe(e)),
  });

  const confirmarInactivar = useMutation({
    mutationFn: (e: EmpleadoRespuesta) => api.post(`/empleados/${e.id}/inactivar`),
    onSuccess: () => {
      toast('exito', 'Empleado inactivado');
      void consultas.invalidateQueries({ queryKey: ['empleados'] });
    },
    onError: (e) => toast('error', e instanceof ErrorApi ? e.message : 'No se pudo inactivar'),
    onSettled: () => setInactivar(null),
  });

  const abrir = (e: EmpleadoRespuesta | 'nuevo') => {
    setForm(e === 'nuevo' ? VACIO : desdeEmpleado(e));
    setErrores({ campos: {}, general: null });
    setEditando(e);
  };
  const campo = (clave: keyof Formulario) => ({
    id: `empleado-${clave}`,
    value: form[clave],
    error: errores.campos[clave],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [clave]: e.target.value }),
  });

  const columnas: Columna<EmpleadoRespuesta>[] = [
    {
      clave: 'nombre',
      titulo: 'Nombre',
      celda: (e) => <span className="font-medium text-slate-900">{e.nombre_completo}</span>,
    },
    {
      clave: 'documento',
      titulo: 'Documento',
      celda: (e) => `${e.tipo_documento} ${e.numero_documento}`,
    },
    { clave: 'cargo', titulo: 'Cargo', celda: (e) => NOMBRE_CARGO[e.cargo] ?? e.cargo },
    { clave: 'telefono', titulo: 'Teléfono', celda: (e) => e.telefono ?? '—' },
    {
      clave: 'cuenta',
      titulo: 'Cuenta',
      celda: (e) => (e.banco ? `${e.banco} · ${e.numero_cuenta ?? ''}` : '—'),
    },
    { clave: 'usuario', titulo: 'Usuario', celda: (e) => e.usuario ?? '—' },
    { clave: 'estado', titulo: 'Estado', celda: (e) => <EstadoActivo activo={e.activo} /> },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      celda: (e) =>
        tienePermiso('M05', 'A') ? (
          <div className="flex gap-1">
            <AccionFila icono="edit" etiqueta="Editar" alPulsar={() => abrir(e)} />
            {e.activo ? (
              <AccionFila
                icono="block"
                etiqueta="Inactivar"
                peligro
                alPulsar={() => setInactivar(e)}
              />
            ) : null}
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Personal"
        descripcion="Equipo de playa: motoristas, planilleras, jefes de playa y vendedores"
        acciones={
          tienePermiso('M05', 'C') ? (
            <Boton icono="add" onClick={() => abrir('nuevo')}>
              Nuevo empleado
            </Boton>
          ) : null
        }
      />
      <FiltrosCatalogo listado={listado} marcador="Nombre o documento">
        <label className="text-sm">
          <span className="text-slate-600">Cargo</span>
          <select
            className="mt-1 block rounded-lg border-slate-200 text-sm"
            value={cargo}
            onChange={(e) => {
              setCargo(e.target.value);
              listado.setPagina(1);
            }}
          >
            <option value="">Todos</option>
            {CARGOS.map((c) => (
              <option key={c.valor} value={c.valor}>
                {c.texto}
              </option>
            ))}
          </select>
        </label>
      </FiltrosCatalogo>
      {datos.isPending ? (
        <EsqueletoFilas />
      ) : (
        <Tabla
          columnas={columnas}
          filas={datos.data?.datos ?? []}
          claveFila={(e) => e.id}
          total={datos.data?.total ?? 0}
          pagina={listado.pagina}
          tamano={listado.tamano}
          alCambiarPagina={listado.setPagina}
          alCambiarTamano={listado.setTamano}
          vacio="No hay empleados con estos filtros"
        />
      )}

      <PanelLateral
        abierto={editando !== null}
        titulo={editando === 'nuevo' ? 'Nuevo empleado' : 'Editar empleado'}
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
        <div className="grid grid-cols-2 gap-3">
          <Selector etiqueta="Cargo" opciones={CARGOS} {...campo('cargo')} />
          <Campo etiqueta="Teléfono" inputMode="numeric" {...campo('telefono')} />
        </div>
        <Campo
          etiqueta="Banco"
          ayuda="Para la transferencia diaria del motorista"
          {...campo('banco')}
        />
        <div className="grid grid-cols-2 gap-3">
          <Selector etiqueta="Tipo de cuenta" opciones={TIPOS_CUENTA} {...campo('tipo_cuenta')} />
          <Campo etiqueta="Número de cuenta" {...campo('numero_cuenta')} />
        </div>
        <p className="text-xs text-slate-500">
          El usuario de acceso se vincula desde Administración › Usuarios.
        </p>
      </PanelLateral>

      <ModalConfirmacion
        abierto={inactivar !== null}
        titulo="Inactivar empleado"
        resumen={`${inactivar?.nombre_completo ?? ''} dejará de asignarse a las jornadas. Si está en la jornada abierta, retírelo antes.`}
        textoConfirmar="Inactivar"
        variante="peligro"
        cargando={confirmarInactivar.isPending}
        alConfirmar={() => inactivar && confirmarInactivar.mutate(inactivar)}
        alCancelar={() => setInactivar(null)}
      />
    </div>
  );
}
