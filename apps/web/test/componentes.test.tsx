// @vitest-environment happy-dom
// Ola 4 (INFRA-05) · Pruebas de componentes críticos de React: ModalConfirmacion y ErrorBoundary.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../src/comun/componentes/ErrorBoundary.js';
import { HojaInferior } from '../src/comun/componentes/HojaInferior.js';
import { ModalConfirmacion } from '../src/comun/componentes/ModalConfirmacion.js';
import { PanelLateral } from '../src/oficina/comun/PanelLateral.js';
import { CamposCobro } from '../src/playa/componentes/CamposCobro.js';
import { CamposAcompanantes } from '../src/playa/componentes/FormularioContrato.js';
import type { AcompananteForm } from '../src/playa/contrato.js';
import { cuadrar, type LineaCobro, lineaCobro } from '../src/playa/logica.js';

afterEach(() => {
  cleanup();
});

describe('ModalConfirmacion', () => {
  it('conserva el motivo digitado aunque el padre vuelva a renderizar con otra referencia de alCancelar', () => {
    const alConfirmar = vi.fn();
    const { rerender } = render(
      <ModalConfirmacion
        abierto
        titulo="Anular servicio"
        resumen="Esta acción no se puede deshacer."
        pedirMotivo
        motivoMinimo={10}
        alConfirmar={alConfirmar}
        alCancelar={() => undefined}
      />,
    );
    const caja = screen.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.change(caja, { target: { value: 'Cliente desistió antes de salir' } });
    expect(caja.value).toBe('Cliente desistió antes de salir');

    // Simula un re-render del padre con un nuevo callback en línea.
    rerender(
      <ModalConfirmacion
        abierto
        titulo="Anular servicio"
        resumen="Esta acción no se puede deshacer."
        pedirMotivo
        motivoMinimo={10}
        alConfirmar={alConfirmar}
        alCancelar={() => undefined}
      />,
    );
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Cliente desistió antes de salir',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(alConfirmar).toHaveBeenCalledWith('Cliente desistió antes de salir');
  });
});

const escape = () => fireEvent.keyDown(window, { key: 'Escape' });
const boton = (name: string) => screen.getByRole('button', { name });

