// Contrato en la venta (M-04): los datos del cliente y de quienes usan la moto (con un
// menor de edad, el motorista que lo acompaña), el dron, el texto para leerlo y
// las firmas. Reemplaza el talonario de papel; el tiempo total lo pone el sistema al registrar la llegada.
import { type ReactNode, useState } from 'react';
import type { PlantillaContrato, TipoDocumentoContrato } from '@malibu/contratos';
import { Boton } from '../../comun/componentes/Boton.js';
import { Icono } from '../../comun/componentes/Icono.js';
import { RecuadroFirma } from '../../comun/contrato/RecuadroFirma.js';
import { nuevoId } from '../../offline/cola.js';
import {
  acompananteNuevo,
  type AcompananteForm,
  type ContratoForm,
  esMenor,
  type PersonaForm,
  sinFirmas,
} from '../contrato.js';

const DOCUMENTOS: Record<TipoDocumentoContrato, string> = {
  CC: 'Cédula (C.C.)',
  TI: 'Tarjeta de identidad (T.I.)',
  CE: 'Cédula de extranjería',
  PP: 'Pasaporte',
};

function Entrada({
  etiqueta,
  ...resto
}: { etiqueta: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm text-slate-700">
      {etiqueta}
      <input
        autoComplete="off"
        className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
        {...resto}
      />
    </label>
  );
}

function SiNo({
  pregunta,
  valor,
  alCambiar,
}: {
  pregunta: string;
  valor: boolean | null;
  alCambiar: (v: boolean) => void;
}) {
  return (
    <div role="group" aria-label={pregunta} className="grid grid-cols-2 gap-2">
      {([true, false] as const).map((v) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={valor === v}
          onClick={() => alCambiar(v)}
          className={`flex min-h-tactil items-center justify-center gap-2 rounded-lg border text-sm ${valor === v ? 'border-primario bg-sky-50 font-semibold text-primario' : 'border-slate-200 bg-white'}`}
        >
          <Icono nombre={valor === v ? 'check_box' : 'check_box_outline_blank'} />
          {v ? 'Sí' : 'No'}
        </button>
      ))}
    </div>
  );
}

function Identidad({
  p,
  menores,
  enfocar,
  alCambiar,
  children,
}: {
  p: PersonaForm;
  menores: boolean;
  /** Pone el cursor en el nombre al aparecer, para escribir de una vez. */
  enfocar: boolean;
  alCambiar: (c: Partial<PersonaForm>) => void;
  children?: ReactNode;
}) {
  return (
    <>
      <Entrada
        etiqueta="Nombre completo"
        autoFocus={enfocar}
        maxLength={120}
        value={p.nombre}
        onChange={(e) => alCambiar({ nombre: e.target.value })}
      />
      {children}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm text-slate-700">
          Documento
          <select
            className="mt-1 block min-h-tactil w-full rounded-lg border-campo"
            value={p.tipo_documento}
            onChange={(e) => alCambiar({ tipo_documento: e.target.value as TipoDocumentoContrato })}
          >
            {(Object.keys(DOCUMENTOS) as TipoDocumentoContrato[])
              .filter((t) => menores || t !== 'TI')
              .map((t) => (
                <option key={t} value={t}>
                  {DOCUMENTOS[t]}
                </option>
              ))}
          </select>
        </label>
        <Entrada
          etiqueta="Número"
          maxLength={20}
          value={p.numero_documento}
          onChange={(e) =>
            alCambiar({ numero_documento: e.target.value.replace(/[^0-9A-Za-z-]/g, '') })
          }
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Entrada
          etiqueta="Expedido en (opcional)"
          maxLength={80}
          value={p.expedido_en}
          onChange={(e) => alCambiar({ expedido_en: e.target.value })}
        />
        <Entrada
          etiqueta={menores ? 'Celular (opcional)' : 'Celular'}
          inputMode="tel"
          maxLength={20}
          value={p.celular}
          onChange={(e) => alCambiar({ celular: e.target.value.replace(/[^\d+ ]/g, '') })}
        />
      </div>
    </>
  );
}

