// @malibu/dominio · Motor de tarifas y liquidación (principio IV): puro, sin E/S, decimal exacto.
// Lo usan la API (cálculo autoritativo) y la PWA (valores en vivo, también sin conexión).
export * from './errores.js';
export * from './decimal.js';
export * from './hash.js';
export * from './tarifas.js';
export * from './gasolina.js';
export * from './dron.js';
export * from './planillera.js';
export * from './reparto-motoristas.js';
export * from './almuerzos.js';
export * from './reparto-costos.js';
export * from './liquidacion-moto.js';
export * from './liquidacion-jornada.js';
export * from './delta.js';
export type * from './parametros.js';
