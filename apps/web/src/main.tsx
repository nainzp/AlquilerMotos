import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './comun/estilos.css';

/** Punto de entrada. El enrutamiento por experiencia (playa, oficina, dueño) llega en T058. */
function Aplicacion() {
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-2xl font-semibold text-primario">Malibú Sky</h1>
      <p className="mt-2 text-slate-600">Gestión de alquileres</p>
    </main>
  );
}

const raiz = document.getElementById('raiz');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <Aplicacion />
    </StrictMode>,
  );
}
