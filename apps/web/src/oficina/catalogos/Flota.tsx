// T077 · O-12 Flota (RF-002, RF-003): KPIs de motos activas, en el agua y en mantenimiento; tabla con
// búsqueda y exportación; alta y edición en panel lateral. El nombre se guarda en forma canónica
// (mayúsculas, espacios simples) y no se repite; una moto en el agua no se inactiva.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  DuenoRespuesta,
  type MotoRespuesta,
  MotoRespuesta as EsquemaMoto,
  nombreCanonico,
  Paginado,
} from '@malibu/contratos';
import { api, ErrorApi } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { Insignia } from '../../comun/componentes/Insignia.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { type Columna, Tabla } from '../../comun/componentes/Tabla.js';
import { TarjetaKpi } from '../../comun/componentes/TarjetaKpi.js';
import { useToast } from '../../comun/componentes/Toast.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { Campo, Selector } from '../comun/Campo.js';
import { AccionFila, Encabezado, EstadoActivo, FiltrosCatalogo } from '../comun/Encabezado.js';
import { cambiados, type ErroresCampo, erroresDe, sinVacios } from '../comun/formularios.js';
import { exportar, useListado } from '../comun/listado.js';
import { PanelLateral } from '../comun/PanelLateral.js';

type Formulario = {
  nombre: string;
  codigo: string;
  dueno_id: string;
  matricula: string;
  marca: string;
  modelo: string;
  anio: string;
  capacidad_tanque_gal: string;
  horometro: string;
  porcentaje_empresa: string;
  notas: string;
};

const VACIO: Formulario = {
  nombre: '',
  codigo: '',
  dueno_id: '',
  matricula: '',
  marca: '',
  modelo: '',
  anio: '',
  capacidad_tanque_gal: '',
  horometro: '',
  porcentaje_empresa: '',
  notas: '',
};

function desdeMoto(m: MotoRespuesta): Formulario {
  return {
    nombre: m.nombre,
    codigo: m.codigo,
    dueno_id: m.dueno_id,
    matricula: m.matricula ?? '',
    marca: m.marca ?? '',
    modelo: m.modelo ?? '',
    anio: m.anio === null ? '' : String(m.anio),
    capacidad_tanque_gal: m.capacidad_tanque_gal,
    horometro: m.horometro,
    porcentaje_empresa: m.porcentaje_empresa ?? '',
    notas: m.notas ?? '',
  };
}

/** Valores para la API: año como número y nombre canónico. */
function paraApi(f: Formulario) {
  const { horometro, ...v } = sinVacios(f);
  return {
    ...v,
    // El horómetro no admite vacío: si no se indica, la base deja 0.
    ...(horometro ? { horometro } : {}),
    nombre: v.nombre === null ? null : nombreCanonico(v.nombre),
    codigo: v.codigo?.toUpperCase() ?? null,
    anio: v.anio === null ? null : Number(v.anio),
  };
}

const ESTADO_JORNADA: Record<string, Parameters<typeof Insignia>[0]['estado']> = {
  disponible: 'disponible',
  en_agua: 'en_agua',
  tanqueando: 'tanqueando',
  mantenimiento: 'mantenimiento',
};

