# Contrato: sincronización sin conexión (`POST /api/v1/sync`)

**Funcionalidad**: `001-gestion-alquiler-motos` | **Fecha**: 2026-12-07 | **Origen**: RF-062, RF-063, RNF-21, RNF-23, SRS 9.4

## 1. Qué se puede hacer sin conexión

| Tipo de operación | Equivale a | Archivos vinculados |
|---|---|---|
| `servicio.crear` | `POST /servicios` | — |
| `servicio.modificar` | `PATCH /servicios/{id}` | — |
| `servicio.ampliar` | `POST /servicios/{id}/ampliacion` | — |
| `pago.crear` | `POST /pagos` | Comprobante (opcional) |
| `servicio.salida` | `POST /servicios/{id}/salida` | — |
| `servicio.llegada` | `POST /servicios/{id}/llegada` | — |
| `servicio.cambiar_moto` | `POST /servicios/{id}/cambio-moto` | — |
| `tanqueo.crear` | `POST /tanqueos` | Recibo (opcional) |
| `gasto.crear` | `POST /gastos` | Soporte (opcional) |
| `novedad.crear` | `POST /novedades` | Hasta 5 fotos |
| `motorista.ahorro` | `PUT /jornadas/{id}/motoristas/{empleado_id}/ahorro` | — |

**No se permite sin conexión** (la interfaz lo deshabilita y el servidor lo rechaza si llega por `/sync`): abrir la jornada, iniciar o firmar el cierre, anular, aprobar o resolver, cambiar la configuración y firmar «Mi día».

## 2. Operación en la cola del dispositivo

```json
{
  "id": "0193a6f2-6c1e-7b3a-9d4e-2f1a8c7b5e10",
  "tipo": "servicio.salida",
  "entidad_id": "0193a6f0-1d2c-7e44-8a10-5b6c7d8e9f00",
  "carga": { "version": 2 },
  "creada_en_disp": "2026-12-07T15:00:04.120Z",
  "desfase_ms": -1830,
  "hora_origen": "dispositivo",
  "usuario_id": "…",
  "archivos": ["0193a6f2-…"],
  "estado_visto_en": "2026-12-07T14:58:40.000Z"
}
```

- `id`: UUID v7; es la clave de idempotencia y el `id` de `operacion_sync`. Para las creaciones coincide con el `id` del recurso.
- `creada_en_disp`: hora del dispositivo **ya corregida** con el último desfase conocido (R-15); para salida y llegada es la hora que se registra.
- `desfase_ms`: el desfase aplicado; `null` si nunca hubo conexión desde que se abrió la sesión.
- `hora_origen`: `servidor` si la operación se hizo en línea; `dispositivo` si se hizo sin conexión.
- `usuario_id`: el usuario activo en el dispositivo cuando se hizo la operación (puede cambiar por PIN, RF-059). El servidor verifica que ese usuario tenga una sesión válida en ese dispositivo.
- `estado_visto_en` (opcional): la `hora_servidor` de la última copia de la jornada que tenía el dispositivo. Los reintentos son un dato local de la cola y no se envían.
- La carga útil se guarda cifrada en IndexedDB (AES-GCM, R-14) y se descifra solo para enviarla.

## 3. Petición y respuesta

```http
POST /api/v1/sync
Authorization: Bearer <token>
Content-Type: application/json

{ "dispositivo_id": "…", "operaciones": [ … hasta 50 … ] }
```

```json
{
  "servidor_en": "2026-12-07T15:02:11.004Z",
  "resultados": [
    { "id": "…", "resultado": "aplicada", "entidad": { "...": "estado resultante" } },
    { "id": "…", "resultado": "duplicada" },
    { "id": "…", "resultado": "conflicto", "codigo": "MOTO_NO_DISPONIBLE",
      "mensaje": "La moto ya está en el agua", "opciones": ["cambiar_moto", "anular"] },
    { "id": "…", "resultado": "rechazada", "codigo": "FOTO_REQUERIDA", "detalles": [] }
  ]
}
```

