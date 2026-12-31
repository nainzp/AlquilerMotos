# Contrato: API REST

**Funcionalidad**: `001-gestion-alquiler-motos` | **Fecha**: 2026-12-07

Catálogo de endpoints de la API única. Los esquemas exactos (Zod) viven en `packages/contratos`; aquí se fija la forma de cada recurso, quién puede usarlo y de qué requerimiento sale. Los roles siguen la matriz 3.3 del SRS: **ADM** administrador, **SEC** secretaria, **JP** jefe de playa, **PLA** planillero(a), **MOT** motorista, **VEN** vendedor, **DUE** dueño; «(p)» = limitado a lo propio.

## 1. Convenciones (SRS 9.7)

- Prefijo `/api/v1`; recursos en plural y en español; JSON en UTF-8.
- **Montos, galones, precios y porcentajes como texto decimal** (`"400000.00"`); minutos como enteros; horas en ISO 8601 con zona (R-05, R-06).
- Toda respuesta trae la cabecera `X-Servidor-En` (hora del servidor, ISO 8601) para medir el desfase de reloj (R-15).
- **Errores**: `{ "codigo": "JORNADA_CERRADA", "mensaje": "La jornada está cerrada", "detalles": [ { "campo": "...", "mensaje": "..." } ] }` con 400 (formato), 401 (sin sesión o token vencido), 403 (sin permiso o fuera de alcance; se registra en eventos de seguridad), 404, 409 (estado o versión incompatibles) y 422 (regla de negocio).
- Códigos de error estables, entre otros: `JORNADA_CERRADA`, `JORNADA_NO_ABIERTA`, `VERSION_DESACTUALIZADA`, `MOTO_NO_DISPONIBLE`, `SALDO_PENDIENTE`, `REFERENCIA_DUPLICADA`, `CAPACIDAD_TANQUE`, `FOTO_REQUERIDA`, `AUTORIZACION_REQUERIDA`, `FIRMA_FUERA_DE_ORDEN`, `MISMO_FIRMANTE`, `PRECONDICIONES_CIERRE`, `CUENTA_BLOQUEADA`.
- **Paginación**: `?pagina=1&tamano=25` (10, 25 o 50); la respuesta es `{ "datos": [...], "total": 123, "pagina": 1, "tamano": 25 }`.
- **Idempotencia**: las creaciones desde playa llevan `Idempotency-Key` igual al `id` (UUID v7) del recurso; un reenvío devuelve el mismo resultado sin duplicar.
- **Concurrencia**: las modificaciones de `servicio` y `jornada` llevan `"version"` en el cuerpo; si no coincide, 409 `VERSION_DESACTUALIZADA`.
- **Motivo**: las acciones que lo exigen lo llevan en `"motivo"`; la API lo pasa al contexto de auditoría (R-10).
- **Exportación**: los listados aceptan `?formato=xlsx` y respetan los filtros aplicados.

## 2. Autenticación y sesión

| Método y ruta | Roles | Cuerpo → respuesta | Origen |
|---|---|---|---|
| `POST /auth/ingresar` | Público | `{usuario, contrasena, dispositivo_id}` → `{token_acceso, expira_en, usuario: {id, nombre, rol, debe_cambiar_clave}}` + *cookie* de renovación | RF-058 |
| `POST /auth/renovar` | *Cookie* | — → `{token_acceso, expira_en}`; rota la *cookie*; reutilizar una rotada revoca la familia | RF-058, CP-21 |
| `POST /auth/salir` | Todos | Revoca la sesión actual | RF-058 |
| `POST /auth/cambiar-clave` | Todos | `{actual, nueva}` | RF-057 |
| `PUT /auth/pin` | JP, PLA, MOT, VEN | `{contrasena, pin}` | RF-059 |
| `POST /auth/pin/desbloquear` | Dispositivo con sesión de playa | `{usuario, pin}` → `{token_acceso}` del usuario que desbloquea; el cambio de operador se audita | RF-059 |
| `GET /auth/yo` | Todos | Usuario, rol, vínculo (empleado o dueño), permisos efectivos | 3.3 |

