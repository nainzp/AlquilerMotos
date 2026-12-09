// T081 · O-17 Usuarios (RF-057, RF-061): Usuario, Nombre, Rol, Vínculo, Último acceso y Estado; editar,
// restablecer contraseña, cerrar sesiones, inactivar o reactivar y desbloquear. La contraseña temporal
// se muestra una sola vez y exige cambio en el primer ingreso.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ClaveRestablecida,
  DuenoRespuesta,
  EmpleadoRespuesta,
  Paginado,
  type Rol,
  UsuarioCreado,
  type UsuarioRespuesta,
  UsuarioRespuesta as EsquemaUsuario,
} from '@malibu/contratos';
import { api, ErrorApi } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { NOMBRE_ROL } from '../../comun/componentes/Perfil.js';
import { type Columna, Tabla } from '../../comun/componentes/Tabla.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { formatearFecha, formatearHora } from '../../comun/formato.js';
import { useYo } from '../../comun/sesion/ContextoSesion.js';
import { Campo, Selector } from '../comun/Campo.js';
import { AccionFila, Encabezado, FiltrosCatalogo } from '../comun/Encabezado.js';
import { cambiados, type ErroresCampo, erroresDe, sinVacios } from '../comun/formularios.js';
import { useListado } from '../comun/listado.js';
import { PanelLateral } from '../comun/PanelLateral.js';

const ROLES = Object.entries(NOMBRE_ROL).map(([valor, texto]) => ({ valor, texto }));
const ROLES_PLAYA: readonly string[] = ['jefe_playa', 'planillero', 'motorista', 'vendedor'];

type Formulario = {
  usuario: string;
  nombre_completo: string;
  rol: string;
  email: string;
  telefono: string;
  vinculo: string;
};

const VACIO: Formulario = {
  usuario: '',
  nombre_completo: '',
  rol: 'motorista',
  email: '',
  telefono: '',
  vinculo: '',
};

function desdeUsuario(u: UsuarioRespuesta): Formulario {
  return {
    usuario: u.usuario,
    nombre_completo: u.nombre_completo,
    rol: u.rol,
    email: u.email ?? '',
    telefono: u.telefono ?? '',
    vinculo: u.vinculo?.id ?? '',
  };
}

/** Cuerpo para la API: el vínculo va a `dueno_id` o `empleado_id` según el rol. */
export function cuerpoUsuario(f: Formulario, nuevo: boolean) {
  const { vinculo, usuario, ...resto } = sinVacios(f);
  return {
    ...(nuevo ? { usuario } : {}),
    ...resto,
    dueno_id: f.rol === 'dueno' ? vinculo : null,
    empleado_id: ROLES_PLAYA.includes(f.rol) ? vinculo : null,
  };
}

const ESTADO: Record<UsuarioRespuesta['estado'], { texto: string; clases: string; icono: string }> =
  {
    activo: { texto: 'Activo', clases: 'bg-emerald-50 text-emerald-700', icono: 'check_circle' },
    inactivo: { texto: 'Inactivo', clases: 'bg-slate-100 text-slate-600', icono: 'block' },
    bloqueado: { texto: 'Bloqueado', clases: 'bg-rose-50 text-rose-700', icono: 'lock' },
  };

type Accion = {
  tipo: 'restablecer' | 'cerrar' | 'inactivar' | 'activar';
  usuario: UsuarioRespuesta;
};

const TEXTOS_ACCION: Record<Accion['tipo'], { titulo: string; resumen: string; boton: string }> = {
  restablecer: {
    titulo: 'Restablecer contraseña',
    resumen: 'Se genera una contraseña temporal y se cierran todas sus sesiones abiertas.',
    boton: 'Restablecer',
  },
  cerrar: {
    titulo: 'Cerrar sesiones',
    resumen: 'Todas sus sesiones se cierran de inmediato en todos los dispositivos.',
    boton: 'Cerrar sesiones',
  },
  inactivar: {
    titulo: 'Inactivar usuario',
    resumen:
      'No podrá ingresar y sus sesiones se cierran. Debe quedar al menos un administrador activo.',
    boton: 'Inactivar',
  },
  activar: { titulo: 'Reactivar usuario', resumen: 'Podrá volver a ingresar.', boton: 'Reactivar' },
};

