# Fase 1: Modelo de datos

**Funcionalidad**: `001-gestion-alquiler-motos` | **Fecha**: 2026-12-07 | **Plan**: [plan.md](plan.md)

**Base**: el DDL completo está en el SRS v1.3, sección 6.3 (tablas), 6.4 (triggers) y 6.5 (índices, vistas, roles y datos iniciales). Este documento **no lo copia**: resume las entidades, sus relaciones, validaciones y ciclos de vida, y fija los ajustes que la primera migración agrega al DDL ([research.md](research.md), R-24).

## 1. Convenciones

- Esquemas `alquiler` (negocio) y `auditoria` (bitácoras de solo inserción). Extensiones `citext` y `btree_gist`.
- Fechas y horas en `TIMESTAMPTZ` (UTC); la jornada se identifica por su fecha local de `America/Bogota`.
- Montos en el dominio `monto` (`NUMERIC(14,2)`, ≥ 0) o `monto_signo` (puede ser negativo: base de cálculo, ingreso del dueño, diferencias); porcentajes en `porcentaje` (0 a 100).
- Identificadores `UUID`. Los registros que se crean en playa (servicio, pago, tanqueo, gasto, novedad) usan el **UUID v7 generado por el dispositivo**, que también es la clave de idempotencia. Los catálogos pequeños usan identidades `SMALLINT` o `INTEGER`.
- **Nada se borra físicamente** en las tablas de negocio: se anula con motivo (≥ 15 caracteres), usuario, autorizador y fecha (RN-18). El trigger de bloqueo rechaza `DELETE` (P0002).
- Toda tabla de negocio tiene auditoría por trigger (`auditoria.fn_auditar`) con usuario, dispositivo, IP, motivo y valores antes y después, tomados del contexto que fija la API en cada transacción (R-10).

## 2. Ajustes al DDL del SRS (primera migración)

| Id | Cambio | Motivo |
|---|---|---|
| D-1 | `ALTER TABLE jornada ADD COLUMN version INTEGER NOT NULL DEFAULT 1` | Control optimista en la jornada (RNF-06). |
| D-3 | Agregar `firma_jornada` a la lista del trigger `fn_bloquear_jornada_cerrada`; trigger nuevo en `novedad_archivo` que lee la jornada de la novedad. | RF-044: una jornada cerrada no acepta firmas ni fotos de novedades. |
| D-9 | `CREATE TYPE origen_hora AS ENUM ('servidor','dispositivo','revision')`; `servicio.salida_origen` y `servicio.llegada_origen` de ese tipo, nulos mientras no haya salida o llegada. | RNF-23: marcar la hora del dispositivo y las que van a revisión. |
| D-12 | `parametro.clave` con `CHECK (clave ~ '^[a-z_]+\.[a-z0-9_]+$')`, que admite dígitos después del punto. | El patrón del SRS (`^[a-z_]+\.[a-z_]+$`) rechaza `tarifa.repite_bloque_60`, uno de los 18 parámetros que el propio SRS siembra (encontrado al aplicar T020). |
| D-13 | `sesion.familia_id UUID NOT NULL DEFAULT gen_random_uuid()` y `sesion.reemplazada_en TIMESTAMPTZ`, con índice parcial por familia vigente (migración `20261207000700`). | R-08 y CP-21 piden tokens de renovación rotativos que, si se reutiliza uno ya rotado, revoquen toda la familia; el DDL no permite saber qué tokens vienen del mismo ingreso ni cuáles ya se rotaron. |
| D-14 | `archivo.confirmado_en TIMESTAMPTZ DEFAULT now()` (migración `20261207000800`): la solicitud de carga lo inserta en `NULL` (pendiente) y la confirmación lo fija tras verificar tamaño, SHA-256 y *magic bytes*. Los archivos que crea el Sistema (PDF) quedan confirmados al insertarse. | SRS 9.1 pide crear el archivo «en estado pendiente» al solicitar la carga, pero la tabla no tiene estado y `app_runtime` no puede borrar filas. Un archivo pendiente no se puede leer ni vincular. |
| D-2 | Transición `liquidado → finalizado` en la reapertura (evento del Sistema), confirmada el 7-dic-2026 y anotada en RN-16 del SRS v1.3. No cambia el DDL; la reapertura cambia primero `jornada.estado` y después las firmas, las liquidaciones y los servicios (SRS 6.4). | RF-038, RN-16. |
| D-11 | Migración `20261216000300`, junto con las notificaciones *push*: `CREATE TABLE suscripcion_push (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id UUID NOT NULL REFERENCES usuario(id), dispositivo_id UUID NULL REFERENCES dispositivo(id), endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, activa BOOLEAN NOT NULL DEFAULT true, creada_en TIMESTAMPTZ NOT NULL DEFAULT now(), ultimo_envio_en TIMESTAMPTZ NULL)`, con el trigger `fn_auditar`. | SRS 9.5: Web Push opcional por usuario para JP y PLA (prioridad Media, candidata a la garantía). |

