// O-20 · Empresa y marca (personalización): nombre comercial, eslogan y logo que muestran la pantalla de
// ingreso, los encabezados y los PDF, y los datos legales y de contacto del aviso de privacidad (Ley 1581).
// Edita el administrador (M01 A); la secretaria y el jefe de playa (M01 L) solo los consultan.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  type DatosEmpresa,
  EmpresaRespuesta,
  LADO_MAXIMO_LOGO,
  TIPOS_LOGO,
} from '@malibu/contratos';
import { api, ErrorApi } from '../../comun/api/cliente.js';
import { Boton } from '../../comun/componentes/Boton.js';
import { EsqueletoFilas } from '../../comun/componentes/Esqueleto.js';
import { ModalConfirmacion } from '../../comun/componentes/ModalConfirmacion.js';
import { useToast } from '../../comun/componentes/Toast.js';
import {
  CLAVE_EMPRESA,
  guardarEmpresa,
  LogoEmpresa,
  nombreEmpresa,
  urlLogo,
  useEmpresa,
} from '../../comun/empresa.js';
import { useSesion } from '../../comun/sesion/ContextoSesion.js';
import { Campo } from '../comun/Campo.js';
import { Encabezado } from '../comun/Encabezado.js';
import { type ErroresCampo, erroresDe } from '../comun/formularios.js';
import { prepararLogo } from './logo.js';

const VACIO: DatosEmpresa = {
  nombre_comercial: '',
  eslogan: '',
  razon_social: '',
  nit: '',
  direccion: '',
  telefono: '',
  correo: '',
  contacto_datos: '',
};

const datosDe = (e: EmpresaRespuesta): DatosEmpresa => ({
  nombre_comercial: e.nombre_comercial,
  eslogan: e.eslogan,
  razon_social: e.razon_social,
  nit: e.nit,
  direccion: e.direccion,
  telefono: e.telefono,
  correo: e.correo,
  contacto_datos: e.contacto_datos,
});

/** Cómo se verá el encabezado con lo que se está escribiendo. */
function VistaPrevia({ empresa, datos }: { empresa: EmpresaRespuesta; datos: DatosEmpresa }) {
  return (
    <div className="superficie p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Vista previa</p>
      <div className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
        <LogoEmpresa empresa={empresa} tamano="lg" />
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">
            {datos.nombre_comercial.trim() || nombreEmpresa(undefined)}
          </p>
          <p className="truncate text-sm text-slate-500">
            {datos.eslogan.trim() || 'Gestión de alquileres'}
          </p>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Así aparece en la pantalla de ingreso, en el menú y en el encabezado de los PDF nuevos. Los
        PDF de cierres ya aprobados no cambian.
      </p>
    </div>
  );
}