## 3. Usuarios, catálogos y configuración

| Método y ruta | Roles | Notas | Origen |
|---|---|---|---|
| `GET/POST /usuarios`, `PATCH /usuarios/{id}` | ADM | Alta con contraseña temporal; al menos un ADM activo | RF-057 |
| `POST /usuarios/{id}/restablecer-clave` · `/cerrar-sesiones` · `/desbloquear` | ADM | Restablecer revoca todas las sesiones | RF-057, RF-061 |
| `GET/POST /duenos`, `PATCH /duenos/{id}`, `POST /duenos/{id}/inactivar` | ADM, SEC (C L A); JP L; DUE L (p) | Cuenta enmascarada salvo ADM y SEC | RF-001, RF-005 |
| `GET/POST /motos`, `PATCH /motos/{id}`, `POST /motos/{id}/inactivar` | ADM, SEC (C L A); demás L; DUE L (p) | Nombre canónico único | RF-002, RF-003, RF-005 |
| `GET/POST /empleados`, `PATCH /empleados/{id}` | ADM, SEC (C L A); JP L | Cargo igual al rol del usuario vinculado | RF-004 |
| `GET/POST/PATCH /medios-pago`, `/tipos-gasto`, `/tipos-novedad`, `/motivos-cambio-moto` | ADM (C L A N); demás L | Solo se inactivan si tienen movimientos | RF-056 |
| `GET /planes`, `POST /planes` (nueva vigencia), `POST /planes/{id}/inactivar` | ADM; PLA y VEN L | Un cambio de valor crea una vigencia nueva | RF-053 |
| `GET /parametros` (vigentes e historial), `POST /parametros` | ADM; SEC y JP L | `{clave, valor, vigente_desde}`; no desde una fecha con jornada abierta | RF-054, RN-21 |
| `GET /tramos-planillera`, `POST /tramos-planillera` (juego completo con vigencia) | ADM | Contiguos desde 1, sin huecos | RF-055 |

## 4. Jornada

| Método y ruta | Roles | Notas | Origen |
|---|---|---|---|
| `POST /jornadas` | JP, ADM | `{motos: [{moto_id, gasolina_inicial_pct}], motoristas: [empleado_id], planillero_id, forzar_motivo?}`; congela el snapshot; solo en línea | RF-006 |
| `GET /jornadas/actual` | Todos menos DUE | Jornada del día o 404 | RF-006 |
| `GET /jornadas/actual/estado` | Todos menos DUE | Estado completo para reconectar: jornada, motos, servicios, snapshot, alertas abiertas, `version` | 9.3 |
| `GET /jornadas` | ADM, SEC | Historial (O-19) | RF-038 |
| `PATCH /jornadas/{id}/motos/{moto_id}` | JP, ADM (SEC estado de catálogo) | `{estado?, observacion?}`; no con la moto en el agua | RF-003 |
| `PUT /jornadas/{id}/motoristas` | JP, ADM | `{version, motoristas: [empleado_id]}`: la lista completa de quienes trabajan hoy. 409 `VERSION_DESACTUALIZADA`; 422 `MOTORISTA_CON_SERVICIOS` al quitar a quien ya atendió, `MOTORISTA_INVALIDO` | RF-007 |
| `PATCH /jornadas/{id}/planillera` | JP, ADM | `{planillero_id}` | RF-007 |
| `GET /jornadas/{id}/gasolina` | ADM, SEC, JP | Galones y valor a precio fijo por moto, precio real sugerido (S-11), costo real y diferencia | RF-025 |
| `PUT /jornadas/{id}/precio-real-galon` | SEC, ADM | `{precio, motivo?}`; motivo obligatorio si difiere del sugerido | RF-025 |
| `POST /jornadas/{id}/reabrir` | ADM | `{motivo (≥ 30), contrasena}`; máximo `reapertura.dias_maximos` días. En una transacción: jornada a `en_cierre`, firmas y liquidación vN no vigentes, servicios `liquidado` a `finalizado` | RF-038, RN-16 |

