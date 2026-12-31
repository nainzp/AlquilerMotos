// Usuario y contraseña de quien autoriza en este mismo equipo, sin cerrar la sesión de quien lo usa (RF-014, RF-029).
export interface Autorizacion {
  usuario: string;
  contrasena: string;
}
export const AUTORIZACION_VACIA: Autorizacion = { usuario: '', contrasena: '' };

export const autorizacionCompleta = (a: Autorizacion) =>
  a.usuario.trim() !== '' && a.contrasena !== '';

/** Lo que espera la API. */
export const cuerpoAutorizacion = (a: Autorizacion) => ({
  usuario: a.usuario.trim(),
  contrasena: a.contrasena,
});

export function CamposAutorizacion({
  titulo,
  de,
  valor,
  alCambiar,
}: {
  titulo: string;
  /** Completa «Usuario …» y «Contraseña …» para los lectores de pantalla. */
  de: string;
  valor: Autorizacion;
  alCambiar: (a: Autorizacion) => void;
}) {
  const campo = 'block min-h-tactil w-full rounded-lg border-campo text-sm';
  return (
    <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
      <legend className="px-1 text-sm font-medium text-slate-700">{titulo}</legend>
      <input
        aria-label={`Usuario ${de}`}
        placeholder="Usuario"
        autoComplete="off"
        autoCapitalize="none"
        className={campo}
        value={valor.usuario}
        onChange={(e) => alCambiar({ ...valor, usuario: e.target.value })}
      />
      <input
        aria-label={`Contraseña ${de}`}
        placeholder="Contraseña"
        type="password"
        autoComplete="off"
        className={campo}
        value={valor.contrasena}
        onChange={(e) => alCambiar({ ...valor, contrasena: e.target.value })}
      />
    </fieldset>
  );
}
