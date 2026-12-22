// T067 · Usuarios, PIN de playa y auditoría (contracts/api-rest.md §2, §3 y §10; RF-057 a RF-061).
import { z } from 'zod';
import { ConsultaPaginada, Instante, Rol, Uuid } from './comunes.js';
import { Correo, NombreCompleto, Telefono } from './catalogos.js';

export const NombreUsuario = z
  .string()
  .trim()
  .regex(
    /^[A-Za-z0-9._]{3,40}$/,
    'Usuario de 3 a 40 caracteres: letras, números, punto o guion bajo',
  );

const CamposUsuario = {
  usuario: NombreUsuario,
  nombre_completo: NombreCompleto,
  rol: Rol,
  email: Correo.nullable().optional(),
  telefono: Telefono.nullable().optional(),
  /** Vínculo: empleado (roles de playa, cargo igual al rol) o dueño (rol dueño, obligatorio). */
  empleado_id: Uuid.nullable().optional(),
  dueno_id: Uuid.nullable().optional(),
};

export const UsuarioEntrada = z.strictObject(CamposUsuario);
export type UsuarioEntrada = z.infer<typeof UsuarioEntrada>;

export const UsuarioCambios = z
  .strictObject({ ...CamposUsuario, activo: z.boolean() })
  .omit({ usuario: true })
  .partial();
export type UsuarioCambios = z.infer<typeof UsuarioCambios>;

export const EstadoUsuario = z.enum(['activo', 'inactivo', 'bloqueado']);

export const UsuarioRespuesta = z.object({
  id: Uuid,
  usuario: z.string(),
  nombre_completo: z.string(),
  rol: Rol,
  email: z.string().nullable(),
  telefono: z.string().nullable(),
  vinculo: z
    .object({ tipo: z.enum(['empleado', 'dueno']), id: Uuid, nombre: z.string() })
    .nullable(),
  ultimo_acceso: Instante.nullable(),
  debe_cambiar_clave: z.boolean(),
  tiene_pin: z.boolean(),
  activo: z.boolean(),
  estado: EstadoUsuario,
});
export type UsuarioRespuesta = z.infer<typeof UsuarioRespuesta>;

export const ConsultaUsuarios = ConsultaPaginada.extend({
  busqueda: z.string().trim().max(60).optional(),
  rol: Rol.optional(),
  estado: z.enum(['activos', 'inactivos', 'todos']).default('todos'),
});
export type ConsultaUsuarios = z.infer<typeof ConsultaUsuarios>;

/** La contraseña temporal se muestra una sola vez; exige cambio en el primer ingreso (RF-057). */
export const UsuarioCreado = z.object({
  usuario: UsuarioRespuesta,
  contrasena_temporal: z.string().min(10),
});
export type UsuarioCreado = z.infer<typeof UsuarioCreado>;

export const ClaveRestablecida = z.object({ contrasena_temporal: z.string().min(10) });
export type ClaveRestablecida = z.infer<typeof ClaveRestablecida>;

// PIN de playa (RF-059) -----------------------------------------------------------------------

export const Pin = z.string().regex(/^\d{6}$/, 'El PIN tiene 6 dígitos');

/** ¿Es el PIN una secuencia trivial? Todos iguales, consecutivos (123456, 987654) o un patrón repetido. */
export function pinTrivial(pin: string): boolean {
  const d = [...pin].map(Number);
  const pasos = d.slice(1).map((x, i) => x - d[i]!);
  if (pasos.every((p) => p === 0)) return true;
  if (pasos.every((p) => p === 1) || pasos.every((p) => p === -1)) return true;
  // 121212, 123123: repetición de un bloque de 2 o 3 dígitos.
  return pin === pin.slice(0, 2).repeat(3) || pin === pin.slice(0, 3).repeat(2);
}

export const PinEntrada = z.strictObject({
  contrasena: z.string().min(1).max(200),
  pin: Pin.refine((p) => !pinTrivial(p), 'El PIN no puede ser una secuencia trivial'),
});
export type PinEntrada = z.infer<typeof PinEntrada>;

export const DesbloquearPinEntrada = z.strictObject({
  usuario: z.string().trim().min(1).max(60),
  pin: Pin,
});
export type DesbloquearPinEntrada = z.infer<typeof DesbloquearPinEntrada>;

export const DesbloquearPinRespuesta = z.object({
  token_acceso: z.string().min(1),
  expira_en: Instante,
  usuario: z.object({ id: Uuid, nombre: z.string(), rol: Rol }),
  /** ¿Cambió el operador del dispositivo? */
  cambio_operador: z.boolean(),
  dispositivo_secreto: z.string().min(1).optional(),
});
export type DesbloquearPinRespuesta = z.infer<typeof DesbloquearPinRespuesta>;

// Auditoría (RF-060) --------------------------------------------------------------------------

const FiltrosRango = {
  desde: Instante.optional(),
  hasta: Instante.optional(),
  usuario_id: Uuid.optional(),
  formato: z.enum(['json', 'xlsx']).default('json'),
};

export const ConsultaAuditoria = ConsultaPaginada.extend({
  ...FiltrosRango,
  tabla: z
    .string()
    .trim()
    .regex(/^[a-z_]{2,40}$/)
    .optional(),
  accion: z.enum(['I', 'U', 'D']).optional(),
  registro_id: z.string().trim().max(60).optional(),
});
export type ConsultaAuditoria = z.infer<typeof ConsultaAuditoria>;

export const RegistroAuditoria = z.object({
  id: z.string(),
  ocurrido_en: Instante,
  usuario_id: Uuid.nullable(),
  usuario: z.string().nullable(),
  dispositivo_id: Uuid.nullable(),
  ip: z.string().nullable(),
  tabla: z.string(),
  registro_id: z.string().nullable(),
  accion: z.enum(['I', 'U', 'D']),
  motivo: z.string().nullable(),
  antes: z.record(z.string(), z.unknown()).nullable(),
  despues: z.record(z.string(), z.unknown()).nullable(),
});
export type RegistroAuditoria = z.infer<typeof RegistroAuditoria>;

export const ConsultaEventosSeguridad = ConsultaPaginada.extend({
  ...FiltrosRango,
  tipo: z
    .string()
    .trim()
    .regex(/^[a-z_]{2,40}$/)
    .optional(),
});
export type ConsultaEventosSeguridad = z.infer<typeof ConsultaEventosSeguridad>;

export const EventoSeguridad = z.object({
  id: z.string(),
  ocurrido_en: Instante,
  tipo: z.string(),
  usuario_id: Uuid.nullable(),
  usuario: z.string().nullable(),
  usuario_intentado: z.string().nullable(),
  ip: z.string().nullable(),
  user_agent: z.string().nullable(),
  detalle: z.record(z.string(), z.unknown()).nullable(),
});
export type EventoSeguridad = z.infer<typeof EventoSeguridad>;