## 5. Servicios y cobros

| Método y ruta | Roles | Notas | Origen |
|---|---|---|---|
| `POST /servicios` | VEN, PLA, JP, SEC, ADM | `{id, moto_id, plan_tarifa_id, minutos_adicionales, vendedor_id?, cliente_nombre?, cliente_telefono?, personas, contrato?}` (`contrato` obligatorio con `contrato.obligatorio`; 422 `CONTRATO_REQUERIDO`) → servicio `vendido` con valores calculados | RF-010, RF-011 |
| `GET /servicios` | Según matriz; MOT y VEN (p); DUE (p) | Filtros: `jornada_id` o rango (≤ 31 días en pantalla, ≤ 366 al exportar; la exportación exige uno de los dos, 422 `RANGO_REQUERIDO`), moto, estado, motorista, vendedor, medio, `con_novedad`, `con_saldo` | RF-015 |
| `GET /servicios/{id}` | Idem | Detalle con línea de tiempo, pagos, novedades y auditoría del registro | O-05 |
| `PATCH /servicios/{id}` | JP, PLA, SEC, ADM; VEN (p) | Solo en `vendido` o `pagado`: `{version, moto_id?, plan_tarifa_id?, minutos_adicionales?}` | RF-016 |
| `PATCH /servicios/{id}/motorista` | JP, ADM | Después de la salida y con la jornada abierta: `{version, motorista_id}` (`null` = por definir); 422 `MOTORISTA_FUERA_DE_TURNO` | RF-007 |
| `POST /servicios/{id}/ampliacion` | VEN (p), PLA, JP, SEC, ADM | `{version, minutos_adicionales}` = total de adicionales después de ampliar; antes de la llegada | RF-068 |
| `GET /servicios/{id}/contrato` y `/contrato.pdf` | VEN (p), PLA, JP, SEC, ADM | Datos personales y firmas; 404 `SIN_CONTRATO` | RF-067 |
| `GET/PUT /contrato/plantilla` | ADM, SEC, JP / ADM | Texto vigente; `PUT` crea una versión y exige el `id` que se editó (409) | RF-067 |
| `POST /servicios/{id}/salida` | PLA, JP; MOT (p) | `{version, salida_en?, hora_origen, motivo?}`; con saldo, solo JP y ADM si `salida.permite_sin_pago` | RF-017 |
| `POST /servicios/{id}/llegada` | PLA, JP; MOT (p) | `{version, llegada_en?, hora_origen, confirmar_larga?}` → minutos reales, exceso, saldo | RF-020 |
| `PATCH /servicios/{id}/horas` | JP, ADM | `{version, salida_en?, llegada_en?, motivo (≥ 15)}` | RF-022 |
| `POST /servicios/{id}/cambio-moto` | PLA, JP, ADM; MOT (p) | Solo `en_agua`: `{id, version, moto_id, motivo_id, nota?, a_mantenimiento?, cambiado_en?, hora_origen}`; idempotente por `id`; 409 `ESTADO_INVALIDO`, `MOTO_NO_DISPONIBLE`; 422 `MISMA_MOTO`, `MOTIVO_INVALIDO`, `HORA_INVALIDA` | RF-072 |
| `PATCH /servicios/{id}/exceso` | JP, ADM | Solo `finalizado`: `{version, cobrar, motivo (15 a 500)}`; `cobrar: false` descarta el exceso y `true` lo vuelve a cobrar; 422 `SIN_EXCESO` | RF-073 |
| `PATCH /servicios/{id}/moto` | JP, ADM | Solo `finalizado` y con la jornada abierta: `{version, moto_id, motivo (15 a 500)}`; pasa la venta y las novedades a la moto correcta; 409 `ESTADO_INVALIDO`; 422 `MISMA_MOTO`, `MOTO_SIN_JORNADA` | RF-075 |
| `POST /servicios/{id}/devolucion` | ADM, o quien cobra con `autorizacion` de ADM | `{id, valor, medio_pago_id, referencia?, nota (5 a 500), autorizacion?}`; idempotente por `id`; 409 `SIN_SALDO_A_FAVOR`, `DEVOLUCION_CAMBIO` o `JORNADA_CERRADA`. Deja un pago con valor negativo y resuelve las novedades de devolución del servicio | RF-074 |
| `POST /servicios/{id}/anular` | ADM, o cualquiera con `autorizacion` | `{version, motivo (15 a 500), autorizacion?: {usuario, contrasena}}`; anula sus pagos en cascada | RF-014 |
| `POST /pagos` | VEN (p), PLA, JP, SEC, ADM | `{id, servicio_id | registro_dron_id, concepto, medio_pago_id, valor, referencia?, comprobante_id?, recibido?}` → pago y saldo; `cambio` si es efectivo | RF-012, RF-021 |
| `POST /pagos/{id}/anular` | ADM, o cualquiera con `autorizacion` de ADM (3.4-3; SEC no anula por sí sola, SRS v1.3) | `{motivo, autorizacion?}` | RF-014, RN-18 |