function SeccionLogo({ empresa, edita }: { empresa: EmpresaRespuesta; edita: boolean }) {
  const consultas = useQueryClient();
  const toast = useToast();
  const entrada = useRef<HTMLInputElement>(null);
  const [quitando, setQuitando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aplicar = (r: EmpresaRespuesta) => {
    consultas.setQueryData(CLAVE_EMPRESA, r);
    guardarEmpresa(r);
  };
  const alFallar = (e: unknown) => {
    setError(e instanceof Error ? e.message : 'No se pudo cambiar el logo');
    if (e instanceof ErrorApi && e.codigo === 'VERSION_DESACTUALIZADA') {
      void consultas.invalidateQueries({ queryKey: CLAVE_EMPRESA });
    }
  };

  const subir = useMutation({
    mutationFn: async (archivo: File) => {
      const logo = await prepararLogo(archivo);
      return api.put(
        '/empresa/logo',
        { mime: logo.mime, datos: logo.datos, version: empresa.version },
        { esquema: EmpresaRespuesta },
      );
    },
    onSuccess: (r) => {
      aplicar(r);
      setError(null);
      toast('exito', 'Logo actualizado');
    },
    onError: alFallar,
  });

  const quitar = useMutation({
    mutationFn: () =>
      api.eliminar(`/empresa/logo?version=${empresa.version}`, { esquema: EmpresaRespuesta }),
    onSuccess: (r) => {
      aplicar(r);
      setQuitando(false);
      setError(null);
      toast('exito', 'Logo quitado');
    },
    onError: (e) => {
      setQuitando(false);
      alFallar(e);
    },
  });

  const url = urlLogo(empresa);
  return (
    <section className="superficie p-4" aria-labelledby="titulo-logo">
      <h2 id="titulo-logo" className="font-semibold text-slate-900">
        Logo
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50">
          {url ? (
            <img src={url} alt="Logo actual" className="max-h-20 max-w-20 object-contain" />
          ) : (
            <span className="px-2 text-center text-xs text-slate-500">Sin logo</span>
          )}
        </div>
        <div className="space-y-2 text-sm text-slate-600">
          <p>
            PNG, JPEG o WebP, preferiblemente cuadrado y con fondo transparente. Se reduce a{' '}
            {LADO_MAXIMO_LOGO} px y máximo 512 KB. SVG no se acepta.
          </p>
          {edita ? (
            <div className="flex flex-wrap gap-2">
              <input
                ref={entrada}
                type="file"
                accept={TIPOS_LOGO.join(',')}
                className="sr-only"
                aria-label="Elegir imagen del logo"
                onChange={(e) => {
                  const archivo = e.target.files?.[0];
                  e.target.value = '';
                  if (archivo) subir.mutate(archivo);
                }}
              />
              <Boton
                type="button"
                variante="secundario"
                icono="upload_file"
                cargando={subir.isPending}
                onClick={() => entrada.current?.click()}
              >
                {url ? 'Cambiar logo' : 'Subir logo'}
              </Boton>
              {url ? (
                <Boton
                  type="button"
                  variante="secundario"
                  icono="delete"
                  onClick={() => setQuitando(true)}
                >
                  Quitar logo
                </Boton>
              ) : null}
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-rose-700">
              {error}
            </p>
          ) : null}
        </div>
      </div>
      <ModalConfirmacion
        abierto={quitando}
        titulo="Quitar el logo"
        resumen="La aplicación y los PDF nuevos mostrarán solo el nombre de la empresa. Puede subir otro logo cuando quiera."
        textoConfirmar="Quitar logo"
        variante="peligro"
        cargando={quitar.isPending}
        alConfirmar={() => quitar.mutate()}
        alCancelar={() => setQuitando(false)}
      />
    </section>
  );
}

export default function Empresa() {
  const { tienePermiso } = useSesion();
  const edita = tienePermiso('M01', 'A');
  const empresa = useEmpresa();
  const consultas = useQueryClient();
  const toast = useToast();
  const [datos, setDatos] = useState<DatosEmpresa>(VACIO);
  const [errores, setErrores] = useState<{ campos: ErroresCampo; general: string | null }>({
    campos: {},
    general: null,
  });

  // Carga el formulario con lo guardado (y otra vez si otro usuario lo cambió y se recargó).
  const version = empresa?.version;
  useEffect(() => {
    if (empresa) setDatos(datosDe(empresa));
    // Solo al cambiar de versión: no pisar lo que se está escribiendo con la misma versión.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const guardar = useMutation({
    mutationFn: () =>
      api.put('/empresa', { ...datos, version: empresa!.version }, { esquema: EmpresaRespuesta }),
    onSuccess: (r) => {
      consultas.setQueryData(CLAVE_EMPRESA, r);
      guardarEmpresa(r);
      setErrores({ campos: {}, general: null });
      toast('exito', 'Datos de la empresa guardados');
    },
    onError: (e) => {
      setErrores(erroresDe(e));
      if (e instanceof ErrorApi && e.codigo === 'VERSION_DESACTUALIZADA') {
        void consultas.invalidateQueries({ queryKey: CLAVE_EMPRESA });
      }
    },
  });

  if (!empresa) {
    return (
      <div className="space-y-4">
        <Encabezado titulo="Empresa y marca" />
        <EsqueletoFilas />
      </div>
    );
  }

  const cambiar = (campo: keyof DatosEmpresa) => (e: { target: { value: string } }) =>
    setDatos((d) => ({ ...d, [campo]: e.target.value }));
  const sinCambios = (Object.keys(VACIO) as (keyof DatosEmpresa)[]).every(
    (k) => datos[k] === empresa[k],
  );
  const campo = (
    id: keyof DatosEmpresa,
    etiqueta: string,
    extra: Partial<Parameters<typeof Campo>[0]> = {},
  ) => (
    <Campo
      id={`empresa-${id}`}
      etiqueta={etiqueta}
      value={datos[id]}
      onChange={cambiar(id)}
      error={errores.campos[id]}
      readOnly={!edita}
      {...extra}
    />
  );
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    guardar.mutate();
  };

  return (
    <div className="space-y-4">
      <Encabezado
        titulo="Empresa y marca"
        descripcion={
          edita
            ? 'Nombre, logo y datos de contacto que ven el equipo, los dueños y los clientes.'
            : 'Solo el administrador puede cambiar estos datos.'
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <form onSubmit={enviar} className="space-y-4" noValidate>
          <section className="superficie space-y-4 p-4" aria-labelledby="titulo-identidad">
            <h2 id="titulo-identidad" className="font-semibold text-slate-900">
              Identidad
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {campo('nombre_comercial', 'Nombre comercial', { maxLength: 60, required: true })}
              {campo('eslogan', 'Eslogan o descripción', {
                maxLength: 80,
                ayuda: 'Opcional. Va debajo del nombre en los PDF.',
              })}
            </div>
          </section>
          <section className="superficie space-y-4 p-4" aria-labelledby="titulo-legal">
            <h2 id="titulo-legal" className="font-semibold text-slate-900">
              Datos legales y de contacto
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {campo('razon_social', 'Razón social', {
                maxLength: 120,
                ayuda: 'Responsable del tratamiento de datos en el aviso de privacidad.',
              })}
              {campo('nit', 'NIT', { maxLength: 40, inputMode: 'text' })}
              {campo('direccion', 'Dirección', { maxLength: 160 })}
              {campo('telefono', 'Teléfono', { maxLength: 40, inputMode: 'tel' })}
              {campo('correo', 'Correo', { maxLength: 120, type: 'email', inputMode: 'email' })}
              {campo('contacto_datos', 'Contacto para datos personales', {
                maxLength: 120,
                ayuda: 'Correo o canal donde el cliente pide conocer o borrar sus datos.',
              })}
            </div>
          </section>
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
                  setDatos(datosDe(empresa));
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
        <div className="space-y-4">
          <SeccionLogo empresa={empresa} edita={edita} />
          <VistaPrevia empresa={empresa} datos={datos} />
        </div>
      </div>
    </div>
  );
}
