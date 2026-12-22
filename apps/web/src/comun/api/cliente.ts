// T057 · Envoltura de fetch para la API: token de acceso en memoria, renovación automática ante un 401
// (una sola renovación en vuelo), errores tipados con el formato { codigo, mensaje, detalles } y
// registro de `X-Servidor-En` para el reloj corregido (R-15).
import { reloj as relojGlobal, type Reloj } from '../../offline/reloj.js';
import { informarAlcance } from '../conexion.js';

export const PREFIJO = '/api/v1';
const CLAVE_DISPOSITIVO = 'malibu.dispositivo_id';
const CLAVE_SECRETO_DISPOSITIVO = 'malibu.dispositivo_secreto';

export interface DetalleError {
  campo: string;
  mensaje: string;
}

export class ErrorApi extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensaje: string,
    readonly detalles: DetalleError[] = [],
  ) {
    super(mensaje);
    this.name = 'ErrorApi';
  }
}

/**
 * Error de una respuesta que no trae el formato de la API ({ codigo, mensaje }): la petición no llegó
 * a la API de Malibú Sky (servidor apagado, otra aplicación en ese puerto, proxy o puerta de enlace).
 */
export function errorSinFormato(estado: number): ErrorApi {
  if (estado === 502 || estado === 503 || estado === 504) {
    return new ErrorApi(
      estado,
      'SERVIDOR_NO_DISPONIBLE',
      `El servidor de Malibú Sky no está disponible en este momento (HTTP ${estado}). Intente de nuevo en unos minutos.`,
    );
  }
  return new ErrorApi(
    estado,
    'API_NO_ENCONTRADA',
    `La respuesta no vino de la API de Malibú Sky (HTTP ${estado}): el servidor no está en marcha o la dirección no es la correcta. Si continúa, avise al administrador.`,
  );
}

/** La petición no salió del dispositivo o no obtuvo respuesta (sin red, servidor inalcanzable). */
export const SIN_CONEXION = 'SIN_CONEXION';

export const SIN_RED = () =>
  new ErrorApi(
    0,
    SIN_CONEXION,
    'No hay conexión con el servidor de Malibú Sky. Revise la señal o la red e intente de nuevo.',
  );

/** ¿La petición no llegó a la API? Entonces la operación de playa pasa a la cola del dispositivo. */
export function esSinConexion(error: unknown): boolean {
  return (
    error instanceof ErrorApi &&
    (error.codigo === SIN_CONEXION ||
      error.codigo === 'SERVIDOR_NO_DISPONIBLE' ||
      error.codigo === 'SUBIDA_FALLIDA')
  );
}

export interface ArchivoDescargado {
  blob: Blob;
  nombre: string;
}

export interface OpcionesSolicitud<T> {
  cuerpo?: unknown;
  /** Esquema Zod de la respuesta: si se da, la respuesta se valida antes de devolverla. */
  esquema?: { parse: (valor: unknown) => T };
  cabeceras?: Record<string, string>;
  /** Por defecto se reintenta una vez tras renovar el token si la respuesta es 401. */
  renovarSi401?: boolean;
  /** Corta la petición a los `ms` y la trata como «sin conexión» (por defecto 25 s; 0 = sin límite). */
  limiteMs?: number;
  /** Señal externa para cancelar la petición (p. ej. al desmontar un componente). */
  signal?: AbortSignal;
}

const LIMITE_POR_DEFECTO_MS = 25_000;

/** `sin_conexion`: no se sabe si la sesión sigue viva; no es motivo para cerrarla. */
export type ResultadoRenovacion = 'renovada' | 'rechazada' | 'sin_conexion';

export interface OpcionesCliente {
  base?: string;
  fetch?: typeof fetch;
  reloj?: Reloj;
  dispositivoId?: () => string | null;
  dispositivoSecreto?: () => string | null;
  /** Se llama tras cada petición: ¿hubo respuesta del servidor? */
  alInformarAlcance?: (llego: boolean) => void;
}

