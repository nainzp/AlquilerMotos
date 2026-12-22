// Contrato de ejemplo para las ventas de prueba: datos inventados y una firma de diez puntos.
import type { Entorno } from './entorno.js';

export const FIRMA: [number, number][][] = [
  Array.from({ length: 10 }, (_, i) => [40 + i * 30, 100 + (i % 2) * 40]),
];

export async function plantillaId(e: Pick<Entorno, 'db'>): Promise<number> {
  const { rows } = await e.db.query<{ id: number }>(
    'SELECT max(id) AS id FROM alquiler.contrato_plantilla',
  );
  return rows[0]!.id;
}

export function contratoDe(plantilla: number, extra: Record<string, unknown> = {}) {
  return {
    plantilla_id: plantilla,
    titular: {
      nombre: 'Laura Prueba Contrato',
      tipo_documento: 'CC',
      numero_documento: '10203040',
      expedido_en: 'Cartagena',
      celular: '+57 300 123 4567',
      direccion: 'Calle 1 # 2-3',
      ciudad: 'Bogotá',
      hospedaje: 'Hotel de prueba',
      firma: FIRMA,
    },
    acompanantes: [],
    usa_dron: false,
    instrucciones_recibidas: true,
    firmado_en: new Date().toISOString(),
    ...extra,
  };
}
