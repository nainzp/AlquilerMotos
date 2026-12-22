// T059 · Navegación de la oficina (SRS 7.2), filtrada por la matriz de permisos 3.3: cada entrada exige
// leer (L) su módulo. «Jornadas» (O-19) es de ADM y SEC según el contrato de GET /jornadas.
import type { Rol, YoRespuesta } from '@malibu/contratos';

export interface EntradaMenu {
  etiqueta: string;
  icono: string;
  ruta: string;
  modulos?: readonly string[];
  roles?: readonly Rol[];
}

export interface GrupoMenu {
  titulo: string;
  entradas: EntradaMenu[];
}

export const MENU_OFICINA: readonly GrupoMenu[] = [
  {
    titulo: 'Principal',
    entradas: [
      { etiqueta: 'Tablero', icono: 'dashboard', ruta: '/admin', modulos: ['M17'] },
      {
        etiqueta: 'Operación en vivo',
        icono: 'sailing',
        ruta: '/admin/operacion',
        modulos: ['M07'],
      },
    ],
  },
  {
    titulo: 'Operación',
    entradas: [
      { etiqueta: 'Servicios', icono: 'receipt_long', ruta: '/admin/servicios', modulos: ['M07'] },
      {
        etiqueta: 'Gasolina',
        icono: 'local_gas_station',
        ruta: '/admin/gasolina',
        modulos: ['M10'],
      },
      {
        etiqueta: 'Gastos y novedades',
        icono: 'report',
        ruta: '/admin/gastos-novedades',
        modulos: ['M11', 'M12'],
      },
      { etiqueta: 'Dron', icono: 'flight', ruta: '/admin/dron', modulos: ['M13'] },
    ],
  },
  {
    titulo: 'Caja y cierre',
    entradas: [
      { etiqueta: 'Caja', icono: 'point_of_sale', ruta: '/admin/caja', modulos: ['M14'] },
      { etiqueta: 'Cierre del día', icono: 'task_alt', ruta: '/admin/cierre', modulos: ['M15'] },
      {
        etiqueta: 'Liquidaciones',
        icono: 'payments',
        ruta: '/admin/liquidaciones',
        modulos: ['M16'],
      },
    ],
  },
  {
    titulo: 'Catálogos',
    entradas: [
      { etiqueta: 'Flota', icono: 'directions_boat', ruta: '/admin/flota', modulos: ['M03'] },
      { etiqueta: 'Dueños', icono: 'person', ruta: '/admin/duenos', modulos: ['M04'] },
      { etiqueta: 'Personal', icono: 'badge', ruta: '/admin/personal', modulos: ['M05'] },
    ],
  },
  {
    titulo: 'Reportes',
    entradas: [
      { etiqueta: 'Reportes', icono: 'bar_chart', ruta: '/admin/reportes', modulos: ['M17'] },
      {
        etiqueta: 'Jornadas',
        icono: 'calendar_month',
        ruta: '/admin/jornadas',
        modulos: ['M06'],
        roles: ['administrador', 'secretaria'],
      },
    ],
  },
  {
    titulo: 'Administración',
    entradas: [
      {
        etiqueta: 'Tarifas y parámetros',
        icono: 'tune',
        ruta: '/admin/configuracion',
        modulos: ['M01'],
      },
      {
        etiqueta: 'Empresa y marca',
        icono: 'storefront',
        ruta: '/admin/empresa',
        modulos: ['M01'],
      },
      { etiqueta: 'Contrato', icono: 'contract', ruta: '/admin/contrato', modulos: ['M01'] },
      { etiqueta: 'Usuarios', icono: 'manage_accounts', ruta: '/admin/usuarios', modulos: ['M02'] },
      { etiqueta: 'Auditoría', icono: 'policy', ruta: '/admin/auditoria', modulos: ['M18'] },
    ],
  },
];

/** Grupos y entradas que el usuario puede ver; un grupo sin entradas no aparece. */
export function menuVisible(yo: Pick<YoRespuesta, 'rol' | 'permisos'>): GrupoMenu[] {
  const ve = (e: EntradaMenu) =>
    (e.roles ? e.roles.includes(yo.rol) : true) &&
    (e.modulos ? e.modulos.some((m) => Boolean(yo.permisos[m]?.L)) : true);
  return MENU_OFICINA.map((g) => ({ ...g, entradas: g.entradas.filter(ve) })).filter(
    (g) => g.entradas.length > 0,
  );
}

/** Entrada activa para una ruta (la más específica) y su grupo, para el breadcrumb. */
export function entradaActiva(ruta: string): { grupo: string; entrada: EntradaMenu } | null {
  let mejor: { grupo: string; entrada: EntradaMenu } | null = null;
  for (const g of MENU_OFICINA) {
    for (const e of g.entradas) {
      const coincide =
        e.ruta === '/admin'
          ? ruta === '/admin' || ruta === '/admin/'
          : ruta === e.ruta || ruta.startsWith(`${e.ruta}/`);
      if (coincide && (!mejor || e.ruta.length > mejor.entrada.ruta.length))
        mejor = { grupo: g.titulo, entrada: e };
    }
  }
  return mejor;
}
