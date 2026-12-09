// T065 · Configuración con vigencia y administración: RF-053 a RF-057 y RN-21.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ParametrosRespuesta, PlanRespuesta, TramosRespuesta } from '@malibu/contratos';
import { SnapshotService } from '../../src/modulos/configuracion/snapshot.service.js';
import {
  cargarSemillas,
  conSesion,
  type Entorno,
  fechaLocal,
  levantarEntorno,
} from '../apoyo/entorno.js';

let e: Entorno;
type Sesion = Awaited<ReturnType<typeof conSesion>>;
let adm: Sesion;

beforeAll(async () => {
  e = await levantarEntorno();
  await cargarSemillas(e);
  adm = await conSesion(e, 'administrador');
}, 180_000);

afterAll(async () => {
  await e?.cerrar();
});

const anioSiguiente = Number(fechaLocal().slice(0, 4)) + 1;

describe('planes de tarifa (RF-053)', () => {
  it('el plan de 60 min a $420.000 desde el 1 de enero conserva $400.000 en diciembre', async () => {
    const r = await e
      .http()
      .post('/api/v1/planes')
      .set(adm.auth)
      .send({
        nombre: '60 minutos',
        minutos: 60,
        valor: '420000',
        vigente_desde: `${anioSiguiente}-01-01`,
      });
    expect(r.status).toBe(201);
    expect(PlanRespuesta.parse(r.body)).toMatchObject({ valor: '420000.00', vigente: false });

    const snapshot = e.app.get(SnapshotService);
    const valor60 = async (fecha: string) =>
      (await snapshot.vigente(fecha)).planes.find((p) => p.minutos === 60)?.valor;
    expect(await valor60(`${anioSiguiente - 1}-12-31`)).toBe('400000.00');
    expect(await valor60(`${anioSiguiente}-01-01`)).toBe('420000.00');

    const lista = await e.http().get('/api/v1/planes').set(adm.auth);
    const de60 = lista.body.filter((p: PlanRespuesta) => p.minutos === 60);
    expect(de60.map((p: PlanRespuesta) => [p.valor, p.vigente_hasta])).toEqual([
      ['420000.00', null],
      ['400000.00', `${anioSiguiente}-01-01`],
    ]);
  });

  it('rechaza minutos fuera de 1 a 480 y valor 0', async () => {
    const r = await e
      .http()
      .post('/api/v1/planes')
      .set(adm.auth)
      .send({ nombre: 'Raro', minutos: 600, valor: '0', vigente_desde: fechaLocal(1) });
    expect(r.status).toBe(400);
    expect(r.body.detalles.map((d: { campo: string }) => d.campo).sort()).toEqual([
      'minutos',
      'valor',
    ]);
  });
});