/** Identificador persistente del dispositivo (cabecera `X-Dispositivo-Id`, auditoría R-10). */
export function idDispositivo(): string | null {
  try {
    const almacen = globalThis.localStorage;
    let id = almacen.getItem(CLAVE_DISPOSITIVO);
    if (!id) {
      id = crypto.randomUUID();
      almacen.setItem(CLAVE_DISPOSITIVO, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Secreto del dispositivo emitido por el servidor al registrarlo (SEG-01). */
export function secretoDispositivo(): string | null {
  try {
    return globalThis.localStorage.getItem(CLAVE_SECRETO_DISPOSITIVO);
  } catch {
    return null;
  }
}

export function guardarSecretoDispositivo(secreto: string | undefined): void {
  if (!secreto) return;
  try {
    globalThis.localStorage.setItem(CLAVE_SECRETO_DISPOSITIVO, secreto);
  } catch {
    // Sin localStorage el secreto no se persiste; la sesión igual funciona en línea.
  }
}

export class ClienteApi {
  private token: string | null = null;
  private epoca = 0;
  private renovacion: Promise<ResultadoRenovacion> | null = null;
  private readonly base: string;
  private readonly fetch: typeof fetch;
  private readonly reloj: Reloj;
  private readonly dispositivoId: () => string | null;
  private readonly dispositivoSecreto: () => string | null;
  private readonly alInformarAlcance: ((llego: boolean) => void) | undefined;
  /** Se llama cuando la sesión ya no se puede renovar (la interfaz vuelve al ingreso). */
  alPerderSesion: (() => void) | null = null;
  /** Sesión recordada sin señal: no hay token en memoria, pero se puede renovar al volver la red. */
  sesionRecordada = false;

  constructor(opciones: OpcionesCliente = {}) {
    this.base = opciones.base ?? PREFIJO;
    this.fetch = opciones.fetch ?? ((...args) => globalThis.fetch(...args));
    this.reloj = opciones.reloj ?? relojGlobal;
    this.dispositivoId = opciones.dispositivoId ?? idDispositivo;
    this.dispositivoSecreto = opciones.dispositivoSecreto ?? secretoDispositivo;
    this.alInformarAlcance = opciones.alInformarAlcance;
  }

  get tokenAcceso(): string | null {
    return this.token;
  }

  fijarToken(token: string | null): void {
    this.token = token;
    if (token === null) this.epoca += 1;
  }

  private async enviar(
    metodo: string,
    ruta: string,
    opciones: OpcionesSolicitud<unknown>,
  ): Promise<Response> {
    const cabeceras: Record<string, string> = { Accept: 'application/json', ...opciones.cabeceras };
    if (opciones.cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
    if (this.token) cabeceras.Authorization = `Bearer ${this.token}`;
    const dispositivo = this.dispositivoId();
    if (dispositivo) cabeceras['X-Dispositivo-Id'] = dispositivo;
    const secreto = this.dispositivoSecreto();
    if (secreto) cabeceras['X-Dispositivo-Secreto'] = secreto;
    const limite = opciones.limiteMs ?? LIMITE_POR_DEFECTO_MS;
    const senalTimeout =
      limite > 0 && typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
        ? AbortSignal.timeout(limite)
        : undefined;
    const signal =
      opciones.signal && senalTimeout && 'any' in AbortSignal
        ? AbortSignal.any([opciones.signal, senalTimeout])
        : (opciones.signal ?? senalTimeout);
    const enviado = Date.now();
    let respuesta: Response;
    try {
      respuesta = await this.fetch(`${this.base}${ruta}`, {
        method: metodo,
        headers: cabeceras,
        body: opciones.cuerpo === undefined ? null : JSON.stringify(opciones.cuerpo),
        credentials: 'same-origin',
        ...(signal ? { signal } : {}),
      });
    } catch {
      if (opciones.signal?.aborted) throw new DOMException('Petición cancelada', 'AbortError');
      this.alInformarAlcance?.(false);
      throw SIN_RED();
    }
    this.alInformarAlcance?.(![502, 503, 504].includes(respuesta.status));
    const servidorEn = respuesta.headers.get('X-Servidor-En');
    if (servidorEn) this.reloj.registrarMuestra(enviado, Date.now(), servidorEn);
    return respuesta;
  }

  private static async error(respuesta: Response): Promise<ErrorApi> {
    type CuerpoError = { codigo?: unknown; mensaje?: unknown; detalles?: DetalleError[] };
    const cuerpo = await respuesta.json().then(
      (v: unknown) => (v && typeof v === 'object' ? (v as CuerpoError) : null),
      // HTML, texto o vacío: no respondió la API.
      () => null,
    );
    if (!cuerpo || typeof cuerpo.codigo !== 'string' || typeof cuerpo.mensaje !== 'string') {
      return errorSinFormato(respuesta.status);
    }
    return new ErrorApi(respuesta.status, cuerpo.codigo, cuerpo.mensaje, cuerpo.detalles ?? []);
  }

  /** Renueva el token con la cookie HttpOnly; varias llamadas simultáneas comparten una renovación. */
  intentarRenovar(): Promise<ResultadoRenovacion> {
    this.renovacion ??= (async (): Promise<ResultadoRenovacion> => {
      const epocaInicial = this.epoca;
      const tokenInicial = this.token;
      try {
        const r = await this.enviar('POST', '/auth/renovar', {
          renovarSi401: false,
          limiteMs: 15_000,
        });
        if (!r.ok) {
          // Solo un rechazo auténtico de la API termina la sesión; un proxy, 5xx o 429, no.
          if (r.status >= 500 || r.status === 429) return 'sin_conexion';
          if (r.status !== 401) {
            const err = await ClienteApi.error(r);
            if (err.codigo === 'API_NO_ENCONTRADA' || err.codigo === 'SERVIDOR_NO_DISPONIBLE') {
              return 'sin_conexion';
            }
          }
          // Si mientras tanto llegó otro token válido (desbloqueo con PIN), ese sigue mandando: no se
          // borra ni se da la sesión por perdida; quien pidió renovar reintenta con él.
          if (this.epoca === epocaInicial && this.token !== null && this.token !== tokenInicial) {
            return 'renovada';
          }
          if (this.epoca === epocaInicial) this.token = null;
          return 'rechazada';
        }
        const cuerpo = (await r.json()) as { token_acceso: string };
        // Si la persona cerró sesión mientras se renovaba, no resucitar el token (NEG-05).
        if (this.epoca !== epocaInicial) return 'rechazada';
        this.token = cuerpo.token_acceso;
        this.sesionRecordada = false;
        return 'renovada';
      } catch {
        return 'sin_conexion';
      } finally {
        this.renovacion = null;
      }
    })();
    return this.renovacion;
  }

  async renovar(): Promise<boolean> {
    return (await this.intentarRenovar()) === 'renovada';
  }

  async solicitar<T>(
    metodo: string,
    ruta: string,
    opciones: OpcionesSolicitud<T> = {},
  ): Promise<T> {
    let respuesta = await this.enviar(metodo, ruta, opciones);
    if (
      respuesta.status === 401 &&
      opciones.renovarSi401 !== false &&
      (this.token !== null || this.sesionRecordada)
    ) {
      const r = await this.intentarRenovar();
      if (r === 'renovada') respuesta = await this.enviar(metodo, ruta, opciones);
      else if (r === 'rechazada') this.alPerderSesion?.();
      else throw SIN_RED();
    }
    if (!respuesta.ok) throw await ClienteApi.error(respuesta);
    if (respuesta.status === 204) return undefined as T;
    const cuerpo: unknown = await respuesta.json();
    return opciones.esquema ? opciones.esquema.parse(cuerpo) : (cuerpo as T);
  }

  get<T>(ruta: string, opciones?: OpcionesSolicitud<T>): Promise<T> {
    return this.solicitar('GET', ruta, opciones);
  }

  post<T>(ruta: string, cuerpo?: unknown, opciones: OpcionesSolicitud<T> = {}): Promise<T> {
    return this.solicitar('POST', ruta, { ...opciones, cuerpo });
  }

  patch<T>(ruta: string, cuerpo?: unknown, opciones: OpcionesSolicitud<T> = {}): Promise<T> {
    return this.solicitar('PATCH', ruta, { ...opciones, cuerpo });
  }

  put<T>(ruta: string, cuerpo?: unknown, opciones: OpcionesSolicitud<T> = {}): Promise<T> {
    return this.solicitar('PUT', ruta, { ...opciones, cuerpo });
  }

  eliminar<T>(ruta: string, opciones: OpcionesSolicitud<T> = {}): Promise<T> {
    return this.solicitar('DELETE', ruta, opciones);
  }

  private async pedirArchivo(metodo: string, ruta: string, cuerpo?: unknown): Promise<Response> {
    // Los reportes pueden tardar hasta 30 s en generarse en el servidor.
    const opciones: OpcionesSolicitud<unknown> = {
      cabeceras: { Accept: '*/*' },
      cuerpo,
      limiteMs: 45_000,
    };
    let respuesta = await this.enviar(metodo, ruta, opciones);
    if (respuesta.status === 401 && (this.token !== null || this.sesionRecordada)) {
      const r = await this.intentarRenovar();
      if (r === 'renovada') respuesta = await this.enviar(metodo, ruta, opciones);
      else if (r === 'rechazada') this.alPerderSesion?.();
      else throw SIN_RED();
    }
    if (!respuesta.ok) throw await ClienteApi.error(respuesta);
    return respuesta;
  }

  private static async archivo(respuesta: Response): Promise<ArchivoDescargado> {
    const disposicion = respuesta.headers.get('Content-Disposition') ?? '';
    const nombre = /filename="?([^";]+)"?/.exec(disposicion)?.[1] ?? 'descarga';
    return { blob: await respuesta.blob(), nombre };
  }

  /** Descarga un archivo (exportación .xlsx o PDF) con la sesión y devuelve el blob y su nombre. */
  async descargar(ruta: string): Promise<ArchivoDescargado> {
    return ClienteApi.archivo(await this.pedirArchivo('GET', ruta));
  }

  /** Pide un reporte: el archivo (200) o el trabajo que lo prepara en segundo plano (202, RNF-04). */
  async generar<T>(
    ruta: string,
    cuerpo: unknown,
    esquemaTrabajo: { parse: (valor: unknown) => T },
  ): Promise<{ archivo: ArchivoDescargado } | { trabajo: T }> {
    const respuesta = await this.pedirArchivo('POST', ruta, cuerpo);
    return respuesta.status === 202
      ? { trabajo: esquemaTrabajo.parse(await respuesta.json()) }
      : { archivo: await ClienteApi.archivo(respuesta) };
  }
}

/** Cliente único de la aplicación. */
export const api = new ClienteApi({
  alInformarAlcance: (llego) =>
    informarAlcance(llego, () => api.get('/salud', { limiteMs: 5_000, renovarSi401: false })),
});
