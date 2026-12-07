import '@fontsource-variable/inter';
import 'material-symbols/outlined.css';
import './comun/estilos.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ErrorApi } from './comun/api/cliente.js';
import { ProveedorToasts } from './comun/componentes/Toast.js';
import { altoContrasteGuardado, aplicarAltoContraste } from './comun/conexion.js';
import { ProveedorSesion } from './comun/sesion/ContextoSesion.js';
import { Rutas } from './rutas.js';

aplicarAltoContraste(altoContrasteGuardado());

const consultas = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Los errores de negocio (4xx) no se reintentan.
      retry: (intentos, error) =>
        !(error instanceof ErrorApi && error.estado < 500) && intentos < 2,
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
              <Rutas />
            </ProveedorSesion>
          </ProveedorToasts>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
}
