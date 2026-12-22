// Ola 3 (NEG-05) · Límite de error global: evita pantalla en blanco ante un fallo inesperado de UI y
// permite recargar sin perder la cola offline cifrada en IndexedDB.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Boton } from './Boton.js';
import { Icono } from './Icono.js';

interface Estado {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, Estado> {
  override state: Estado = { error: null };

  static getDerivedStateFromError(error: Error): Estado {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Error de interfaz capturado por ErrorBoundary:', error, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="flex min-h-dvh items-center justify-center bg-fondo p-4">
        <div className="superficie w-full max-w-md space-y-4 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-700">
            <Icono nombre="error" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">Algo salió mal en esta pantalla</h1>
          <p className="text-sm text-slate-600">
            Sus operaciones guardadas sin conexión siguen intactas en este dispositivo. Recargue
            para continuar.
          </p>
          <div className="flex justify-center gap-2">
            <Boton variante="secundario" onClick={() => this.setState({ error: null })}>
              Reintentar
            </Boton>
            <Boton onClick={() => window.location.reload()}>Recargar aplicación</Boton>
          </div>
        </div>
      </main>
    );
  }
}
