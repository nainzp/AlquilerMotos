// T112 a T117 · Lógica pura de los registros de la historia 3: tanqueo a precio fijo, gasto, novedad con
// fotos, compresión de imágenes, acciones de la oficina (RN-18, regla 3.4-1, RF-029) y dron (RN-10).
import { describe, expect, it } from 'vitest';
import type { MedioPagoBreve, TipoGastoBreve, TipoNovedadBreve } from '@malibu/contratos';
import { dimensionesDestino, nombreJpeg } from '../src/comun/imagenes/comprimir.js';
import {
  accionesNovedad,
  conRegreso,
  porDevolver,
  quienAprueba,
  regresoAlCierre,
} from '../src/comun/resolucion/reglas.js';
import { exigeMotivoPrecio, puedeAnular, puedeAprobar } from '../src/oficina/comun/registros.js';
import {
  cuerpoDron,
  type FormularioDron,
  problemaDron,
  repartoDron,
  sumaLineas,
  totalAPagar,
} from '../src/oficina/dron/registroDron.js';
import {
  admiteAjuste,
  ajusteDigitado,
  cuerpoGasto,
  cuerpoNovedad,
  type FormularioGasto,
  type FormularioNovedad,
  galonesDigitados,
  pesosDigitados,
  problemaGasto,
  problemaNovedad,
  problemaTanqueo,
  valorTanqueo,
} from '../src/playa/registros.js';

const MOTO = '11111111-1111-4111-8111-111111111111';
const SERVICIO = '22222222-2222-4222-8222-222222222222';
const YO = { id: '33333333-3333-4333-8333-333333333333', rol: 'jefe_playa' as const };
const OTRO = '44444444-4444-4444-8444-444444444444';

const almuerzo: TipoGastoBreve = {
  id: 1,
  codigo: 'almuerzo',
  nombre: 'Almuerzo',
  columna_liquidacion: 'almuerzo',
};
const insumos: TipoGastoBreve = {
  id: 3,
  codigo: 'insumos',
  nombre: 'Insumos',
  columna_liquidacion: null,
};
const dano: TipoNovedadBreve = {
  id: 1,
  codigo: 'dano',
  nombre: 'Daño',
  requiere_foto: true,
  permite_ajuste_valor: false,
};
const exceso: TipoNovedadBreve = {
  id: 2,
  codigo: 'exceso',
  nombre: 'Exceso de tiempo',
  requiere_foto: false,
  permite_ajuste_valor: true,
};
const efectivo: MedioPagoBreve = {
  id: 1,
  nombre: 'Efectivo',
  es_efectivo: true,
  requiere_referencia: false,
  recargo_pct: '0.00',
};
const nequi: MedioPagoBreve = {
  id: 2,
  nombre: 'Nequi',
  es_efectivo: false,
  requiere_referencia: true,
  recargo_pct: '0.00',
};

describe('cifras digitadas', () => {
  it('galones con coma o punto y hasta dos decimales', () => {
    expect(galonesDigitados('6,5')).toBe('6.50');
    expect(galonesDigitados(' 10 ')).toBe('10.00');
    expect(galonesDigitados('0')).toBeNull();
    expect(galonesDigitados('1.234')).toBeNull();
    expect(galonesDigitados('abc')).toBeNull();
  });

  it('pesos enteros y ajuste con signo', () => {
    expect(pesosDigitados('15.000')).toBe('15000.00');
    expect(pesosDigitados('')).toBeNull();
    expect(pesosDigitados('0')).toBeNull();
    expect(ajusteDigitado('16000', true)).toBe('-16000.00');
    expect(ajusteDigitado('16000', false)).toBe('16000.00');
    expect(ajusteDigitado('', true)).toBeNull();
  });
});

describe('M-07 Tanqueo (RF-023)', () => {
  it('valor = galones × precio fijo, redondeado', () => {
    expect(valorTanqueo('10.00', '17500.00')).toBe('175000.00');
    expect(valorTanqueo('2.35', '17500.00')).toBe('41125.00');
    expect(valorTanqueo(null, '17500.00')).toBeNull();
  });

  it('exige moto, galones válidos y que termine la foto', () => {
    expect(problemaTanqueo({ motoId: null, galones: '5', subiendo: false })).toMatch(/moto/);
    expect(problemaTanqueo({ motoId: MOTO, galones: '0', subiendo: false })).toMatch(/Galones/);
    expect(problemaTanqueo({ motoId: MOTO, galones: '5', subiendo: true })).toMatch(/foto/);
    expect(problemaTanqueo({ motoId: MOTO, galones: '5', subiendo: false })).toBeNull();
  });
});

