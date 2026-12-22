# Contrato: eventos en tiempo real (Socket.IO)

**Funcionalidad**: `001-gestion-alquiler-motos` | **Fecha**: 2026-12-07 | **Origen**: SRS 9.3, 7.7, RNF-02

## 1. Conexión

- Ruta `/socket.io` en el mismo origen que la PWA; transporte WebSocket con *fallback* a *long polling*.
- Autenticación en el *handshake*: `auth: { token: "<token de acceso>" }`. Si el token vence, el servidor desconecta con `motivo: "token_vencido"` y el cliente renueva y reconecta.
- Al conectar o reconectar, el cliente **siempre** pide `GET /api/v1/jornadas/actual/estado` y reemplaza su estado; no depende de eventos perdidos.
- Los eventos se emiten **después del `COMMIT`** de la transacción que los origina.
- Todo evento lleva `{ "evento_id": "…", "emitido_en": "ISO 8601", "jornada_id": "…" }` además de su carga útil. Los montos van como texto decimal.

## 2. Salas

| Sala | Quién entra | Qué recibe |
|---|---|---|
| `jornada:{id}` | ADM, SEC, JP, PLA, MOT, VEN | Eventos de la jornada |
| `usuario:{id}` | Cada usuario | Notificaciones personales |
| `rol:{rol}` | Cada usuario según su rol | Notificaciones por rol |
| `dueno:{id}` | DUE | Solo eventos de sus motos (`jornada.estado` al cerrar, `liquidacion.preliminar` filtrada si `dueno.ve_preliminar`) |

El servidor decide las salas a partir del token; el cliente no puede unirse a una sala por su cuenta.

## 3. Eventos

| Evento | Carga útil | Emisor | Quién lo usa |
|---|---|---|---|
| `jornada.estado` | `{id, estado, version, version_liquidacion}` | Apertura, inicio de cierre, firmas, devolución, aprobación, reapertura | Todas las vistas |
| `moto.estado` | `{moto_id, estado, gasolina_inicial_pct, ultimo_tanqueo_gal, motorista: {id, nombre} | null, servicio_actual_id}` (`motorista`: quien atiende el alquiler en curso) | Cambios de `jornada_moto` | M-02, O-03, O-02 |
| `servicio.creado` / `servicio.actualizado` | `{id, version, moto_id, estado, plan: {minutos, valor}, minutos_contratados, salida_en, llegada_en, minutos_exceso, valor_total, pagado, saldo, con_novedad}` | Venta, pago, salida, llegada, corrección, anulación | M-02, M-06, O-03, O-04 |
| `cronometro.alerta` | `{servicio_id, moto_id, tipo: "por_vencer" | "vencido", minutos_restantes, minutos_exceso}` | Planificador (cada 15 s; `vencido` como máximo una vez por minuto) | PLA, JP, MOT asignado, ADM |
| `caja.actualizada` | `{medios: [{medio_pago_id, esperado}], total_esperado}` | Pagos, gastos, compras, dron, arqueo | O-09, O-02 |
| `liquidacion.preliminar` | `{version: 0, por_moto: [{moto_id, valor_venta, ingreso_dueno, motorista}], totales}` | Cualquier cambio que afecte el cálculo, con *debounce* de 2 s | O-11, M-11, D-02 |
| `novedad.creada` / `novedad.resuelta` | `{id, tipo, moto_id, servicio_id, estado, valor_ajuste}` | Novedades | JP, ADM, O-07 |
| `notificacion.nueva` | `{id, tipo, titulo, cuerpo, enlace}` | Centro de notificaciones | Campana |
| `dispositivo.estado` | `{dispositivo_id, nombre, pendientes, ultimo_latido}` | Latidos | O-10, O-03 (banner si > 15 min con pendientes) |

## 4. Garantías y pruebas

- **Latencia**: un cambio de estado llega a todos los clientes conectados en ≤ 2 s p95 (RNF-02). Se mide con k6 y con una prueba de Playwright de dos navegadores (RF-015, RF-046, RF-047).
- **Orden**: dentro de una misma entidad, `version` crece de forma monótona; el cliente descarta un evento con `version` menor o igual a la que ya tiene.
- **Alcance**: un usuario nunca recibe datos que la API no le daría (CP-16); los motoristas reciben las alertas de todos los servicios de la jornada pero «Mi día» solo con sus datos.