## 6. Gasolina, gastos, novedades y dron

| Método y ruta | Roles | Notas | Origen |
|---|---|---|---|
| `POST /tanqueos` | PLA, JP, ADM | `{id, moto_id, galones, recibo_id?}`; precio fijo del snapshot, no editable | RF-023 |
| `GET /tanqueos` · `POST /tanqueos/{id}/aprobar` · `POST /tanqueos/{id}/anular` | Aprobar: JP, ADM (no quien lo registró); anular: ADM, o JP según RN-18 | | RF-023, RN-18 |
| `POST /compras-gasolina`, `GET`, `POST /{id}/anular` | SEC, JP, ADM | `{galones, valor, proveedor?, medio_pago_id?, soporte_id?}` | RF-024 |
| `POST /gastos`, `GET`, `POST /gastos/{id}/anular` | PLA, JP, SEC, ADM | `{id, tipo_gasto_id, moto_id?, valor, descripcion, medio_pago_id?, soporte_id?}` | RF-026 |
| `POST /novedades` | Playa, SEC, ADM | `{id, tipo_novedad_id, moto_id?, servicio_id?, medio_pago_id?, responsable?, descripcion, valor_ajuste?, archivos: [id] (≤ 5)}` | RF-028, RF-041 |
| `GET /novedades` · `POST /novedades/{id}/resolver` | Resolver: JP sin ajuste, ADM con o sin ajuste; nunca quien reportó | `{decision: aprobar | rechazar, comentario}`; 409 `DEVOLUCION_SIN_REGISTRAR` si falta devolver dinero. ADM resuelve sus propias devoluciones | RF-029, RF-074 |
| `POST /novedades/{id}/autorizar` | Quien registra novedades, con `autorizacion: {usuario, contrasena}` de un JP o ADM que no la reportó | Igual que resolver; queda a nombre de quien autoriza; 403 `AUTORIZACION_INVALIDA` | RF-029 |
| `POST /novedades/{id}/avisar` | Quien registra novedades | Avisa en la campana a los JP y ADM que pueden resolverla: `{avisados: [nombre]}`; 409 `AVISO_RECIENTE` (10 min) o `SIN_APROBADOR` | RF-029 |
| `POST /registros-dron`, `GET`, `POST /{id}/anular` | JP, SEC, ADM | `{operador_nombre, descripcion?, valor_producido, pagos: [...]}` | RF-030 |

## 7. Liquidación