describe('parámetros con vigencia (RF-054, RN-21)', () => {
  it('con la jornada de hoy abierta, una vigencia de 25 % que empieza hoy se rechaza; mañana sí', async () => {
    await e.db.query(
      `INSERT INTO alquiler.jornada (fecha, parametros_snapshot, abierta_por) VALUES ($1, '{}', $2)`,
      [fechaLocal(), adm.id],
    );
    const crear = (vigente_desde: string) =>
      e
        .http()
        .post('/api/v1/parametros')
        .set(adm.auth)
        .send({ clave: 'empresa.porcentaje', valor: '25', vigente_desde });
    const hoy = await crear(fechaLocal());
    expect(hoy.status).toBe(422);
    expect(hoy.body.codigo).toBe('VIGENCIA_CON_JORNADA');
    expect(hoy.body.mensaje).toMatch(/mañana o después/);

    const manana = await crear(fechaLocal(1));
    expect(manana.status).toBe(201);
    const lista = ParametrosRespuesta.parse(
      (await e.http().get('/api/v1/parametros').set(adm.auth)).body,
    );
    expect(lista.vigentes.find((p) => p.clave === 'empresa.porcentaje')?.valor).toBe('20');
    const historial = lista.historial.filter((p) => p.clave === 'empresa.porcentaje');
    expect(historial.map((p) => [p.valor, p.vigente_desde, p.vigente_hasta])).toEqual([
      ['25', fechaLocal(1), null],
      ['20', '2026-12-07', fechaLocal(1)],
    ]);
  });

  it('valida el valor con la regla de su clave', async () => {
    const enviar = (clave: string, valor: unknown) =>
      e
        .http()
        .post('/api/v1/parametros')
        .set(adm.auth)
        .send({ clave, valor, vigente_desde: fechaLocal(5) });
    expect((await enviar('motorista.porcentaje', '120')).status).toBe(400);
    expect((await enviar('tarifa.valor_minuto', '-1')).status).toBe(400);
    expect((await enviar('motorista.retiene_ahorro', 'si')).status).toBe(400);
    expect((await enviar('no.existe', 1)).status).toBe(400);
    expect((await enviar('motorista.retiene_ahorro', false)).status).toBe(201);
  });

  it('una vigencia en el pasado se rechaza', async () => {
    const r = await e
      .http()
      .post('/api/v1/parametros')
      .set(adm.auth)
      .send({ clave: 'caja.tolerancia', valor: '1000', vigente_desde: fechaLocal(-3) });
    expect(r.status).toBe(422);
  });
});

describe('tramos de la planillera (RF-055)', () => {
  it('rechaza el hueco entre 180 y 200 minutos', async () => {
    const r = await e
      .http()
      .post('/api/v1/tramos-planillera')
      .set(adm.auth)
      .send({
        vigente_desde: fechaLocal(2),
        tramos: [
          { desde: 1, hasta: 180, valor: '35000' },
          { desde: 200, hasta: 240, valor: '50000' },
        ],
      });
    expect(r.status).toBe(400);
    expect(r.body.detalles[0].mensaje).toBe('Hay un hueco de 181 a 199 minutos');
  });

  it('un juego contiguo reemplaza al vigente desde su fecha', async () => {
    const desde = fechaLocal(2);
    const r = await e
      .http()
      .post('/api/v1/tramos-planillera')
      .set(adm.auth)
      .send({
        vigente_desde: desde,
        tramos: [
          { desde: 1, hasta: 180, valor: '40000' },
          { desde: 181, hasta: 240, valor: '55000' },
        ],
      });
    expect(r.status).toBe(201);
    const { juegos } = TramosRespuesta.parse(
      (await e.http().get('/api/v1/tramos-planillera').set(adm.auth)).body,
    );
    expect(juegos.map((j) => [j.vigente_desde, j.vigente_hasta, j.tramos[0]!.valor])).toEqual([
      [desde, null, '40000.00'],
      ['2026-12-07', desde, '35000.00'],
    ]);
  });
});

describe('catálogos simples (RF-056)', () => {
  it('«Davivienda» inactivado deja de ofrecerse pero sigue en el catálogo', async () => {
    const todos = await e.http().get('/api/v1/medios-pago').set(adm.auth);
    const davivienda = todos.body.find((m: { nombre: string }) => m.nombre === 'Davivienda');
    const r = await e
      .http()
      .patch(`/api/v1/medios-pago/${davivienda.id}`)
      .set(adm.auth)
      .send({ activo: false });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ activo: false, requiere_referencia: true });

    const activos = await e.http().get('/api/v1/medios-pago?estado=activos').set(adm.auth);
    expect(activos.body.map((m: { nombre: string }) => m.nombre)).not.toContain('Davivienda');
    const despues = await e.http().get('/api/v1/medios-pago').set(adm.auth);
    expect(despues.body.map((m: { nombre: string }) => m.nombre)).toContain('Davivienda');
  });

  it('crea tipos de gasto y de novedad; el código no se repite', async () => {
    const gasto = await e
      .http()
      .post('/api/v1/tipos-gasto')
      .set(adm.auth)
      .send({ codigo: 'hielo', nombre: 'Hielo', columna_liquidacion: 'otros_playa' });
    expect(gasto.status).toBe(201);
    const repetido = await e
      .http()
      .post('/api/v1/tipos-gasto')
      .set(adm.auth)
      .send({ codigo: 'hielo', nombre: 'Hielo otra vez' });
    expect(repetido.status).toBe(409);
    const novedad = await e
      .http()
      .post('/api/v1/tipos-novedad')
      .set(adm.auth)
      .send({ codigo: 'golpe_casco', nombre: 'Golpe en el casco', requiere_foto: true });
    expect(novedad.body).toMatchObject({ requiere_foto: true, permite_ajuste_valor: false });
  });
});