Los motivos de RF-017 (salida con saldo) y RF-022 (corrección de horas) se guardan en la auditoría (D-7). La huella SHA-256 de firmas y liquidaciones se calcula sobre JSON canónico RFC 8785 (D-5).

## 3. Entidades

### 3.1 Personas y acceso

| Entidad | Representa | Campos clave | Relaciones | Validaciones (origen) |
|---|---|---|---|---|
| `usuario` | Cuenta de acceso con **un** rol | `usuario` (citext, único), `rol`, `password_hash`, `pin_hash`, `debe_cambiar_clave`, `intentos_fallidos`, `bloqueado_hasta`, `activo` | 0..1 con `dueno` o `empleado`; 1..N `sesion` | Usuario de 3 a 40 caracteres `[A-Za-z0-9._]`; al menos un ADM activo; rol DUE vinculado a un dueño; contraseña ≥ 10 y fuera de las 10.000 más comunes; PIN no trivial (RF-057 a RF-059). |
| `dueno` | Propietario y beneficiario | `nombre_completo`, `tipo_documento` (CC, CE, NIT, PP), `numero_documento`, `telefono`, `banco`, `tipo_cuenta`, `numero_cuenta` | 1..N `moto` | Documento único por tipo; si hay banco, hay número de cuenta; no se inactiva con motos activas (RF-001). |
| `empleado` | Jefe de playa, planillero(a), motorista o vendedor | `cargo`, documento, cuenta bancaria, `usuario_id` | Asignado en `jornada_motorista`, `jornada`, `servicio` | Documento único; rol del usuario igual al cargo; no se inactiva si está asignado a una jornada abierta (RF-004). |
| `sesion` | Token de renovación (hash) | `refresh_hash`, `expira_en`, `revocada_en`, `dispositivo_id` | N..1 `usuario` | 12 h playa, 8 h oficina, 30 días dueños; revocación en cascada por reutilización (RF-058, CP-21). |
| `dispositivo` | PWA instalada | `id` (UUID del dispositivo), `nombre`, `ultimo_latido`, `pendientes`, `pendientes_desde` | 1..N `operacion_sync` | Latido cada 30 s en línea (RF-063). |

### 3.2 Flota y configuración

| Entidad | Representa | Campos clave | Validaciones (origen) |
|---|---|---|---|
| `moto` | Catálogo canónico de la flota | `nombre` (citext, único, mayúsculas y espacios simples), `codigo`, `dueno_id`, `capacidad_tanque_gal`, `horometro`, `porcentaje_empresa` (nulo = global) | Nombre canónico por `CHECK`; código de 2 a 10 caracteres; dueño activo; capacidad > 0 (RF-002). |
| `medio_pago` | Efectivo, Davivienda, Nequi, Daviplata, Bancolombia, Datáfono | `es_efectivo`, `requiere_referencia`, `requiere_soporte_cierre`, `orden`, `activo` | Solo se inactiva si tiene movimientos (RF-056). |
| `tipo_gasto` | Almuerzo, otros de playa, insumos, otro egreso | `columna_liquidacion` (`almuerzo`, `otros_playa` o nulo) | El gasto exige moto si el tipo entra en la liquidación (trigger, RF-026). |
| `tipo_novedad` | Daño, incidente, exceso, devolución, descuadre, otro | `requiere_foto`, `permite_ajuste_valor` | RF-028. |
| `motivo_cambio_moto` | Razones para cambiar la moto en el agua (iniciales: FALLA MECÁNICA y OTRA) | `nombre`, `a_mantenimiento`, `activo` | Editable en O-16 (RF-056, RF-072). |
| `servicio_cambio_moto` | Cambio de moto de un servicio en el agua | `moto_anterior_id`, `moto_nueva_id`, `motivo_id`, `nota`, `cambiado_en` | Solo se inserta; `servicio.moto_id` pasa a la moto nueva y con ella va la venta (RF-072). |
| `parametro` | Regla de cálculo con vigencia | `clave` (`grupo.nombre`), `valor` (JSONB), `vigente_desde`, `vigente_hasta` (exclusiva) | Sin solapes por clave (exclusión); no puede empezar en una fecha con jornada abierta (RF-054, RN-21). |
| `plan_tarifa` | Bloque de tiempo y valor | `minutos` (1 a 480), `valor`, vigencia, `activo` | Sin dos planes activos con los mismos minutos en la misma fecha; un cambio de valor crea una vigencia nueva (RF-053). |
| `tramo_pago_planillera` | Tabla de pago por minutos | `minutos_desde`, `minutos_hasta`, `valor`, vigencia | Contiguos, sin huecos ni solapes, el primero desde 1 (RF-055). Se aplica al total del día (`planillera.base`). La hora adicional es el parámetro `planillera.valor_hora_adicional`. |