| Método y ruta | Roles | Notas | Origen |
|---|---|---|---|
| `GET /jornadas/{id}/liquidacion?version=` | ADM, SEC, JP; MOT, PLA, DUE (p) | Sin `version`: la vigente (preliminar si la jornada no está cerrada). `{tipo: preliminar | definitiva, version, por_moto, motoristas, fondos, beneficiarios, resumen_final, repartos}`; `repartos` trae la planillera y los almuerzos propuestos y vigentes por moto | RF-032, RF-033, RF-036 |
| `PUT /jornadas/{id}/reparto-costos` | ADM, SEC, JP | `{planillera?, almuerzo?}`, cada uno una lista `{moto_id, valor}` en pesos enteros, o `null` para volver al propuesto; 409 `JORNADA_CERRADA`; 422 `REPARTO_INVALIDO` si no suma el total. Un reparto que deja de cuadrar bloquea el cierre con `REPARTO_POR_REVISAR` | RF-076 |
| `GET /yo/mi-dia` | MOT, PLA, VEN | Motorista: servicios que atendió, bolsa del día y su parte, mantenimiento, pago neto, ahorro, firma, transferencia. Planillera: pago por moto. Vendedor: sus ventas | M-11 |
| `PUT /jornadas/{id}/motoristas/{empleado_id}/ahorro` | MOT (el propio), JP, SEC, ADM | `{valor}` en pesos enteros; invalida la firma si cambia | RF-064 |
| `POST /jornadas/{id}/motoristas/{empleado_id}/firma` | MOT (el propio) | `{pin, hash}`; el servidor recalcula la huella y debe coincidir. Con la bolsa común, desde que inicia el cierre (409 `FIRMA_ANTES_DEL_CIERRE`) | RF-065 |
| `POST /beneficiarios/{id}/transferencia` | SEC, ADM | `{referencia, transferido_en, comprobante_id?}`; solo definitivas y valor > 0 | RF-037 |
| `POST /beneficiarios/{id}/retener` | SEC, ADM | `{motivo}` | RF-037, RN-22 |
| `GET /fondos-mantenimiento` | ADM, SEC | Saldo por moto y total de la flota | RF-035 |

## 8. Caja y cierre

| Método y ruta | Roles | Notas | Origen |
|---|---|---|---|
| `GET /jornadas/{id}/caja` | ADM, SEC; JP L | Por medio: ingresos, egresos, esperado, contado, diferencia, soporte, novedad; control de RN-15 | RF-039 |
| `PUT /jornadas/{id}/caja/arqueo` | SEC, ADM | `{medios: [{medio_pago_id, valor_contado, soporte_id?}], observaciones?}` | RF-040, RF-041 |
| `GET /jornadas/{id}/cierre/verificacion` | ADM, SEC, JP | Lista de RF-042: bloqueantes y advertencias (motoristas sin firmar, horas en revisión), con enlaces; estado de sincronización por dispositivo | RF-042, RF-063 |
| `POST /jornadas/{id}/cierre/iniciar` | SEC, ADM | `{version}`; 422 `PRECONDICIONES_CIERRE` con la lista si falla | RF-042, RN-17 |
| `POST /jornadas/{id}/cierre/firmas` | JP (revisión), SEC (conciliación) | `{etapa, credencial: {contrasena} | {pin}, comentario?, hash_resumen}` | RF-043 |
| `POST /jornadas/{id}/cierre/dispositivos/{dispositivo_id}/confirmar` | JP (ADM si no hay otro JP activo) | `{pendientes, motivo}`: cerrar aunque ese dispositivo tenga operaciones sin sincronizar; 409 `PENDIENTES_CAMBIARON` si el número ya es otro | RF-042 |
| `POST /jornadas/{id}/cierre/aprobar` | ADM | `{contrasena, comentario?, hash_resumen}` → transacción `SERIALIZABLE`; responde la versión y los identificadores de los PDF en preparación | RF-033, RF-043, RF-044 |
| `POST /jornadas/{id}/cierre/devolver` | JP, SEC, ADM (a `abierta`: solo ADM) | `{destino: en_cierre | abierta, motivo}` | RN-17 |

## 9. Reportes, tablero y notificaciones