## 4. Reglas del servidor

1. Procesa las operaciones **en el orden recibido**, cada una en su **propia transacción**, con el contexto de auditoría del `usuario_id` y el `dispositivo_id` de la operación.
2. **Idempotencia**: si `operacion_sync.id` ya existe, responde `duplicada` sin volver a aplicar. Si el recurso existe con el mismo `id` y la misma carga, también es `duplicada`.
3. **Conflicto** (409 equivalente): el estado ya no permite la operación (moto no disponible, servicio ya en el agua, versión desactualizada, jornada `en_cierre` o `cerrada`). Se guarda con `resultado = conflicto` y las opciones de resolución.
   Un conflicto **no** queda cerrado: al reenviar la misma operación con el mismo `id` (por ejemplo, con otra moto) se procesa de nuevo. Si la jornada en curso no es la del día en que se hizo la operación, el código es `JORNADA_DISTINTA`.
4. **Rechazo** (400 o 422 equivalente): falla de validación o de permisos. Se guarda con el error.
5. **Archivos**: una operación que referencia un archivo no confirmado se responde `rechazada` con `ARCHIVO_PENDIENTE`; el cliente sube primero los archivos (flujo de 9.1) y reintenta.
   Si una operación anterior del mismo registro quedó en conflicto o rechazada en el mismo lote, la siguiente responde `rechazada` con `OPERACION_PREVIA_FALLIDA`. Ninguno de los dos códigos se guarda en `operacion_sync`: la operación se puede reenviar tal cual.
6. **Reloj**: si `hora_origen = dispositivo` y `desfase_ms` es `null` o su valor absoluto supera 120.000 ms, la hora registrada se marca `revision` (`servicio.salida_origen` / `llegada_origen`, D-9) para el jefe de playa (CP-13). Una hora futura se registra con la hora del servidor.
7. Las operaciones aplicadas emiten los mismos eventos de tiempo real que su equivalente en línea.

## 5. Reglas del cliente

- Envía por lotes de hasta 50, en FIFO **por entidad** (la salida de un servicio nunca antes que su creación).
- Reintenta con espera exponencial 1, 2, 4, 8… hasta 60 s, y de inmediato al recibir el evento `online`.
- `aplicada` y `duplicada`: borra la operación de la cola y confirma la vista optimista.
- `conflicto` y `rechazada`: conserva la operación, revierte la vista optimista y la muestra en M-10 con sus opciones; las dependientes de la misma entidad quedan en espera.
- Con señal y la cola vacía, la operación va directa a su endpoint con el mismo `id`; si la respuesta no llega en 10 s o el servidor no contesta, pasa a la cola. Con operaciones esperando, la nueva se pone detrás.
- «Sin conexión» es que el servidor no responde, no solo que el navegador diga que no hay red: mientras tanto pregunta por `/salud` cada 10 s.
- El administrador y la oficina trabajan en línea: no tienen cola ni copia de la jornada en el dispositivo.
- Sin señal no se puede abrir la jornada, corregir horas, firmar, cambiar el PIN ni cambiar de usuario. La pantalla se desbloquea sin señal solo con el PIN del mismo usuario, si lo confirmó antes en línea en ese dispositivo. Recargar o reabrir la aplicación no quita el bloqueo.
- Capacidad mínima de la cola: 500 operaciones y 200 MB de fotos (RNF-21). Si se acerca al límite, avisa en el encabezado.
- Reporta su número de pendientes en el latido (`POST /dispositivos/latido`, cada 30 s en línea); el cierre lo muestra por dispositivo (RF-042, RF-063).

## 6. Casos de prueba que cubre

CP-10 (doble venta concurrente), CP-12 (modo avión y reenvío forzado del lote), CP-13 (desfase de reloj). El escenario de RF-062 de dos celulares que venden la misma moto sin señal: el primero en llegar se aplica y el segundo queda `conflicto: MOTO_NO_DISPONIBLE` con las opciones de cambiar de moto o anular.