### 3.3 Jornada y operación

| Entidad | Representa | Campos clave | Relaciones | Validaciones (origen) |
|---|---|---|---|---|
| `jornada` | Día de operación | `fecha` (única), `estado`, `planillero_id`, `parametros_snapshot`, `precio_real_galon`, `precio_real_motivo`, `version_liquidacion`, `version` (D-1), `apertura_forzada_motivo` | 1..N de todo lo transaccional; 1..1 `cierre_caja` | Una por fecha; la anterior debe estar cerrada salvo apertura forzada con motivo; `cerrada_en` si y solo si está cerrada (RF-006). |
| `jornada_moto` | Moto habilitada en la jornada | `estado`, `gasolina_inicial_pct` (0 a 100), `observacion`; `planillera_ajuste` y `almuerzo_ajuste` (reparto a mano, RF-076; nulo = el propuesto); `motorista_id` solo en jornadas anteriores a la rotación | Única por jornada y moto | Observación obligatoria en mantenimiento o fuera de servicio; no cambia a esos estados con la moto en el agua (RF-003, RF-007). |
| `servicio` | Alquiler: transacción central | `plan_tarifa_id`, `minutos_adicionales`, `minutos_contratados`, `valor_plan`, `valor_minuto`, `valor_adicional`, `motorista_id`, `vendedor_id`, cliente (opcional), `personas` (1 a 3), `estado`, `salida_en`, `llegada_en`, `salida_origen` y `llegada_origen` (D-9), `minutos_reales`, `minutos_exceso`, `valor_exceso`, `valor_ajuste`, `valor_total` (generado), `version` | N..1 jornada, moto, plan, motorista; 0..1 vendedor; 1..N `pago`, `novedad` | Valores del plan y del minuto copiados al vender; `valor_exceso = minutos_exceso × valor_minuto`; total ≥ 0; llegada posterior a la salida; un solo servicio `en_agua` por moto (índice único parcial); anulación completa con motivo (RF-010 a RF-022). |
| `pago` | Cobro por medio de pago | `servicio_id` o `registro_dron_id` (exactamente uno), `concepto` (`plan`, `exceso`, `ajuste`, `dron`), `medio_pago_id`, `valor` (> 0), `referencia`, `comprobante_id` | N..1 servicio o registro del dron | Referencia de 4 a 60 caracteres en medios que la exigen, única por medio salvo anulados; la suma no supera el saldo; sin pagos en jornadas cerradas ni servicios anulados (RF-012). Sin pagos negativos (D-4). |
| `registro_dron` | Producción del dron | `operador_nombre`, `valor_producido`, `pct_empresa`, `valor_empresa` y `valor_operador` (generados), `recaudo_en_caja` | 1..N `pago` | Si el recaudo va a la caja, la suma de pagos iguala lo producido (RF-030, RN-10). |
| `tanqueo` | Gasolina cargada a una moto | `galones` (2 decimales), `precio_galon` (fijo del snapshot), `valor` (generado, redondeado a peso), `recibo_id`, `aprobado_por` | N..1 moto | Galones > 0 y ≤ capacidad del tanque (trigger); no con la moto en el agua; aprobación del JP para los registrados por otros (RF-023). |
| `compra_gasolina` | Compra del día | `galones`, `valor`, `proveedor`, `medio_pago_id` (nulo = no sale de la caja), `soporte_id` | N..1 jornada | Si tiene medio de pago, es egreso de caja (RF-024). |
| `gasto` | Gasto de playa o egreso | `tipo_gasto_id`, `moto_id`, `valor`, `descripcion` (3 a 200), `medio_pago_id`, `soporte_id` | N..1 jornada, tipo, moto | RF-026. |
| `novedad` | Hecho que afecta un servicio o la jornada | `tipo_novedad_id`, `moto_id`, `servicio_id`, `medio_pago_id` (descuadres), responsable, `descripcion` (10 a 1.000), `valor_ajuste`, `estado` | N..M `archivo` por `novedad_archivo` (hasta 5 fotos) | Foto obligatoria en daño e incidente; ajuste solo en tipos que lo admiten y solo lo aprueba ADM; quien resuelve no es quien reportó (RF-028, RF-029). |