describe('M-08 Gasto (RF-026)', () => {
  const base: FormularioGasto = {
    tipo: almuerzo,
    motoId: MOTO,
    valor: '15000',
    descripcion: 'Almuerzo motorista',
    saleDeCaja: true,
    medioId: 1,
    subiendo: false,
  };

  it('valida tipo, moto si entra en la liquidación, valor, descripción y medio', () => {
    expect(problemaGasto({ ...base, tipo: null })).toMatch(/tipo/);
    expect(problemaGasto({ ...base, motoId: null })).toMatch(/exige la moto/);
    expect(problemaGasto({ ...base, tipo: insumos, motoId: null })).toBeNull();
    expect(problemaGasto({ ...base, valor: '0' })).toMatch(/mayor que 0/);
    expect(problemaGasto({ ...base, descripcion: 'ab' })).toMatch(/3 a 200/);
    expect(problemaGasto({ ...base, medioId: null })).toMatch(/medio/);
    expect(problemaGasto({ ...base, saleDeCaja: false, medioId: null })).toBeNull();
    expect(problemaGasto({ ...base, subiendo: true })).toMatch(/foto/);
    expect(problemaGasto(base)).toBeNull();
  });

  it('arma el cuerpo de POST /gastos', () => {
    expect(cuerpoGasto('id', { ...base, descripcion: '  Almuerzo  ' }, null)).toEqual({
      id: 'id',
      tipo_gasto_id: 1,
      moto_id: MOTO,
      valor: '15000.00',
      descripcion: 'Almuerzo',
      medio_pago_id: 1,
      soporte_id: null,
    });
    expect(cuerpoGasto('id', { ...base, saleDeCaja: false }, 'f').medio_pago_id).toBeNull();
  });
});

describe('M-09 Novedad (RF-027, RF-028)', () => {
  const base: FormularioNovedad = {
    tipo: exceso,
    motoId: MOTO,
    servicioId: SERVICIO,
    descripcion: 'Regresó 2 minutos tarde',
    ajuste: '16000',
    ajusteNegativo: true,
    fotos: 0,
    subiendo: false,
  };

  it('el ajuste solo se admite con un tipo que lo permite y un servicio', () => {
    expect(admiteAjuste(base)).toBe(true);
    expect(admiteAjuste({ ...base, servicioId: null })).toBe(false);
    expect(admiteAjuste({ ...base, tipo: dano })).toBe(false);
  });

  it('valida tipo, descripción, fotos exigidas y máximo de fotos', () => {
    expect(problemaNovedad({ ...base, tipo: null })).toMatch(/tipo/);
    expect(problemaNovedad({ ...base, descripcion: 'corta' })).toMatch(/10 a 1.000/);
    expect(problemaNovedad({ ...base, tipo: dano })).toMatch(/exige al menos una foto/);
    expect(problemaNovedad({ ...base, tipo: dano, fotos: 1 })).toBeNull();
    expect(problemaNovedad({ ...base, fotos: 6 })).toMatch(/Hasta 5/);
    expect(problemaNovedad({ ...base, subiendo: true })).toMatch(/subir/);
    expect(problemaNovedad(base)).toBeNull();
  });

  it('arma el cuerpo con el ajuste solo cuando se admite', () => {
    expect(cuerpoNovedad('id', base, ['a'])).toEqual({
      id: 'id',
      tipo_novedad_id: 2,
      moto_id: MOTO,
      servicio_id: SERVICIO,
      descripcion: 'Regresó 2 minutos tarde',
      valor_ajuste: '-16000.00',
      archivos: ['a'],
    });
    expect(cuerpoNovedad('id', { ...base, servicioId: null }, [])).not.toHaveProperty(
      'valor_ajuste',
    );
    expect(cuerpoNovedad('id', { ...base, ajuste: '' }, [])).not.toHaveProperty('valor_ajuste');
  });
});

describe('compresión de fotos', () => {
  it('reduce el lado mayor sin agrandar', () => {
    expect(dimensionesDestino(4000, 3000, 1600)).toEqual({ ancho: 1600, alto: 1200 });
    expect(dimensionesDestino(3000, 4000, 1600)).toEqual({ ancho: 1200, alto: 1600 });
    expect(dimensionesDestino(800, 600, 1600)).toEqual({ ancho: 800, alto: 600 });
  });

  it('nombra el archivo .jpg', () => {
    expect(nombreJpeg('IMG_0001.HEIC')).toBe('IMG_0001.jpg');
    expect(nombreJpeg('recibo')).toBe('recibo.jpg');
    expect(nombreJpeg('.png')).toBe('foto.jpg');
  });
});

