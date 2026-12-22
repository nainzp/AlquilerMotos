// @vitest-environment happy-dom
// Ola 4 (INFRA-05) · Pruebas de componentes críticos de React: ModalConfirmacion y ErrorBoundary.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../src/comun/componentes/ErrorBoundary.js';
import { ModalConfirmacion } from '../src/comun/componentes/ModalConfirmacion.js';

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