### 3.4 Caja, cierre y liquidación

| Entidad | Representa | Campos clave | Validaciones (origen) |
|---|---|---|---|
| `cierre_caja` | Arqueo de la jornada (uno por jornada) | Totales vendido, dron, egresos, esperado, contado, `diferencia_total` (generada) | RF-039, RF-040. |
| `cierre_caja_medio` | Fila del arqueo por medio | `valor_esperado`, `valor_contado`, `diferencia` (generada), `soporte_id`, `novedad_id` | Todo medio con movimiento tiene contado; soporte obligatorio para el datáfono con movimiento; novedad de descuadre si \|diferencia\| > `caja.tolerancia` (RF-040, RF-041). |
| `firma_jornada` | Firma de una etapa del cierre | `version_liquidacion`, `etapa` (`revision_jefe`, `conciliacion`, `aprobacion`), `usuario_id`, `hash_resumen`, `vigente`, `invalidada_motivo` | Una firma vigente por jornada, versión y etapa; orden obligatorio; una persona no firma dos etapas salvo la excepción marcada del ADM (RF-043). |
| `liquidacion_moto` | Liquidación definitiva por moto y versión | Minutos, venta, `pct_empresa`, empresa, neto, galones, gasolina, otros, planillera, almuerzo, base, motorista, mantenimiento, motorista neto, dueño, `parametros`, `hash_calculo` | `CHECK` de neto, base, dueño, motorista neto e **identidad RN-09**; inmutable salvo `vigente` (trigger); una vigente por jornada y moto (RF-033). |
| `liquidacion_beneficiario` | Línea a pagar por beneficiario y versión | `tipo` (`empresa`, `diferencia_gasolina`, `costos_operacion`, `dueno`, `motorista`, `planillero`, `operador_dron`, `fondo_mantenimiento`, `ahorro_motorista`), referencia al beneficiario según el tipo, `valor`, `delta_version_anterior`, `estado_transferencia`, datos de la transferencia | Coherencia tipo ↔ referencia por `CHECK`; «transferido» exige referencia, fecha y valor > 0; «retenido» exige motivo; solo cambian los datos de transferencia (trigger). La suma de las líneas es el total vendido más lo producido por el dron (RN-23). |
| `jornada_motorista` | Motorista de la lista del día y su fila en la tabla de la planilla | `en_turno` (entra en el reparto de la bolsa, RN-11), `ahorro_voluntario` (pesos enteros ≥ 0; con retención, no mayor que el pago neto del día, P-N), `firmado_en`, `firmado_por`, `hash_firma` | Única por jornada y motorista; la firma se invalida (campos en nulo) si cambian la comisión o el ahorro (RF-064, RF-065, RN-24). |
| `jornada_reapertura` | Reapertura auditada | `version_anterior`, `motivo` (≥ 30), `autorizado_por` | Requiere contraseña del ADM; máximo `reapertura.dias_maximos` días (RF-038). |

### 3.5 Soporte