describe('formularios que no se cierran solos', () => {
  const panel = (alCerrar: () => void, guardando = false) => (
    <PanelLateral
      abierto
      titulo="Editar moto"
      alCerrar={alCerrar}
      alGuardar={() => undefined}
      guardando={guardando}
    >
      <input aria-label="Nombre" />
    </PanelLateral>
  );

  it('el clic en el fondo y soltar un arrastre afuera no cierran el panel', () => {
    const alCerrar = vi.fn();
    render(panel(alCerrar));
    const fondo = screen.getByRole('dialog').parentElement!;
    fireEvent.mouseDown(screen.getByLabelText('Nombre'));
    fireEvent.mouseUp(fondo);
    fireEvent.click(fondo);
    fireEvent.mouseDown(fondo);
    fireEvent.click(fondo);
    expect(alCerrar).not.toHaveBeenCalled();
    escape();
    expect(alCerrar).toHaveBeenCalledOnce();
  });

  it('con algo escrito, Escape, la X y «Cancelar» preguntan; se puede seguir editando', () => {
    const alCerrar = vi.fn();
    render(panel(alCerrar));
    const campo = screen.getByLabelText<HTMLInputElement>('Nombre');
    fireEvent.change(campo, { target: { value: 'DEREK' } });
    escape();
    expect(screen.getByRole('dialog', { name: '¿Descartar los cambios?' })).toBeTruthy();
    // Escape cierra solo la pregunta, que está encima.
    escape();
    expect(screen.queryByRole('dialog', { name: '¿Descartar los cambios?' })).toBeNull();
    fireEvent.click(boton('Cerrar'));
    fireEvent.click(boton('Seguir editando'));
    expect(alCerrar).not.toHaveBeenCalled();
    expect(campo.value).toBe('DEREK');
    fireEvent.click(boton('Cancelar'));
    fireEvent.click(boton('Descartar cambios'));
    expect(alCerrar).toHaveBeenCalledOnce();
  });

  it('no se cierra mientras guarda', () => {
    const alCerrar = vi.fn();
    render(panel(alCerrar, true));
    escape();
    fireEvent.click(boton('Cerrar'));
    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('la hoja de la playa pregunta también por cambios sin campo, como una firma', () => {
    const alCerrar = vi.fn();
    const hoja = (conCambios: boolean) => (
      <HojaInferior abierta titulo="Acompañantes" alCerrar={alCerrar} conCambios={conCambios}>
        <p>Contenido</p>
      </HojaInferior>
    );
    const { rerender } = render(hoja(true));
    fireEvent.click(boton('Cerrar'));
    expect(alCerrar).not.toHaveBeenCalled();
    fireEvent.click(boton('Seguir editando'));
    rerender(hoja(false));
    fireEvent.click(boton('Cerrar'));
    expect(alCerrar).toHaveBeenCalledOnce();
  });
});

describe('formas de pago combinadas', () => {
  const medios = [
    {
      id: 1,
      nombre: 'Efectivo',
      es_efectivo: true,
      requiere_referencia: false,
      recargo_pct: '0.00',
    },
    { id: 2, nombre: 'Nequi', es_efectivo: false, requiere_referencia: true, recargo_pct: '0.00' },
  ];
  let actuales: LineaCobro[] = [];
  function Cobro({ saldo = '120000.00' }: { saldo?: string }) {
    const [lineas, setLineas] = useState(() => cuadrar(saldo, [lineaCobro(1)]));
    actuales = lineas;
    return (
      <CamposCobro
        saldo={saldo}
        lineas={lineas}
        medios={medios}
        ocupado={false}
        alCambiar={setLineas}
      />
    );
  }

  it('60 en efectivo y 60 por Nequi suman el saldo', () => {
    const { rerender } = render(<Cobro />);
    // Con una sola forma de pago, tocar otra la cambia y sigue cubriendo todo.
    fireEvent.click(boton('Nequi'));
    expect(actuales.map((l) => [l.medioId, l.valor])).toEqual([[2, '120000']]);
    fireEvent.click(boton('Efectivo'));
    fireEvent.click(screen.getByRole('checkbox', { name: /Combinar formas de pago/ }));
    fireEvent.click(screen.getByRole('button', { name: /Nequi/ }));
    fireEvent.change(screen.getByLabelText('Valor en Efectivo'), { target: { value: '60000' } });
    expect(screen.getByLabelText<HTMLInputElement>('Valor en Nequi').value).toBe('60000');
    expect(screen.getByText('Completo')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Valor en Nequi'), { target: { value: '50000' } });
    expect(screen.getByText('Faltan')).toBeTruthy();
    // Al dejar de combinar vuelve a ser una sola, por todo el saldo vigente.
    fireEvent.click(screen.getByRole('checkbox', { name: /Combinar formas de pago/ }));
    expect(actuales.map((l) => [l.medioId, l.valor])).toEqual([[1, '120000']]);
    rerender(<Cobro saldo="80000.00" />);
    expect(actuales[0]!.valor).toBe('80000');
  });
});

describe('cursor en el nombre', () => {
  it('al agregar un acompañante el cursor queda en su nombre', () => {
    function Lista() {
      const [lista, setLista] = useState<AcompananteForm[]>([]);
      return <CamposAcompanantes valor={lista} alCambiar={setLista} />;
    }
    render(<Lista />);
    fireEvent.click(boton('Agregar acompañante'));
    expect(document.activeElement).toBe(screen.getAllByLabelText('Nombre completo')[0]);
    fireEvent.click(boton('Agregar acompañante'));
    expect(document.activeElement).toBe(screen.getAllByLabelText('Nombre completo')[1]);
  });
});

describe('ErrorBoundary', () => {
  it('atrapa un fallo de renderizado y muestra la pantalla de recuperación', () => {
    const silenciar = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Bomba(): never {
      throw new Error('fallo simulado');
    }
    try {
      render(
        <ErrorBoundary>
          <Bomba />
        </ErrorBoundary>,
      );
      expect(screen.getByText('Algo salió mal en esta pantalla')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Recargar aplicación' })).toBeTruthy();
    } finally {
      silenciar.mockRestore();
    }
  });
});