describe('usuarios (RF-057)', () => {
  it('el único administrador activo no se puede inactivar a sí mismo ni quitarse el rol', async () => {
    const unico = await conSesion(e, 'administrador');
    await e.db.query(
      `UPDATE alquiler.usuario SET activo = false WHERE rol = 'administrador' AND id <> $1`,
      [unico.id],
    );
    const inactivar = await e
      .http()
      .patch(`/api/v1/usuarios/${unico.id}`)
      .set(unico.auth)
      .send({ activo: false });
    expect(inactivar.status).toBe(422);
    expect(inactivar.body.codigo).toBe('ULTIMO_ADMINISTRADOR');
    const cambiarRol = await e
      .http()
      .patch(`/api/v1/usuarios/${unico.id}`)
      .set(unico.auth)
      .send({ rol: 'secretaria' });
    expect(cambiarRol.body.codigo).toBe('ULTIMO_ADMINISTRADOR');
    await e.db.query(`UPDATE alquiler.usuario SET activo = true WHERE rol = 'administrador'`);
  });

  it('crea un usuario con contraseña temporal; el rol dueño exige el vínculo con un dueño', async () => {
    const sinVinculo = await e
      .http()
      .post('/api/v1/usuarios')
      .set(adm.auth)
      .send({ usuario: 'dueno.sin.vinculo', nombre_completo: 'Dueño Suelto', rol: 'dueno' });
    expect(sinVinculo.status).toBe(422);
    expect(sinVinculo.body.codigo).toBe('VINCULO_REQUERIDO');

    const { rows } = await e.db.query<{ id: string }>(
      `INSERT INTO alquiler.dueno (nombre_completo, tipo_documento, numero_documento)
       VALUES ('Dueña Consulta', 'CC', '31313131') RETURNING id`,
    );
    const r = await e.http().post('/api/v1/usuarios').set(adm.auth).send({
      usuario: 'duena.consulta',
      nombre_completo: 'Dueña Consulta',
      rol: 'dueno',
      dueno_id: rows[0]!.id,
    });
    expect(r.status).toBe(201);
    expect(r.body.usuario).toMatchObject({
      rol: 'dueno',
      debe_cambiar_clave: true,
      vinculo: { tipo: 'dueno', id: rows[0]!.id },
    });
    const ingreso = await e
      .http()
      .post('/api/v1/auth/ingresar')
      .send({ usuario: 'duena.consulta', contrasena: r.body.contrasena_temporal });
    expect(ingreso.status).toBe(200);
  });

  it('cambiar el rol queda como evento de seguridad y cierra sus sesiones', async () => {
    const u = await conSesion(e, 'secretaria');
    const r = await e
      .http()
      .patch(`/api/v1/usuarios/${u.id}`)
      .set(adm.auth)
      .send({ rol: 'administrador' });
    expect(r.status).toBe(200);
    const { rows } = await e.db.query(
      `SELECT detalle FROM auditoria.evento_seguridad WHERE tipo = 'cambio_rol' AND usuario_id = $1`,
      [u.id],
    );
    expect(rows[0].detalle).toMatchObject({ antes: 'secretaria', despues: 'administrador' });
    expect((await e.http().get('/api/v1/auth/yo').set(u.auth)).status).toBe(401);
  });
});