describe('acciones de la oficina', () => {
  const hoy = '2026-12-09';

  it('RN-18: anula el ADM, o el JP lo de hoy creado por otro', () => {
    expect(
      puedeAnular(
        { ...YO, rol: 'administrador' },
        true,
        { registradoPor: YO.id, fechaJornada: '2026-12-01' },
        hoy,
      ),
    ).toBe(true);
    expect(puedeAnular(YO, false, { registradoPor: OTRO, fechaJornada: hoy }, hoy)).toBe(true);
    expect(puedeAnular(YO, false, { registradoPor: YO.id, fechaJornada: hoy }, hoy)).toBe(false);
    expect(puedeAnular(YO, false, { registradoPor: OTRO, fechaJornada: '2026-12-08' }, hoy)).toBe(
      false,
    );
    expect(
      puedeAnular(
        { ...YO, rol: 'secretaria' },
        false,
        { registradoPor: OTRO, fechaJornada: hoy },
        hoy,
      ),
    ).toBe(false);
  });

  it('quien registra no aprueba', () => {
    expect(puedeAprobar(YO, true, OTRO)).toBe(true);
    expect(puedeAprobar(YO, true, YO.id)).toBe(false);
    expect(puedeAprobar(YO, false, OTRO)).toBe(false);
  });

  it('RF-029: el JP rechaza pero no aprueba ajustes; nadie resuelve lo propio', () => {
    const novedad = { estado: 'reportada', reportadoPor: OTRO, valorAjuste: '-16000.00' };
    expect(accionesNovedad(YO, true, novedad)).toEqual({ aprobar: false, rechazar: true });
    expect(accionesNovedad({ ...YO, rol: 'administrador' }, true, novedad)).toEqual({
      aprobar: true,
      rechazar: true,
    });
    expect(accionesNovedad(YO, true, { ...novedad, valorAjuste: '0.00' })).toEqual({
      aprobar: true,
      rechazar: true,
    });
    expect(accionesNovedad(YO, true, { ...novedad, reportadoPor: YO.id })).toEqual({
      aprobar: false,
      rechazar: false,
    });
    expect(accionesNovedad(YO, true, { ...novedad, estado: 'aprobada' })).toEqual({
      aprobar: false,
      rechazar: false,
    });
    expect(accionesNovedad(YO, false, novedad)).toEqual({ aprobar: false, rechazar: false });
  });

  it('RF-074: el administrador resuelve su propia devolución, pero no otra novedad ni un ajuste suyo', () => {
    const admin = { id: YO.id, rol: 'administrador' as const };
    const mia = { estado: 'reportada', reportadoPor: YO.id, valorAjuste: '0.00' };
    expect(accionesNovedad(admin, true, { ...mia, tipo: 'devolucion' }).aprobar).toBe(true);
    expect(accionesNovedad(admin, true, { ...mia, tipo: 'dano' }).aprobar).toBe(false);
    expect(accionesNovedad(YO, true, { ...mia, tipo: 'devolucion' }).aprobar).toBe(false);
    expect(
      accionesNovedad(admin, true, { ...mia, tipo: 'devolucion', valorAjuste: '-5000.00' }).aprobar,
    ).toBe(false);
    // El descuadre de caja, solo el administrador.
    expect(
      accionesNovedad(YO, true, { ...mia, reportadoPor: OTRO, tipo: 'descuadre' }).rechazar,
    ).toBe(false);
  });

  it('RF-029: dice quién reportó y quién debe aprobar', () => {
    const n = (id: string, codigo = 'otro', valor_ajuste = '0.00') => ({
      reportado_por: { id, nombre: 'Admin' },
      tipo: { ...dano, codigo, nombre: 'Otro' },
      valor_ajuste,
    });
    expect(quienAprueba({ id: YO.id, rol: 'secretaria' }, n(OTRO))).toBe(
      'La reportó Admin. Debe aprobarla el jefe de playa o un administrador.',
    );
    expect(quienAprueba({ id: YO.id, rol: 'administrador' }, n(YO.id))).toBe(
      'La reportó usted. Debe aprobarla el jefe de playa u otro administrador.',
    );
    expect(quienAprueba(YO, n(OTRO, 'ajuste', '-5000.00'))).toBe(
      'La reportó Admin. Debe aprobarla un administrador.',
    );
  });

  it('RF-074: hay que devolver solo si el saldo es negativo y el servicio sigue vigente', () => {
    expect(porDevolver({ estado: 'finalizado', saldo: '-80000.00' })).toBe('80000.00');
    expect(porDevolver({ estado: 'finalizado', saldo: '0.00' })).toBeNull();
    expect(porDevolver({ estado: 'anulado', saldo: '-80000.00' })).toBeNull();
  });

  it('del cierre se va al caso y se vuelve a la misma fecha', () => {
    const enlace = conRegreso('/admin/servicios?fecha=2026-12-29&servicio=x');
    expect(enlace).toBe('/admin/servicios?fecha=2026-12-29&servicio=x&volver=cierre');
    expect(regresoAlCierre(enlace.slice(enlace.indexOf('?')))).toEqual({
      ruta: '/admin/cierre?fecha=2026-12-29',
      fecha: '2026-12-29',
    });
    expect(regresoAlCierre('?fecha=2026-12-29')).toBeNull();
    expect(regresoAlCierre('?fecha=ayer&volver=cierre')).toBeNull();
  });

  it('RF-025: corregir el precio sugerido exige motivo', () => {
    expect(exigeMotivoPrecio('16500.00', '16500.00')).toBe(false);
    expect(exigeMotivoPrecio('17000.00', '16500.00')).toBe(true);
    expect(exigeMotivoPrecio('17000.00', null)).toBe(false);
    expect(exigeMotivoPrecio(null, '16500.00')).toBe(false);
  });
});