export default function Flota() {
  const { tienePermiso } = useSesion();
  const consultas = useQueryClient();
  const toast = useToast();
  const listado = useListado();
  const [editando, setEditando] = useState<MotoRespuesta | 'nuevo' | null>(null);
  const [form, setForm] = useState<Formulario>(VACIO);
  const [errores, setErrores] = useState<{ campos: ErroresCampo; general: string | null }>({
    campos: {},
    general: null,
  });
  const [inactivar, setInactivar] = useState<MotoRespuesta | null>(null);

  const datos = useQuery({
    queryKey: ['motos', listado.qs()],
    queryFn: () => api.get(`/motos${listado.qs()}`, { esquema: Paginado(EsquemaMoto) }),
  });
  const activas = useQuery({
    queryKey: ['motos', 'kpi'],
    queryFn: () => api.get('/motos?estado=activos&tamano=50', { esquema: Paginado(EsquemaMoto) }),
  });
  const duenos = useQuery({
    queryKey: ['duenos', 'opciones'],
    enabled: editando !== null,
    queryFn: () =>
      api.get('/duenos?estado=activos&tamano=50', { esquema: Paginado(DuenoRespuesta) }),
  });

  const guardar = useMutation({
    mutationFn: async () => {
      if (editando === 'nuevo') return api.post('/motos', paraApi(form));
      return api.patch(
        `/motos/${editando!.id}`,
        cambiados(paraApi(desdeMoto(editando!)), paraApi(form)),
      );
    },
    onSuccess: () => {
      toast('exito', editando === 'nuevo' ? 'Moto registrada' : 'Cambios guardados');
      setEditando(null);
      void consultas.invalidateQueries({ queryKey: ['motos'] });
    },
    onError: (e) => setErrores(erroresDe(e)),
  });

  const confirmarInactivar = useMutation({
    mutationFn: (m: MotoRespuesta) => api.post(`/motos/${m.id}/inactivar`),
    onSuccess: () => {
      toast('exito', 'Moto fuera de la operación');
      void consultas.invalidateQueries({ queryKey: ['motos'] });
    },
    onError: (e) => toast('error', e instanceof ErrorApi ? e.message : 'No se pudo inactivar'),
    onSettled: () => setInactivar(null),
  });

  const abrir = (m: MotoRespuesta | 'nuevo') => {
    setForm(m === 'nuevo' ? VACIO : desdeMoto(m));
    setErrores({ campos: {}, general: null });
    setEditando(m);
  };
  const campo = (clave: keyof Formulario) => ({
    id: `moto-${clave}`,
    value: form[clave],
    error: errores.campos[clave],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [clave]: e.target.value }),
  });

  const flota = activas.data?.datos ?? [];
  const contar = (estado: string) => flota.filter((m) => m.estado_jornada === estado).length;

  const columnas: Columna<MotoRespuesta>[] = [
    { clave: 'codigo', titulo: 'Código', celda: (m) => <span className="cifra">{m.codigo}</span> },
    {
      clave: 'nombre',
      titulo: 'Nombre',
      celda: (m) => <span className="font-medium text-slate-900">{m.nombre}</span>,
    },
    { clave: 'dueno', titulo: 'Dueño', celda: (m) => m.dueno },
    { clave: 'matricula', titulo: 'Matrícula', celda: (m) => m.matricula ?? '—' },
    {
      clave: 'tanque',
      titulo: 'Tanque (gal)',
      numerica: true,
      celda: (m) => m.capacidad_tanque_gal,
    },
    { clave: 'horometro', titulo: 'Horómetro', numerica: true, celda: (m) => m.horometro },
    {
      clave: 'porcentaje',
      titulo: '% empresa propio',
      numerica: true,
      celda: (m) => (m.porcentaje_empresa === null ? 'Global' : `${m.porcentaje_empresa} %`),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (m) =>
        m.activo && m.estado_jornada && ESTADO_JORNADA[m.estado_jornada] ? (
          <Insignia estado={ESTADO_JORNADA[m.estado_jornada]!} />
        ) : (
          <EstadoActivo activo={m.activo} />
        ),
    },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      celda: (m) =>
        tienePermiso('M03', 'A') ? (
          <div className="flex gap-1">
            <AccionFila icono="edit" etiqueta="Editar" alPulsar={() => abrir(m)} />
            {m.activo ? (
              <AccionFila
                icono="block"
                etiqueta="Sacar de la operación"
                peligro
                alPulsar={() => setInactivar(m)}
              />
            ) : null}
          </div>
        ) : null,
    },
  ];

  const opcionesDueno = [
    { valor: '', texto: 'Seleccione…' },
    ...(duenos.data?.datos ?? []).map((d) => ({ valor: d.id, texto: d.nombre_completo })),
  ];

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Flota"
        descripcion="Catálogo único de motos y sus dueños"
        acciones={
          <>
            {tienePermiso('M03', 'E') ? (
              <Boton
                variante="secundario"
                icono="download"
                onClick={() =>
                  void exportar('/motos', listado.filtros).catch(() =>
                    toast('error', 'No se pudo exportar'),
                  )
                }
              >
                Exportar
              </Boton>
            ) : null}
            {tienePermiso('M03', 'C') ? (
              <Boton icono="add" onClick={() => abrir('nuevo')}>
                Nueva moto
              </Boton>
            ) : null}
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <TarjetaKpi rotulo="Motos activas" valor={String(flota.length)} icono="directions_boat" />
        <TarjetaKpi
          rotulo="En el agua"
          valor={String(contar('en_agua'))}
          icono="sailing"
          tono="exito"
        />
        <TarjetaKpi
          rotulo="En mantenimiento"
          valor={String(contar('mantenimiento'))}
          icono="build"
          tono="alerta"
        />
      </div>
      <FiltrosCatalogo listado={listado} marcador="Nombre, código, matrícula o dueño" />
      {datos.isPending ? (
        <EsqueletoFilas />
      ) : (
        <Tabla
          columnas={columnas}
          filas={datos.data?.datos ?? []}
          claveFila={(m) => m.id}
          total={datos.data?.total ?? 0}
          pagina={listado.pagina}
          tamano={listado.tamano}
          alCambiarPagina={listado.setPagina}
          alCambiarTamano={listado.setTamano}
          vacio="No hay motos con estos filtros"
        />
      )}

      <PanelLateral
        abierto={editando !== null}
        titulo={editando === 'nuevo' ? 'Nueva moto' : 'Editar moto'}
        alCerrar={() => setEditando(null)}
        alGuardar={() => guardar.mutate()}
        guardando={guardar.isPending}
        error={errores.general}
      >
        <Campo
          etiqueta="Nombre"
          required
          ayuda={
            form.nombre ? `Se guarda como «${nombreCanonico(form.nombre)}»` : 'Ej.: MISS NATALY II'
          }
          {...campo('nombre')}
        />
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Código" required maxLength={10} {...campo('codigo')} />
          <Campo etiqueta="Matrícula" {...campo('matricula')} />
        </div>
        <Selector etiqueta="Dueño" required opciones={opcionesDueno} {...campo('dueno_id')} />
        <div className="grid grid-cols-3 gap-3">
          <Campo etiqueta="Marca" {...campo('marca')} />
          <Campo etiqueta="Modelo" {...campo('modelo')} />
          <Campo etiqueta="Año" inputMode="numeric" {...campo('anio')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Campo
            etiqueta="Tanque (galones)"
            required
            inputMode="decimal"
            {...campo('capacidad_tanque_gal')}
          />
          <Campo etiqueta="Horómetro" inputMode="decimal" {...campo('horometro')} />
        </div>
        <Campo
          etiqueta="% empresa propio"
          inputMode="decimal"
          ayuda="Vacío: usa el porcentaje global vigente"
          {...campo('porcentaje_empresa')}
        />
        <Campo etiqueta="Notas" {...campo('notas')} />
      </PanelLateral>

      <ModalConfirmacion
        abierto={inactivar !== null}
        titulo="Sacar de la operación"
        resumen={`${inactivar?.nombre ?? ''} dejará de ofrecerse en la playa. Si está en el agua, registre antes la llegada.`}
        textoConfirmar="Sacar de la operación"
        variante="peligro"
        cargando={confirmarInactivar.isPending}
        alConfirmar={() => inactivar && confirmarInactivar.mutate(inactivar)}
        alCancelar={() => setInactivar(null)}
      />
    </div>
  );
}