| Entidad | Representa | Notas |
|---|---|---|
| `archivo` | Metadatos de fotos, soportes y PDF | `clave_objeto` en el *bucket* privado, MIME permitido, ≤ 10 MB, SHA-256. Los PDF del cierre y por dueño no se regeneran. |
| `dispositivo_confirmacion` | Pendientes de un dispositivo aceptados para cerrar | Única por jornada y dispositivo; `pendientes`, `motivo`, quién y cuándo. Si los pendientes aumentan, deja de valer (RF-042). |
| `notificacion_lectura` | Quién leyó una notificación dirigida a un rol | Única por notificación y usuario. `notificacion.leida_en` queda para las de un solo usuario (RF-052). |
| `trabajo_reporte` | Reporte por rango que se prepara en segundo plano | `estado` (`en_cola`, `en_proceso`, `listo`, `fallido`), la solicitud y la clave del archivo en el almacenamiento privado; solo lo consulta quien lo pidió (RNF-04). |
| `operacion_sync` | Registro de cada operación recibida | El `id` es la clave de idempotencia del dispositivo; `resultado` (`aplicada`, `duplicada`, `conflicto`, `rechazada`); `detalle` con el error o el conflicto. |
| `notificacion` | Centro de notificaciones | Destino por usuario o por rol; `leida_en`. |
| `suscripcion_push` | Suscripción Web Push de un navegador (D-11) | Una por `endpoint`; se desactiva si el servicio de *push* responde 404 o 410. Solo JP y PLA, opcional por usuario. |
| `auditoria.registro` | Bitácora de cambios | Solo inserción; el rol `app_runtime` no puede modificarla ni borrarla. Retención ≥ 5 años. |
| `auditoria.evento_seguridad` | Ingresos, fallos, bloqueos, 403, exportaciones, cambios de rol | Solo inserción. |

### 3.6 Relaciones principales

```
dueno 1──N moto                       usuario 0..1──1 dueno | empleado
jornada 1──N jornada_moto N──1 moto ; jornada 1──N jornada_motorista N──1 empleado (motorista)
jornada 1──N servicio N──1 moto, plan_tarifa, empleado (motorista, opcional), empleado (vendedor, opcional)
servicio 1──N pago N──1 medio_pago ;  registro_dron 1──N pago
jornada 1──N tanqueo, compra_gasolina, gasto, novedad, registro_dron
novedad N──M archivo (novedad_archivo)
jornada 1──1 cierre_caja 1──N cierre_caja_medio
jornada 1──N firma_jornada, liquidacion_moto, liquidacion_beneficiario, jornada_motorista, jornada_reapertura
dispositivo 1──N operacion_sync ;  usuario 1──N sesion
```

## 4. Ciclos de vida

### 4.1 Servicio (RN-16, SRS v1.3)

```
          crear                   pago deja saldo 0            marcar salida
   ──▶ vendido ───────────────────────────▶ pagado ──────────────────────▶ en_agua
          ▲   cambio de plan con mayor valor │                                │ marcar llegada
          └──────────────────────────────────┘                                ▼
   vendido | pagado | finalizado ──anular (ADM o su autorización)──▶ anulado   finalizado
                                                                              │ aprobación del cierre
                                                                              ▼
                                               reapertura (RF-038) ◀── liquidado
```

- Un servicio `en_agua` no se anula: primero se registra la llegada.
- «Con novedad» es una insignia, no un estado.
- Anular un pago devuelve el servicio a `vendido` si queda saldo y no ha salido; si ya salió, conserva su estado con saldo pendiente (RN-18).

### 4.2 Jornada (RN-17)

```
abierta ──iniciar cierre (RF-042)──▶ en_cierre ──firma JP──▶ revisada ──firma SEC──▶ conciliada ──aprobación ADM──▶ cerrada
   ▲                                     ▲   ◀──devolver con motivo o cambio de datos──┘              │
   └──devolver a operación (ADM)─────────┘                                                            │
                                         ◀──────────────reapertura auditada (RF-038)──────────────────┘
```

- Un cambio de datos posterior a una firma invalida esa firma y las siguientes y devuelve la jornada a `en_cierre` (RF-043).
- Con la jornada `cerrada`, los triggers rechazan cualquier cambio en las tablas transaccionales (P0001).

### 4.3 Moto en la jornada

`disponible ⇄ tanqueando` (mientras el formulario de tanqueo está abierto), `disponible → en_agua → disponible` (salida y llegada, las asigna el Sistema), `disponible ⇄ mantenimiento | fuera_servicio` (con observación; no desde `en_agua`).

### 4.4 Otros

- **Novedad**: `reportada → aprobada | rechazada`. No se cierra la caja con novedades `reportada`.
- **Firma**: `vigente → invalidada` (por cambio de datos, devolución o reapertura).
- **Línea de beneficiario**: `pendiente → transferido | retenido`; `no_aplica` para las líneas de la empresa. Las líneas de una versión anterior quedan `vigente = false` y la nueva versión lleva el delta (RN-19).
- **Operación de sincronización**: `aplicada | duplicada` (se borran de la cola del dispositivo), `conflicto | rechazada` (se conservan para resolverlas en M-10).