describe('O-08 Dron (RF-030, CP-20)', () => {
  const base: FormularioDron = {
    operador: 'Operador dron',
    descripcion: '',
    producido: '300000',
    lineas: [{ clave: 'p1', medioId: 1, valor: '300000', referencia: '' }],
  };

  it('reparte 20 % para la empresa y 80 % para el operador', () => {
    expect(repartoDron('300000', '20.00')).toEqual({
      producido: '300000.00',
      empresa: '60000.00',
      operador: '240000.00',
    });
    expect(repartoDron('', '20.00')).toBeNull();
  });

  it('los pagos suman lo producido o, sin recaudo en caja, lo de la empresa', () => {
    expect(totalAPagar('300000', '20.00', true)).toBe('300000.00');
    expect(totalAPagar('300000', '20.00', false)).toBe('60000.00');
    expect(totalAPagar('0', '20.00', true)).toBeNull();
    expect(
      sumaLineas([...base.lineas, { clave: 'p2', medioId: 2, valor: '', referencia: '' }]),
    ).toBe('300000.00');
  });

  it('valida operador, valor, medios, referencias y cuadre', () => {
    const medios = [efectivo, nequi];
    expect(problemaDron(base, '20.00', true, medios)).toBeNull();
    expect(problemaDron({ ...base, operador: 'ab' }, '20.00', true, medios)).toMatch(/operador/);
    expect(problemaDron({ ...base, producido: '' }, '20.00', true, medios)).toMatch(/mayor que 0/);
    expect(problemaDron(base, '20.00', false, medios)).toMatch(/empresa/);
    expect(
      problemaDron(
        { ...base, lineas: [{ ...base.lineas[0]!, medioId: null }] },
        '20.00',
        true,
        medios,
      ),
    ).toMatch(/medio/);
    expect(
      problemaDron(
        { ...base, lineas: [{ ...base.lineas[0]!, valor: '0' }] },
        '20.00',
        true,
        medios,
      ),
    ).toMatch(/mayor que 0/);
    expect(
      problemaDron(
        { ...base, lineas: [{ ...base.lineas[0]!, medioId: 2 }] },
        '20.00',
        true,
        medios,
      ),
    ).toMatch(/referencia/);
    expect(
      problemaDron(
        { ...base, lineas: [{ ...base.lineas[0]!, valor: '250000' }] },
        '20.00',
        true,
        medios,
      ),
    ).toMatch(/lo producido/);
  });

  it('arma el cuerpo de POST /registros-dron', () => {
    expect(cuerpoDron('id', base)).toEqual({
      id: 'id',
      operador_nombre: 'Operador dron',
      descripcion: null,
      valor_producido: '300000.00',
      pagos: [{ id: 'p1', medio_pago_id: 1, valor: '300000.00', referencia: null }],
    });
  });
});
