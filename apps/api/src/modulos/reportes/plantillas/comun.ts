// Piezas comunes de las plantillas de los PDF (RF-045): escape de texto, cifras en pesos, horas en la
// zona del negocio y la hoja de estilos (sistema de diseño del SRS, sección 7, sin recursos externos).
import { pesos } from '../../../comun/pesos.js';

export const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const cop = (v: string | null | undefined): string => (v == null ? '—' : esc(pesos(v)));

export function hora(instante: string | Date | null | undefined, zona: string): string {
  if (!instante) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(instante));
}

export function fechaHora(instante: string | Date | null | undefined, zona: string): string {
  if (!instante) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: zona,
    dateStyle: 'medium',
    timeStyle: 'short',
    hour12: false,
  }).format(new Date(instante));
}

export function fechaLarga(fecha: string): string {
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${fecha}T00:00:00Z`));
}

export const ESTILOS = `
  * { box-sizing: border-box; }
  body { font-family: Inter, 'Segoe UI', Arial, sans-serif; color: #0f172a; font-size: 9.5px;
         margin: 0; }
  h1 { font-size: 16px; margin: 0; color: #0071BB; }
  h2 { font-size: 11px; margin: 14px 0 6px; padding-bottom: 3px; border-bottom: 2px solid #00B7D9;
       text-transform: uppercase; letter-spacing: .04em; color: #0f172a; }
  .cabecera { display: flex; justify-content: space-between; align-items: flex-end;
              border-bottom: 3px solid #0071BB; padding-bottom: 6px; }
  .sub { color: #475569; font-size: 10px; margin-top: 2px; }
  .marca { display: flex; align-items: center; gap: 8px; font-weight: 700; color: #0071BB;
           font-size: 11px; text-align: right; }
  .marca .logo { max-height: 40px; max-width: 120px; object-fit: contain; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
  th { background: #F1F5F9; color: #334155; font-weight: 600; text-align: left; padding: 3px 4px;
       border-bottom: 1px solid #CBD5E1; font-size: 8.5px; }
  td { padding: 3px 4px; border-bottom: 1px solid #E2E8F0; vertical-align: top; }
  .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap;
       font-family: 'Cascadia Mono', Consolas, monospace; }
  tfoot td { font-weight: 700; border-top: 2px solid #94A3B8; background: #F8FAFC; }
  .ok { color: #047857; font-weight: 600; }
  .alerta { color: #B45309; font-weight: 600; }
  .peligro { color: #BE123C; font-weight: 600; }
  .rejilla { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .kv td:first-child { color: #475569; }
  .firmas { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .firma { border: 1px solid #CBD5E1; border-radius: 4px; padding: 6px; min-height: 58px; }
  .firma .etapa { font-size: 8px; text-transform: uppercase; color: #64748b; }
  .firma .nombre { font-weight: 600; margin-top: 3px; }
  .huella { font-family: Consolas, monospace; font-size: 8px; color: #475569; word-break: break-all; }
  .aviso { border: 1px solid #FEC800; background: #FFFBEB; padding: 5px 7px; border-radius: 4px;
           color: #92400E; margin: 6px 0; }
  .vacio { color: #64748b; font-style: italic; }
  section { break-inside: avoid; }
  section.larga { break-inside: auto; }
  tr { break-inside: avoid; }
`;

export function documento(titulo: string, cuerpo: string): string {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"><title>${esc(titulo)}</title>
<style>${ESTILOS}</style></head><body>${cuerpo}</body></html>`;
}

/** Nombre, eslogan y logo de la empresa (O-20) en el encabezado de cada documento. */
export interface MarcaDocumento {
  nombre: string;
  eslogan: string;
  /** `data:image/(png|jpeg|webp);base64,…` o null. */
  logo: string | null;
}

export const MARCA_PREDETERMINADA: MarcaDocumento = {
  nombre: 'Malibú Sky',
  eslogan: 'Alquiler de motos acuáticas',
  logo: null,
};

/** Solo imágenes embebidas de los tipos permitidos: nada que haga salir al navegador del PDF. */
const LOGO_EMBEBIDO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function bloqueMarca(marca: MarcaDocumento = MARCA_PREDETERMINADA): string {
  const logo =
    marca.logo && LOGO_EMBEBIDO.test(marca.logo)
      ? `<img class="logo" src="${marca.logo}" alt="">`
      : '';
  const eslogan = marca.eslogan ? `<br><span class="sub">${esc(marca.eslogan)}</span>` : '';
  return `<div class="marca">${logo}<div>${esc(marca.nombre)}${eslogan}</div></div>`;
}