function ModalClaveTemporal({
  clave,
  usuario,
  alCerrar,
}: {
  clave: string;
  usuario: string;
  alCerrar: () => void;
}) {
  const toast = useToast();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Contraseña temporal"
        className="superficie w-full max-w-sm p-5"
      >
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Icono nombre="key" />
          Contraseña temporal de {usuario}
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Entréguela a la persona por un medio seguro. Solo se muestra esta vez y deberá cambiarla
          en su primer ingreso.
        </p>
        <p className="cifra mt-4 select-all rounded-lg bg-slate-50 px-3 py-2 text-center text-lg tracking-wider text-slate-900">
          {clave}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Boton
            variante="secundario"
            icono="content_copy"
            onClick={() =>
              void navigator.clipboard
                ?.writeText(clave)
                .then(() => toast('info', 'Copiada al portapapeles'))
                .catch(() => undefined)
            }
          >
            Copiar
          </Boton>
          <Boton onClick={alCerrar}>Entendido</Boton>
        </div>
      </div>
    </div>
  );
}

export default function Usuarios() {
  const yo = useYo();
  const consultas = useQueryClient();
  const toast = useToast();
  const listado = useListado('todos');
  const [rol, setRol] = useState('');
  const [editando, setEditando] = useState<UsuarioRespuesta | 'nuevo' | null>(null);
  const [form, setForm] = useState<Formulario>(VACIO);
  const [errores, setErrores] = useState<{ campos: ErroresCampo; general: string | null }>({
    campos: {},
    general: null,
  });
  const [accion, setAccion] = useState<Accion | null>(null);
  const [clave, setClave] = useState<{ usuario: string; clave: string } | null>(null);

  const qs = listado.qs({ rol: rol || null });
  const datos = useQuery({
    queryKey: ['usuarios', qs],
    queryFn: () => api.get(`/usuarios${qs}`, { esquema: Paginado(EsquemaUsuario) }),
  });
  const esDueno = form.rol === 'dueno';
  const esPlaya = ROLES_PLAYA.includes(form.rol);
  const vinculos = useQuery({
    queryKey: ['vinculos', form.rol],
    enabled: editando !== null && (esDueno || esPlaya),
    queryFn: async () =>
      esDueno
        ? (
            await api.get('/duenos?estado=activos&tamano=50', { esquema: Paginado(DuenoRespuesta) })
          ).datos.map((d) => ({ id: d.id, nombre: d.nombre_completo, usuario: d.usuario_id }))
        : (
            await api.get(`/empleados?estado=activos&tamano=50&cargo=${form.rol}`, {
              esquema: Paginado(EmpleadoRespuesta),
            })
          ).datos.map((e) => ({ id: e.id, nombre: e.nombre_completo, usuario: e.usuario_id })),
  });
  const invalidar = () => void consultas.invalidateQueries({ queryKey: ['usuarios'] });

  const guardar = useMutation({
    mutationFn: async () => {
      if (editando === 'nuevo') {
        return api.post('/usuarios', cuerpoUsuario(form, true), { esquema: UsuarioCreado });
      }
      const original = cuerpoUsuario(desdeUsuario(editando!), false);
      await api.patch(`/usuarios/${editando!.id}`, cambiados(original, cuerpoUsuario(form, false)));
      return null;
    },
    onSuccess: (creado) => {
      setEditando(null);
      invalidar();
      if (creado) setClave({ usuario: creado.usuario.usuario, clave: creado.contrasena_temporal });
      else toast('exito', 'Cambios guardados');
    },
    onError: (e) => setErrores(erroresDe(e)),
  });

  const ejecutar = useMutation({
    mutationFn: async (a: Accion) => {
      const ruta = `/usuarios/${a.usuario.id}`;
      if (a.tipo === 'restablecer') {
        const r = await api.post(`${ruta}/restablecer-clave`, undefined, {
          esquema: ClaveRestablecida,
        });
        setClave({ usuario: a.usuario.usuario, clave: r.contrasena_temporal });
      } else if (a.tipo === 'cerrar') await api.post(`${ruta}/cerrar-sesiones`);
      else await api.patch(ruta, { activo: a.tipo === 'activar' });
    },
    onSuccess: (_, a) => {
      if (a.tipo !== 'restablecer') toast('exito', 'Listo');
      invalidar();
    },
    onError: (e) => toast('error', e instanceof ErrorApi ? e.message : 'No se pudo completar'),
    onSettled: () => setAccion(null),
  });
  const desbloquear = useMutation({
    mutationFn: (u: UsuarioRespuesta) => api.post(`/usuarios/${u.id}/desbloquear`),
    onSuccess: () => {
      toast('exito', 'Usuario desbloqueado');
      invalidar();
    },
  });

  const abrir = (u: UsuarioRespuesta | 'nuevo') => {
    setForm(u === 'nuevo' ? VACIO : desdeUsuario(u));
    setErrores({ campos: {}, general: null });
    setEditando(u);
  };
  const campo = (clave: keyof Formulario) => ({
    id: `usuario-${clave}`,
    value: form[clave],
    error: errores.campos[clave === 'vinculo' ? (esDueno ? 'dueno_id' : 'empleado_id') : clave],
    onChange: (e: { target: { value: string } }) =>
      setForm({ ...form, [clave]: e.target.value, ...(clave === 'rol' ? { vinculo: '' } : {}) }),
  });

  const columnas: Columna<UsuarioRespuesta>[] = [
    {
      clave: 'usuario',
      titulo: 'Usuario',
      celda: (u) => <span className="cifra">{u.usuario}</span>,
    },
    {
      clave: 'nombre',
      titulo: 'Nombre',
      celda: (u) => <span className="font-medium text-slate-900">{u.nombre_completo}</span>,
    },
    { clave: 'rol', titulo: 'Rol', celda: (u) => NOMBRE_ROL[u.rol] },
    {
      clave: 'vinculo',
      titulo: 'Vínculo',
      celda: (u) =>
        u.vinculo
          ? `${u.vinculo.tipo === 'dueno' ? 'Dueño' : 'Empleado'}: ${u.vinculo.nombre}`
          : '—',
    },
    {
      clave: 'acceso',
      titulo: 'Último acceso',
      celda: (u) =>
        u.ultimo_acceso
          ? `${formatearFecha(u.ultimo_acceso)} ${formatearHora(u.ultimo_acceso)}`
          : 'Nunca',
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (u) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${ESTADO[u.estado].clases}`}
        >
          <Icono nombre={ESTADO[u.estado].icono} className="!text-sm" />
          {ESTADO[u.estado].texto}
          {u.debe_cambiar_clave ? ' · clave temporal' : ''}
        </span>
      ),
    },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      celda: (u) => (
        <div className="flex gap-1">
          <AccionFila icono="edit" etiqueta="Editar" alPulsar={() => abrir(u)} />
          <AccionFila
            icono="key"
            etiqueta="Restablecer contraseña"
            alPulsar={() => setAccion({ tipo: 'restablecer', usuario: u })}
          />
          <AccionFila
            icono="logout"
            etiqueta="Cerrar sesiones"
            alPulsar={() => setAccion({ tipo: 'cerrar', usuario: u })}
          />
          {u.estado === 'bloqueado' ? (
            <AccionFila
              icono="lock_open"
              etiqueta="Desbloquear"
              alPulsar={() => desbloquear.mutate(u)}
            />
          ) : null}
          {u.id !== yo.id ? (
            <AccionFila
              icono={u.activo ? 'person_off' : 'person_check'}
              etiqueta={u.activo ? 'Inactivar' : 'Reactivar'}
              peligro={u.activo}
              alPulsar={() => setAccion({ tipo: u.activo ? 'inactivar' : 'activar', usuario: u })}
            />
          ) : null}
        </div>
      ),
    },
  ];

  const opcionesVinculo = [
    { valor: '', texto: esDueno ? 'Seleccione el dueño…' : 'Sin vínculo' },
    ...(vinculos.data ?? [])
      .filter((v) => !v.usuario || (editando !== 'nuevo' && v.usuario === editando?.id))
      .map((v) => ({ valor: v.id, texto: v.nombre })),
  ];

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Usuarios"
        descripcion="Acceso al sistema por rol; la matriz de permisos es fija por rol"
        acciones={
          <Boton icono="person_add" onClick={() => abrir('nuevo')}>
            Nuevo usuario
          </Boton>
        }
      />
      <FiltrosCatalogo listado={listado} marcador="Usuario o nombre">
        <label className="text-sm">
          <span className="text-slate-600">Rol</span>
          <select
            className="mt-1 block rounded-lg border-slate-200 text-sm"
            value={rol}
            onChange={(e) => {
              setRol(e.target.value);
              listado.setPagina(1);
            }}
          >
            <option value="">Todos</option>
            {ROLES.map((r) => (
              <option key={r.valor} value={r.valor}>
                {r.texto}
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
          claveFila={(u) => u.id}
          total={datos.data?.total ?? 0}
          pagina={listado.pagina}
          tamano={listado.tamano}
          alCambiarPagina={listado.setPagina}
          alCambiarTamano={listado.setTamano}
        />
      )}

      <PanelLateral
        abierto={editando !== null}
        titulo={editando === 'nuevo' ? 'Nuevo usuario' : 'Editar usuario'}
        alCerrar={() => setEditando(null)}
        alGuardar={() => guardar.mutate()}
        guardando={guardar.isPending}
        error={errores.general}
        textoGuardar={editando === 'nuevo' ? 'Crear y generar contraseña' : 'Guardar'}
      >
        <Campo
          etiqueta="Usuario"
          required
          disabled={editando !== 'nuevo'}
          ayuda="Letras, números, punto o guion bajo"
          {...campo('usuario')}
        />
        <Campo etiqueta="Nombre completo" required {...campo('nombre_completo')} />
        <Selector
          etiqueta="Rol"
          opciones={ROLES as { valor: Rol; texto: string }[]}
          ayuda={
            editando !== 'nuevo'
              ? 'Cambiar el rol cierra sus sesiones y queda registrado'
              : undefined
          }
          {...campo('rol')}
        />
        {esDueno || esPlaya ? (
          <Selector
            etiqueta={esDueno ? 'Dueño vinculado' : 'Empleado vinculado'}
            opciones={opcionesVinculo}
            ayuda={
              esDueno
                ? 'Obligatorio: el dueño solo consulta sus motos'
                : 'Empleado con el mismo cargo'
            }
            {...campo('vinculo')}
          />
        ) : null}
        <Campo etiqueta="Correo" type="email" {...campo('email')} />
        <Campo etiqueta="Teléfono" inputMode="numeric" {...campo('telefono')} />
      </PanelLateral>

      <ModalConfirmacion
        abierto={accion !== null}
        titulo={accion ? TEXTOS_ACCION[accion.tipo].titulo : ''}
        resumen={
          accion ? `${accion.usuario.nombre_completo}: ${TEXTOS_ACCION[accion.tipo].resumen}` : ''
        }
        textoConfirmar={accion ? TEXTOS_ACCION[accion.tipo].boton : ''}
        variante={accion?.tipo === 'inactivar' ? 'peligro' : 'primario'}
        cargando={ejecutar.isPending}
        alConfirmar={() => accion && ejecutar.mutate(accion)}
        alCancelar={() => setAccion(null)}
      />
      {clave ? <ModalClaveTemporal {...clave} alCerrar={() => setClave(null)} /> : null}
    </div>
  );
}