/** Datos de los acompañantes, sin las firmas: en la venta y al corregirlos después. */
export function CamposAcompanantes({
  valor: lista,
  alCambiar,
}: {
  valor: AcompananteForm[];
  alCambiar: (lista: AcompananteForm[]) => void;
}) {
  const [agregado, setAgregado] = useState<string | null>(null);
  const cambiar = (clave: string, c: Partial<AcompananteForm>) =>
    alCambiar(lista.map((a) => (a.clave === clave ? { ...a, ...c } : a)));
  return (
    <>
      {lista.map((a, i) => (
        <section
          key={a.clave}
          className="superficie space-y-3 p-4"
          aria-label={`Acompañante ${i + 1}`}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Acompañante {i + 1}</h2>
            <button
              type="button"
              aria-label={`Quitar acompañante ${i + 1}`}
              className="flex min-h-tactil min-w-12 items-center justify-center text-slate-500"
              onClick={() => alCambiar(lista.filter((x) => x.clave !== a.clave))}
            >
              <Icono nombre="close" />
            </button>
          </div>
          <Identidad
            p={a}
            menores
            enfocar={a.clave === agregado}
            alCambiar={(c) => cambiar(a.clave, c)}
          >
            <Entrada
              etiqueta="Edad"
              inputMode="numeric"
              maxLength={3}
              value={a.edad}
              onChange={(e) => {
                const edad = e.target.value.replace(/\D/g, '');
                const menor = edad.trim() !== '' && Number(edad) < 18;
                cambiar(a.clave, {
                  edad,
                  ...(menor && a.tipo_documento === 'CC' ? { tipo_documento: 'TI' } : {}),
                  ...(!menor && a.tipo_documento === 'TI' ? { tipo_documento: 'CC' } : {}),
                });
              }}
            />
          </Identidad>
        </section>
      ))}
      {lista.length < 2 ? (
        <Boton
          tactil
          type="button"
          variante="secundario"
          icono="person_add"
          className="w-full"
          onClick={() => {
            const clave = nuevoId();
            setAgregado(clave);
            alCambiar([...lista, acompananteNuevo(clave)]);
          }}
        >
          Agregar acompañante
        </Boton>
      ) : null}
    </>
  );
}

/** Con un menor de edad a bordo se registra qué motorista lo acompaña. */
export function MotoristaDelMenor({
  motoristas,
  valor,
  alCambiar,
}: {
  motoristas: readonly { id: string; nombre: string }[];
  valor: string;
  alCambiar: (id: string) => void;
}) {
  return (
    <section className="superficie space-y-2 p-4" aria-label="Menor de edad">
      <label className="block text-sm font-semibold">
        Motorista que acompaña al menor
        <select
          className="mt-1 block min-h-tactil w-full rounded-lg border-campo font-normal"
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
        >
          <option value="">Se elige al marcar la salida</option>
          {motoristas.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nombre}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-slate-500">Un menor de edad no va solo: lo lleva un motorista.</p>
    </section>
  );
}

const Parrafos = ({ texto }: { texto: string }) => (
  <>
    {texto
      .split(/\n+/)
      .filter((p) => p.trim())
      .map((p, i) => (
        <p key={i}>{p}</p>
      ))}
  </>
);

