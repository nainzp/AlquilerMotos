// T064 · Catálogos de dueños, motos y personal con los criterios de aceptación de RF-001 a RF-005.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DuenoRespuesta, EmpleadoRespuesta, MotoRespuesta, Paginado } from '@malibu/contratos';
import { conSesion, crearUsuario, type Entorno, levantarEntorno } from '../apoyo/entorno.js';

let e: Entorno;
type Sesion = Awaited<ReturnType<typeof conSesion>>;
let adm: Sesion;
let sec: Sesion;
let n = 0;
const sufijo = () => String(++n).padStart(3, '0');

beforeAll(async () => {
  e = await levantarEntorno();
  adm = await conSesion(e, 'administrador');
  sec = await conSesion(e, 'secretaria');
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

function crearDueno(s: Sesion, extra: Record<string, unknown> = {}) {
  return e
    .http()
    .post('/api/v1/duenos')
    .set(s.auth)
    .send({
      nombre_completo: 'Dueño de Prueba',
      tipo_documento: 'CC',
      numero_documento: `12${sufijo()}678`,
      telefono: '3001234567',
      banco: 'Davivienda',
      tipo_cuenta: 'ahorros',
      numero_cuenta: '0123456789',
      ...extra,
    });
}

function crearMoto(s: Sesion, duenoId: string, extra: Record<string, unknown> = {}) {
  const k = sufijo();
  return e
    .http()
    .post('/api/v1/motos')
    .set(s.auth)
    .send({
      nombre: `MOTO ${k}`,
      codigo: `M${k}`,
      dueno_id: duenoId,
      capacidad_tanque_gal: '18.5',
      anio: 2024,
      ...extra,
    });
}

describe('dueños (RF-001)', () => {
  it('rechaza un documento repetido con «Ya existe un dueño con ese documento»', async () => {
    const primero = await crearDueno(adm, { numero_documento: '12345678' });
    expect(primero.status).toBe(201);
    DuenoRespuesta.parse(primero.body);
    const r = await crearDueno(adm, { numero_documento: '12345678' });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({
      codigo: 'DOCUMENTO_DUPLICADO',
      mensaje: 'Ya existe un dueño con ese documento',
    });
  });

  it('valida teléfono, tipo de documento y la cuenta si hay banco', async () => {
    const r = await crearDueno(adm, {
      telefono: '12345',
      tipo_documento: 'XX',
      numero_cuenta: null,
    });
    expect(r.status).toBe(400);
    const campos = r.body.detalles.map((d: { campo: string }) => d.campo);
    expect(campos).toEqual(expect.arrayContaining(['telefono', 'tipo_documento']));
  });

  it('no se inactiva un dueño con dos motos activas: la secretaria ve cuáles reasignar', async () => {
    const dueno = (await crearDueno(adm)).body as DuenoRespuesta;
    const motos = [
      (await crearMoto(adm, dueno.id)).body.nombre as string,
      (await crearMoto(adm, dueno.id)).body.nombre as string,
    ];
    const r = await e.http().post(`/api/v1/duenos/${dueno.id}/inactivar`).set(sec.auth).send({});
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('DUENO_CON_MOTOS_ACTIVAS');
    expect(r.body.detalles.map((d: { mensaje: string }) => d.mensaje).sort()).toEqual(motos.sort());
  });

  it('la edición queda en la bitácora con los valores anteriores y nuevos', async () => {
    const dueno = (await crearDueno(adm)).body as DuenoRespuesta;
    const r = await e
      .http()
      .patch(`/api/v1/duenos/${dueno.id}`)
      .set(sec.auth)
      .send({ telefono: '3109876543' });
    expect(r.status).toBe(200);
    expect(r.body.telefono).toBe('3109876543');
    const { rows } = await e.db.query(
      `SELECT usuario_id, antes->>'telefono' AS antes, despues->>'telefono' AS despues
       FROM auditoria.registro WHERE tabla = 'dueno' AND registro_id = $1 AND accion = 'U'`,
      [dueno.id],
    );
    expect(rows).toEqual([{ usuario_id: sec.id, antes: '3001234567', despues: '3109876543' }]);
  });

  it('el número de cuenta sale enmascarado salvo para ADM y SEC', async () => {
    const dueno = (await crearDueno(adm)).body as DuenoRespuesta;
    expect(dueno.numero_cuenta).toBe('0123456789');
    const jp = await conSesion(e, 'jefe_playa');
    const r = await e.http().get(`/api/v1/duenos/${dueno.id}`).set(jp.auth);
    expect(r.body.numero_cuenta).toBe('••••6789');
  });

  it('busca por nombre o documento y pagina', async () => {
    await crearDueno(adm, { nombre_completo: 'Zacarías Buscable', numero_documento: '99887766' });
    const porNombre = await e.http().get('/api/v1/duenos?busqueda=zacar&tamano=10').set(sec.auth);
    expect(Paginado(DuenoRespuesta).parse(porNombre.body)).toMatchObject({ total: 1, tamano: 10 });
    const porDocumento = await e.http().get('/api/v1/duenos?busqueda=99887766').set(sec.auth);
    expect(porDocumento.body.datos[0].nombre_completo).toBe('Zacarías Buscable');
    expect((await e.http().get('/api/v1/duenos?tamano=7').set(sec.auth)).status).toBe(400);
  });
});

describe('motos (RF-002, RF-003)', () => {
  it('normaliza el nombre y rechaza «Miss  Nataly II» si ya existe «MISS NATALY II»', async () => {
    const dueno = (await crearDueno(adm)).body as DuenoRespuesta;
    const primera = await crearMoto(adm, dueno.id, { nombre: 'Miss Nataly II', codigo: 'mn2' });
    expect(primera.status).toBe(201);
    expect(MotoRespuesta.parse(primera.body)).toMatchObject({
      nombre: 'MISS NATALY II',
      codigo: 'MN2',
    });
    const r = await crearMoto(adm, dueno.id, { nombre: 'Miss  Nataly II' });
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('MOTO_DUPLICADA');
  });

  it('exige un dueño activo, tanque > 0 y año entre 1990 y el siguiente', async () => {
    const dueno = (await crearDueno(adm)).body as DuenoRespuesta;
    await e.db.query('UPDATE alquiler.dueno SET activo = false WHERE id = $1', [dueno.id]);
    expect((await crearMoto(adm, dueno.id)).body.codigo).toBe('DUENO_INACTIVO');
    const otro = (await crearDueno(adm)).body as DuenoRespuesta;
    const r = await crearMoto(adm, otro.id, {
      capacidad_tanque_gal: '0',
      anio: new Date().getFullYear() + 2,
    });
    expect(r.status).toBe(400);
    expect(r.body.detalles.map((d: { campo: string }) => d.campo).sort()).toEqual([
      'anio',
      'capacidad_tanque_gal',
    ]);
  });

  it('no se inactiva una moto en el agua hasta registrar la llegada', async () => {
    const dueno = (await crearDueno(adm)).body as DuenoRespuesta;
    const moto = (await crearMoto(adm, dueno.id)).body as MotoRespuesta;
    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por)
       VALUES ('2031-03-03', '{}', $1) RETURNING id`,
      [adm.id],
    );
    await e.db.query(
      `INSERT INTO alquiler.jornada_moto (jornada_id, moto_id, gasolina_inicial_pct, estado)
       VALUES ($1, $2, 100, 'en_agua')`,
      [rows[0]!.id, moto.id],
    );
    const lista = await e.http().get(`/api/v1/motos?busqueda=${moto.codigo}`).set(sec.auth);
    expect(lista.body.datos[0].estado_jornada).toBe('en_agua');

    const r = await e.http().post(`/api/v1/motos/${moto.id}/inactivar`).set(sec.auth).send({});
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('MOTO_EN_AGUA');

    await e.db.query(`UPDATE alquiler.jornada_moto SET estado = 'disponible' WHERE moto_id = $1`, [
      moto.id,
    ]);
    const ok = await e.http().post(`/api/v1/motos/${moto.id}/inactivar`).set(sec.auth).send({});
    expect(ok.status).toBe(200);
    expect(ok.body.activo).toBe(false);
  });

  it('exporta el listado a Excel respetando los filtros', async () => {
    const r = await e
      .http()
      .get('/api/v1/motos?formato=xlsx&busqueda=MISS')
      .set(sec.auth)
      .buffer(true)
      .parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      });
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('spreadsheetml');
    const { Workbook } = (await import('exceljs')).default;
    const libro = new Workbook();
    await libro.xlsx.load(r.body as never);
    const hoja = libro.worksheets[0]!;
    expect(hoja.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(hoja.rowCount).toBe(2);
    expect(hoja.getRow(2).getCell(2).value).toBe('MISS NATALY II');
    const { rows } = await e.db.query(
      `SELECT detalle FROM auditoria.evento_seguridad WHERE tipo = 'exportacion' AND usuario_id = $1`,
      [sec.id],
    );
    expect(rows[0].detalle).toMatchObject({ listado: 'motos', filas: 1 });
  });
});

describe('personal (RF-004)', () => {
  const crearEmpleado = (extra: Record<string, unknown> = {}) =>
    e
      .http()
      .post('/api/v1/empleados')
      .set(adm.auth)
      .send({
        nombre_completo: 'Empleado de Prueba',
        tipo_documento: 'CC',
        numero_documento: `55${sufijo()}11`,
        cargo: 'motorista',
        ...extra,
      });

  it('un motorista sin usuario se registra; vincularle un usuario «vendedor» se rechaza', async () => {
    const creado = await crearEmpleado();
    expect(creado.status).toBe(201);
    const empleado = EmpleadoRespuesta.parse(creado.body);
    expect(empleado.usuario_id).toBeNull();

    const vendedor = await crearUsuario(e.db, 'administrador');
    await e.db.query(`UPDATE alquiler.usuario SET rol = 'vendedor' WHERE id = $1`, [vendedor.id]);
    const r = await e
      .http()
      .patch(`/api/v1/empleados/${empleado.id}`)
      .set(adm.auth)
      .send({ usuario_id: vendedor.id });
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('ROL_NO_COINCIDE');
  });

  it('rechaza un documento repetido y no inactiva a quien está en una jornada abierta', async () => {
    const empleado = (await crearEmpleado({ numero_documento: '77665544' }))
      .body as EmpleadoRespuesta;
    expect((await crearEmpleado({ numero_documento: '77665544' })).body.codigo).toBe(
      'DOCUMENTO_DUPLICADO',
    );
    const dueno = (await crearDueno(adm)).body as DuenoRespuesta;
    const moto = (await crearMoto(adm, dueno.id)).body as MotoRespuesta;
    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por)
       VALUES ('2031-04-04', '{}', $1) RETURNING id`,
      [adm.id],
    );
    await e.db.query(
      `INSERT INTO alquiler.jornada_moto (jornada_id, moto_id, gasolina_inicial_pct, motorista_id)
       VALUES ($1, $2, 100, $3)`,
      [rows[0]!.id, moto.id, empleado.id],
    );
    const r = await e
      .http()
      .post(`/api/v1/empleados/${empleado.id}/inactivar`)
      .set(sec.auth)
      .send({});
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('EMPLEADO_EN_JORNADA');
  });

  it('el jefe de playa lee el personal con la cuenta enmascarada', async () => {
    const empleado = (
      await crearEmpleado({ banco: 'Nequi', tipo_cuenta: 'billetera', numero_cuenta: '3001112233' })
    ).body as EmpleadoRespuesta;
    const jp = await conSesion(e, 'jefe_playa');
    const r = await e.http().get(`/api/v1/empleados/${empleado.id}`).set(jp.auth);
    expect(r.status).toBe(200);
    expect(r.body.numero_cuenta).toBe('••••2233');
  });
});