| Método y ruta | Roles | Notas | Origen |
|---|---|---|---|
| `GET /jornadas/{id}/reportes/cierre.pdf` | ADM, SEC, JP | PDF guardado de la versión vigente | RF-045 |
| `GET /jornadas/{id}/reportes/resumen.{pdf|xlsx}` | ADM, SEC, JP | Preliminar con la marca «PRELIMINAR» | RF-049 |
| `GET /jornadas/{id}/reportes/duenos/{dueno_id}.pdf` | ADM, SEC; DUE (p) | | RF-048 |
| `POST /jornadas/{id}/reportes/duenos/{dueno_id}/enlace` | ADM, SEC | Enlace firmado de 7 días para compartir | RF-048, 9.5 |
| `POST /reportes/{tipo}` | ADM, SEC | `{desde, hasta, formato, incluir_preliminar, moto_id?, empleado_id?, tipo_beneficiario?}`, hasta 366 días; `tipo`: `ventas-moto-dia`, `ventas-medio`, `pagos-beneficiario`, `fondo-mantenimiento`, `gasolina-moto`, `diferencia-gasolina`, `motoristas`, `novedades` o `descuadres`. Responde el archivo (200) o, si tarda más de 30 s, un trabajo (202) | RF-050, RNF-04 |
| `GET /reportes/trabajos/{id}` | Quien lo pidió | Estado y enlace de descarga (15 min) | RNF-04 |
| `GET /reportes/exportaciones` | ADM, SEC, JP | Últimas exportaciones del usuario y sus trabajos en segundo plano | O-15 |
| `GET /tablero` | ADM, SEC, JP | KPIs, ventas por moto, medios de pago, motos en el agua, alertas, actividad | RF-046 |
| `GET /notificaciones`, `POST /notificaciones/{id}/leer`, `POST /notificaciones/leer` | Todos | Las del usuario y las de su rol, de los últimos 30 días; cada usuario las lee por separado. Sin `{id}`, marca todas | RF-052 |
| `GET /notificaciones/push` | Todos | `{clave_publica}`, o `null` si el servidor no tiene claves VAPID | SRS 9.5 |
| `POST/DELETE /notificaciones/suscripcion` | JP, PLA | `{endpoint, keys: {p256dh, auth}}`; solo servicios de *push* de los navegadores; 409 `PUSH_NO_CONFIGURADO` sin claves | SRS 9.5 |

## 10. Archivos, sincronización, auditoría, dueño y salud

| Método y ruta | Roles | Notas | Origen |
|---|---|---|---|
| `POST /archivos/solicitud` | Quien puede crear el registro dueño | `{tipo, mime, tamano_bytes, sha256}` → `{archivo_id, url_put, expira_en}` (10 min) | 9.1 |
| `POST /archivos/{id}/confirmar` | Idem | Verifica tamaño, hash y *magic bytes* | 9.1, RNF-15 |
| `GET /archivos/{id}/url` | Quien tiene acceso al registro dueño | `{url_get, expira_en}` (10 min) | 9.1 |
| `POST /sync` | JP, PLA, MOT, VEN | Lote de hasta 50 operaciones; ver [sincronizacion.md](sincronizacion.md) | RF-062 |
| `POST /dispositivos/latido` · `GET /dispositivos` | Playa · JP, ADM | `{dispositivo_id, pendientes, version_app}` cada 30 s | RF-063 |
| `GET /auditoria`, `GET /auditoria/eventos-seguridad` | ADM | Filtros: rango, usuario, tabla, acción, registro; `?formato=xlsx` | RF-060 |
| `GET /dueno/resumen?mes=&moto_id=` | DUE | KPIs del mes y lista por día de sus motos | RF-051, D-01 |
| `GET /dueno/liquidaciones/{jornada_id}` | DUE | Sus motos en esa jornada; la preliminar solo si `dueno.ve_preliminar` | RF-051, D-02 |
| `GET /salud` | Público | Estado de la API y de la base; sin datos sensibles | RNF-19 |
| `GET /metricas` | Token del recolector (`METRICAS_TOKEN`) | Métricas de Prometheus: latencia y errores por ruta (plantilla), métricas del proceso; 404 si no hay token configurado (T174) | RNF-19 |
