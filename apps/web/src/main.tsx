import '@fontsource-variable/inter';
import './comun/estilos.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { ErrorApi } from './comun/api/cliente.js';
import { ProveedorToasts } from './comun/componentes/Toast.js';
import { altoContrasteGuardado, aplicarAltoContraste } from './comun/conexion.js';
import { ProveedorSesion } from './comun/sesion/ContextoSesion.js';
import { SincronizacionPlaya } from './offline/SincronizacionPlaya.js';
import { AvisoVersionNueva } from './comun/componentes/AvisoVersionNueva.js';
import { ErrorBoundary } from './comun/componentes/ErrorBoundary.js';
import { Rutas } from './rutas.js';

aplicarAltoContraste(altoContrasteGuardado());
const esLocal =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
if (import.meta.env.VITE_PRUEBAS_E2E === '1' && esLocal) void import('./offline/pruebas-e2e.js');

const consultas = new QueryClient({
  defaultOptions: {
    // Las consultas y acciones corren aunque el navegador diga que no hay red: sin señal la playa usa la
    // copia cifrada y la cola del dispositivo (R-14), en lugar de quedar en pausa.
    mutations: { networkMode: 'always' },
    queries: {
      networkMode: 'always',
      staleTime: 30_000,
      // Los errores de negocio (4xx) no se reintentan.
      retry: (intentos, error) =>
        !(error instanceof ErrorApi && error.estado < 500) && intentos < 2,
      refetchOnReconnect: true,
    },
  },
});

const raiz = document.getElementById('raiz');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <QueryClientProvider client={consultas}>
        <BrowserRouter>
          <ProveedorToasts>
            <ProveedorSesion>
              <SincronizacionPlaya />
              <AvisoVersionNueva />
              <ErrorBoundary>
                <Rutas />
              </ErrorBoundary>
            </ProveedorSesion>
          </ProveedorToasts>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
}