export function FormularioContrato({
  valor: f,
  plantilla,
  resumen,
  aviso,
  motoristas,
  alCambiar,
}: {
  valor: ContratoForm;
  plantilla: PlantillaContrato;
  /** Tiempo y valor de la venta. */
  resumen: ReactNode;
  aviso: ReactNode;
  /** Los del día: uno acompaña al menor de edad. */
  motoristas: readonly { id: string; nombre: string }[];
  alCambiar: (f: ContratoForm) => void;
}) {
  const cambiarAcompanante = (clave: string, c: Partial<AcompananteForm>) =>
    alCambiar({
      ...f,
      acompanantes: f.acompanantes.map((a) => (a.clave === clave ? { ...a, ...c } : a)),
    });
  const titular = (c: Partial<ContratoForm['titular']>) =>
    alCambiar({ ...f, titular: { ...f.titular, ...c } });

  return (
    <div className="space-y-5">
      {resumen}
      {aviso}

      <section className="superficie space-y-3 p-4" aria-label="Datos del cliente">
        <h2 className="text-sm font-semibold">Cliente que contrata</h2>
        <Identidad
          p={f.titular}
          menores={false}
          enfocar={f.titular.nombre === ''}
          alCambiar={titular}
        />
        <Entrada
          etiqueta="Dirección (opcional)"
          maxLength={160}
          value={f.titular.direccion}
          onChange={(e) => titular({ direccion: e.target.value })}
        />
        <div className="grid grid-cols-2 gap-2">
          <Entrada
            etiqueta="Ciudad (opcional)"
            maxLength={80}
            value={f.titular.ciudad}
            onChange={(e) => titular({ ciudad: e.target.value })}
          />
          <Entrada
            etiqueta="Hospedaje (opcional)"
            maxLength={120}
            value={f.titular.hospedaje}
            onChange={(e) => titular({ hospedaje: e.target.value })}
          />
        </div>
      </section>

      <CamposAcompanantes
        valor={f.acompanantes}
        alCambiar={(acompanantes) => alCambiar({ ...f, acompanantes })}
      />
      {f.acompanantes.some(esMenor) ? (
        <MotoristaDelMenor
          motoristas={motoristas}
          valor={f.motoristaMenorId}
          alCambiar={(motoristaMenorId) => alCambiar({ ...f, motoristaMenorId })}
        />
      ) : null}

      <section className="superficie space-y-3 p-4" aria-label="Dron">
        <h2 className="text-sm font-semibold">¿Se usará el dron?</h2>
        <SiNo
          pregunta="¿Se usará el dron?"
          valor={f.usaDron}
          alCambiar={(usaDron) => alCambiar({ ...sinFirmas(f), usaDron })}
        />
        {f.usaDron ? (
          <>
            <Entrada
              etiqueta="Valor del dron"
              inputMode="numeric"
              value={f.valorDron}
              onChange={(e) =>
                alCambiar({ ...sinFirmas(f), valorDron: e.target.value.replace(/[^\d]/g, '') })
              }
            />
            <p className="text-xs text-slate-500">Se cobra junto con el alquiler.</p>
          </>
        ) : null}
      </section>

      <section className="superficie space-y-3 p-4" aria-label="Texto del contrato">
        <h2 className="text-sm font-semibold">{plantilla.titulo}</h2>
        <div className="space-y-3 text-sm leading-relaxed text-slate-700">
          <Parrafos texto={plantilla.clausulas} />
          <Parrafos texto={plantilla.declaracion} />
        </div>
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <p className="text-sm text-slate-700">{plantilla.instrucciones}</p>
          <SiNo
            pregunta="Instrucciones recibidas"
            valor={f.instrucciones}
            alCambiar={(instrucciones) => alCambiar({ ...f, instrucciones })}
          />
          {f.instrucciones === false ? (
            <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
              El cliente dice que no recibió las instrucciones: explíqueselas antes de la salida.
            </p>
          ) : null}
        </div>
      </section>

      <section className="superficie space-y-4 p-4" aria-label="Firmas">
        <h2 className="text-sm font-semibold">Firmas</h2>
        <RecuadroFirma
          etiqueta="Firma del cliente"
          valor={f.titular.firma}
          alCambiar={(firma) => titular({ firma })}
        />
        {f.acompanantes.map((a, i) => (
          <RecuadroFirma
            key={a.clave}
            etiqueta={`Firma del acompañante ${i + 1}${esMenor(a) ? ' (opcional)' : ''}`}
            valor={a.firma}
            alCambiar={(firma) => cambiarAcompanante(a.clave, { firma })}
          />
        ))}
      </section>
    </div>
  );
}