## 5. Datos calculados y dónde viven

| Dato | Se calcula en | Se guarda en |
|---|---|---|
| Valor contratado (RN-01) | `packages/dominio` al vender (también sin conexión) | `servicio.valor_plan`, `valor_adicional`, `minutos_contratados` |
| Minutos reales y exceso (RN-02) | Motor, al marcar o corregir la llegada | `servicio.minutos_reales`, `minutos_exceso`, `valor_exceso` |
| Valor total y saldo (RN-03, RN-04) | Columna generada y consulta | `servicio.valor_total` (generada); el saldo no se guarda |
| Liquidación preliminar (RN-05 a RN-11, RN-22) | Motor, a pedido y ante cada cambio (*debounce* 2 s) | No se guarda (D-6) |
| Liquidación definitiva y beneficiarios (RN-23) | Motor, en la transacción de aprobación | `liquidacion_moto`, `liquidacion_beneficiario` |
| Esperado de caja (RN-13) | Vista `v_esperado_caja` | Se copia a `cierre_caja_medio.valor_esperado` al guardar el arqueo |
| Diferencia de gasolina (RN-12) | Motor, con `jornada.precio_real_galon` | Línea `diferencia_gasolina`; acumulado en `v_diferencia_gasolina` |
| Fondo de mantenimiento (bolsa común, P-K) | Motor | Línea `fondo_mantenimiento` por moto; saldo único en `v_fondo_mantenimiento` y aporte por moto en `v_fondo_mantenimiento_aportes` |
| Ahorro retenido (P-L) | Motor | Línea `ahorro_motorista` por motorista; saldo en `v_ahorro_motorista` (las entregas de RF-066 se cotizan aparte: si se contratan, se restarán aquí) |
| Resumen final (RN-15) | Consulta del módulo de cierre | Se congela en el PDF del cierre y en el `hash_resumen` de las firmas |

## 6. Snapshot de parámetros de la jornada

Al abrir la jornada se guarda en `jornada.parametros_snapshot` una copia de todo lo vigente en su fecha (RN-21). Estructura (validada con Zod en `packages/contratos`):

```json
{
  "fecha": "2026-12-07",
  "parametros": {
    "empresa.porcentaje": "20", "motorista.porcentaje": "20", "motorista.retiene_ahorro": true, "motorista.reparto": "partes_iguales",
    "mantenimiento.porcentaje": "10",
    "tarifa.valor_minuto": "8000", "tarifa.repite_bloque_60": true,
    "exceso.tolerancia_minutos": 0, "exceso.redondeo": "arriba",
    "gasolina.precio_fijo_galon": "17500",
    "dron.porcentaje_empresa": "20", "dron.recaudo_en_caja": true,
    "planillera.base": "jornada", "planillera.redondeo_hora": "media_hora", "planillera.reparto": "iguales_por_moto", "planillera.reparto_multiplo": "5000", "almuerzo.reparto": "uno_por_moto", "planillera.valor_hora_adicional": "15000",
    "liquidacion.base_negativa": "cargo_dueno", "caja.tolerancia": "0",
    "alerta.minutos_previos": 3, "salida.permite_sin_pago": false,
    "dueno.ve_preliminar": false, "reapertura.dias_maximos": 30
  },
  "planes": [ { "id": 1, "nombre": "15 minutos", "minutos": 15, "valor": "120000" },
              { "id": 2, "nombre": "60 minutos", "minutos": 60, "valor": "400000" } ],
  "tramos_planillera": [ { "desde": 1, "hasta": 180, "valor": "35000" } ],
  "porcentaje_empresa_por_moto": { "<moto_id>": "25" }
}
```

Los montos y porcentajes van como texto decimal (R-05). El porcentaje propio de cada moto se congela también, para que un cambio en el catálogo no altere una jornada abierta.

## 7. Datos iniciales

Los de la sección 6.5 del SRS: seis medios de pago, cuatro tipos de gasto, seis tipos de novedad, los dos planes, el tramo de la planillera, las dos razones de cambio de moto y los diecinueve parámetros (incluido `motorista.retiene_ahorro`, SRS v1.4), con vigencia desde el 7-dic-2026. Las cinco motos y sus dueños, el personal y los usuarios se cargan con los datos reales que entrega el cliente en la semana 1 (S-08); en desarrollo se usan datos ficticios.
