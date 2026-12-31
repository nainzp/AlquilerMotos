# Especificación de la funcionalidad: Sistema web de gestión de alquiler de motos acuáticas (Malibú Sky)

**Rama de la funcionalidad**: `001-gestion-alquiler-motos`

**Creada**: 2026-12-07

**Estado**: Borrador (derivada del SRS v1.3)

**Entrada**: «a partir del documento de requerimientos `docs/SRS_Sistema_Alquiler_Motos_Acuaticas.md`»

> **Fuente de verdad.** Esta especificación es una síntesis del SRS v1.3 (7-dic-2026) en el formato de Spec Kit. No repite el SRS: lo organiza en historias de usuario y remite a sus identificadores (`RF-nnn`, `RN-nn`, `RNF-nn`, `CP-nn`, `P-x`). Ante cualquier diferencia rige el SRS, y por encima de él las respuestas del cliente (`docs/Respuestas cuestionario Malibu Sky.pdf` y respuestas A–H, F-4 y F-6 del SRS).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1: Catálogos, configuración y acceso (Prioridad: P1)

El administrador y la secretaria cargan la flota (ESCORPION II, MELISSA I, MISS NATALY II, DEREK, CELI) con un nombre canónico único, sus dueños con cuentas bancarias, el personal, los usuarios con su rol, los dos planes de tarifa, los parámetros con vigencia y los tramos de la planillera. Cada usuario entra con usuario y contraseña y solo ve lo que su rol permite.

**Por qué esta prioridad**: Sin catálogos, tarifas, parámetros y usuarios no se puede abrir una jornada. Es la entrega de la semana 1 de la propuesta comercial.

**Prueba independiente**: Cargar los datos iniciales, crear un usuario por rol y verificar con CP-16 que cada endpoint responde según la matriz 3.3 del SRS.

**Escenarios de aceptación**:

1. **Dado** que existe «MISS NATALY II», **cuando** se registra «Miss  Nataly II», **entonces** se rechaza por nombre duplicado (RF-002).
2. **Dado** un dueño autenticado, **cuando** pide por la API una moto ajena, **entonces** recibe 403 y queda en eventos de seguridad (RF-005, RF-051).
3. **Dado** `empresa.porcentaje = 20` y la jornada de hoy abierta, **cuando** se crea una vigencia de 25 % desde hoy, **entonces** se exige que empiece mañana o después (RF-054).
4. **Dado** 5 intentos fallidos, **cuando** se intenta un sexto, **entonces** «Cuenta bloqueada temporalmente» sin revelar si el usuario existe (RF-058).

Requerimientos: RF-001 a RF-005, RF-053 a RF-061. Reglas: RN-21. Pruebas: CP-15, CP-16, CP-19, CP-21.

> **En tasks.md**: CP-15 se prueba con la base de datos en la fase Base (triggers de auditoría) y CP-19 con la liquidación (historia 4), porque necesita liquidar dos jornadas.

---

### Historia 2: Operación de playa: abrir, vender, cobrar y controlar el tiempo (Prioridad: P1)

El jefe de playa abre la jornada (motos, gasolina inicial, motoristas y planillera). En playa se vende un servicio (bloque de 15 o 60 minutos más minutos adicionales), se cobra en uno o varios medios, se marca la salida con cronómetro y alertas, y al llegar el Sistema calcula el exceso y abre su cobro.

**Por qué esta prioridad**: Es el corazón operativo que reemplaza el control de tiempo y la parte de ventas de la planilla. Entrega de la semana 2.

**Prueba independiente**: Flujo A del SRS (sección 9.6) en un celular: vender 60 min, cobrar mixto, marcar salida, esperar la alerta y marcar llegada con exceso. Verificar CP-04, CP-08, CP-09, CP-10 y CP-23.

**Escenarios de aceptación**:

1. **Dado** un cliente que pide 90 minutos, **cuando** se vende el bloque de 60 con 30 adicionales, **entonces** el valor es $640.000 (RF-010, RN-01).
2. **Dado** un servicio de $400.000, **cuando** se pagan $250.000 en efectivo y $150.000 por Nequi, **entonces** queda «pagado» con saldo $0 (RF-012).
3. **Dado** un servicio de 15 minutos que regresa a los 19 min 10 s, **cuando** se marca la llegada, **entonces** el exceso es de 5 minutos y el valor total $160.000 (RF-011, RN-02).
4. **Dado** dos usuarios que marcan la salida de la misma moto a la vez, **cuando** ambos envían, **entonces** solo una se aplica (CP-10).

Requerimientos: RF-006, RF-007, RF-010 a RF-022. Reglas: RN-01 a RN-04, RN-16, RN-18.

---

### Historia 3: Gasolina, gastos, novedades y dron (Prioridad: P1)

En playa se registran tanqueos (galones al precio fijo de $17.500), gastos de playa y almuerzos por moto, y novedades con fotos. En oficina se registran las compras de gasolina, el precio real del día y lo producido por el dron.

**Por qué esta prioridad**: Son los costos que alimentan la liquidación por moto y los egresos de la caja.

**Prueba independiente**: Registrar tanqueos, una compra y gastos; confirmar el precio real sugerido y verificar CP-20 y CP-24.

**Escenarios de aceptación**:

1. **Dado** DEREK con tanque de 18,5 galones, **cuando** se registran 20 galones, **entonces** se rechaza (RF-023).
2. **Dado** tanqueos por 28 galones y una compra de 30 galones por $495.000, **cuando** se confirma el precio sugerido de $16.500, **entonces** la diferencia de gasolina es $28.000 (RF-025, RN-12).
3. **Dado** un daño reportado sin foto, **cuando** se envía, **entonces** el Sistema exige al menos una foto (RF-028).
4. **Dado** un registro de dron de $300.000 en efectivo, **cuando** se guarda, **entonces** empresa $60.000, operador $240.000 y el esperado de efectivo sube $300.000 (RF-030, RN-10).

Requerimientos: RF-023 a RF-026, RF-028 a RF-030. Reglas: RN-04, RN-08, RN-10, RN-12.

---

### Historia 4: Liquidación automática por moto y por beneficiario (Prioridad: P1)

El Sistema calcula en vivo la liquidación preliminar por moto (empresa, neto, gasolina, otros, planillera, almuerzo, base, motorista, mantenimiento, dueño) y por beneficiario. Cada motorista ve «Mi día», anota su ahorro voluntario y firma con su PIN. Al aprobar el cierre, la liquidación queda definitiva, versionada e inmutable; la secretaria registra las transferencias diarias.

**Por qué esta prioridad**: Es el objetivo OB-1 (eliminar los cálculos manuales) y el motivo principal del proyecto.

**Prueba independiente**: Pruebas unitarias del motor con CP-01 a CP-05 y los ejemplos 1 a 3 de la sección 5.8 del SRS; reapertura con CP-18; ahorro y firma con CP-25.

**Escenarios de aceptación**:

1. **Dado** el ejemplo del cliente (60 min, $400.000; gasolina $30.000, playa $10.000, planillera $35.000, almuerzo $15.000), **cuando** se liquida, **entonces** empresa $80.000, base $230.000, motorista $46.000, mantenimiento $4.600, pago neto $41.400 y dueño $184.000 (RF-032).
2. **Dado** una base negativa, **cuando** se liquida, **entonces** el motorista recibe $0 y el dueño asume la pérdida con su línea «retenida» (RN-22, CP-05).
3. **Dado** una jornada cerrada con un tanqueo mal digitado, **cuando** el administrador la reabre, corrige y aprueba, **entonces** existe la v2 con deltas por beneficiario y la v1 sigue consultable (RF-038, CP-18).

Requerimientos: RF-032 a RF-038, RF-064, RF-065. Reglas: RN-05 a RN-11, RN-19 a RN-24.

> **En tasks.md**: el motor de tarifas y liquidación (RN-01 a RN-24, CP-01 a CP-05, CP-18, CP-25) se construye en la fase Base, en la semana 1. La liquidación definitiva (RF-033) y la reapertura (RF-038, escenario 3) se implementan y se prueban con el cierre (historia 5), porque ocurren al aprobarlo y al reabrirlo.

---

### Historia 5: Cierre de caja con firmas y bloqueo (Prioridad: P1)

La secretaria inicia el cierre (lista de verificación), hace el arqueo por medio de pago y registra los descuadres; el jefe de playa revisa y firma, la secretaria concilia y firma, y el administrador aprueba. La jornada queda bloqueada, se genera el PDF del cierre y cada dueño recibe su reporte.

**Por qué esta prioridad**: Objetivos OB-3, OB-4 y OB-5. Reemplaza el resumen de caja y las firmas de la planilla. Entrega de la semana 3.

**Prueba independiente**: Flujo B del SRS sobre la jornada de los ejemplos 2 y 3; verificar CP-06, CP-07, CP-11, CP-14 y CP-17.

**Escenarios de aceptación**:

1. **Dado** un servicio todavía en el agua, **cuando** la secretaria intenta iniciar el cierre, **entonces** la lista muestra el pendiente y el botón queda deshabilitado (RF-042).
2. **Dado** efectivo contado $5.000 por debajo del esperado, **cuando** se envía a firma, **entonces** se bloquea hasta registrar la novedad de descuadre (RF-041).
3. **Dado** una jornada cerrada, **cuando** se intenta modificar un pago por la API o por SQL, **entonces** 409 `JORNADA_CERRADA` o excepción P0001 (RF-044, CP-11).

Requerimientos: RF-039 a RF-045. Reglas: RN-13 a RN-15, RN-17, RN-19, RN-23.

> **En tasks.md**: CP-14 (coherencia entre pantalla, PDF y Excel) se prueba en la historia 7, porque necesita el resumen diario en Excel.

---

### Historia 6: Operación sin conexión en playa (Prioridad: P1)

Con la señal intermitente de la playa, la vista móvil sigue vendiendo, cobrando, marcando salidas y llegadas, registrando tanqueos, gastos y novedades con fotos. Al volver la señal, todo se sincroniza una sola vez, y los conflictos se muestran para resolverlos.

**Por qué esta prioridad**: Es prioridad Alta en el SRS y una función clave prometida en la propuesta comercial; sin ella la operación en playa no es confiable.

**Prueba independiente**: CP-12 (modo avión, varias operaciones y reconexión) y CP-13 (desfase de reloj).

**Escenarios de aceptación**:

1. **Dado** dos celulares sin señal que venden la misma moto, **cuando** sincronizan, **entonces** el primero se aplica y el segundo queda «en conflicto» (RF-062).
2. **Dado** una operación reenviada tres veces, **cuando** llega al servidor, **entonces** se aplica una sola vez (RF-062).

Requerimientos: RF-062, RF-063. RNF-21, RNF-23.

---

### Historia 7: Tablero en vivo, reportes y consulta del dueño (Prioridad: P2)

La oficina ve un tablero en tiempo real y la operación en vivo; exporta el resumen diario en PDF y Excel y los reportes por rango; cada dueño consulta sus motos y descarga su PDF.

**Por qué esta prioridad**: El tablero y el reporte diario por dueño son Alta en el SRS; los reportes por rango, la consulta del dueño y el centro de notificaciones son Media y pueden pasar a la garantía si el plazo lo exige (RD-09).

**Prueba independiente**: Con el tablero abierto, registrar un pago en playa y ver el KPI cambiar en menos de 2 s (RF-046); CP-14 para la coherencia de reportes.

**Escenarios de aceptación**:

1. **Dado** una jornada preliminar, **cuando** se exporta, **entonces** el archivo y cada hoja llevan la marca «PRELIMINAR» (RF-049).
2. **Dado** un dueño con dos motos, **cuando** se genera su PDF, **entonces** contiene ambas motos con subtotales y nada de otros dueños (RF-048).

Requerimientos: RF-046 a RF-052.

---

### Casos límite

- Base de cálculo negativa: la pérdida la asume el ingreso del dueño (RN-22, CP-05).
- Precio real de la gasolina mayor que el fijo: la diferencia es negativa y reduce el ingreso de la empresa (RN-12).
- Los motoristas rotan entre las motos: la comisión del día se junta y se divide en partes iguales entre los de la lista del día; los pesos que sobran van a los primeros (RN-11, S-04).
- Servicio de 15 minutos con 36 a 44 adicionales (51 a 59 minutos en total): el Sistema sugiere el bloque de 60 (RF-010).
- Servicio de 120 minutos o más: cada 60 minutos completos son otro bloque, $800.000 (P-I, `tarifa.repite_bloque_60 = true`).
- Planillera con una hora siguiente incompleta: cuenta completa, sobre los minutos cobrados (P-J).
- Motorista que registra un ahorro mayor que su pago neto del día: se rechaza, porque la empresa lo descuenta de su transferencia (P-L, P-N).
- Reloj del dispositivo desfasado sin conexión: corrección con el último desfase y marca para revisión (RNF-23, CP-13).
- Cambio de tarifa o porcentaje con la jornada abierta: solo rige desde la jornada siguiente (RN-21).
- Anulación de un servicio pagado que no salió: anulación en cascada de pagos y novedad de devolución (RF-014, RN-18).

## Requerimientos *(obligatorio)*

### Requerimientos funcionales

Los requerimientos funcionales son los del SRS, secciones 4.1 a 4.13 (RF-001 a RF-065; RF-008, RF-009, RF-027 y RF-031 están reservados), con sus validaciones y criterios de aceptación. Las reglas de cálculo son las de la sección 5 (RN-01 a RN-24). Resumen por módulo:

- **FR-001** (RF-001 a RF-005): catálogo único de motos, dueños y personal.
- **FR-002** (RF-006, RF-007): apertura de jornada con snapshot de parámetros y reasignación de personal.
- **FR-003** (RF-010 a RF-016): servicios, cobros mixtos, comprobantes, anulaciones y cambios antes de salir.
- **FR-004** (RF-017 a RF-022): salida, cronómetro, alertas, llegada, exceso y corrección de horas.
- **FR-005** (RF-023 a RF-025): tanqueos a precio fijo, compras y diferencia de gasolina.
- **FR-006** (RF-026, RF-028, RF-029): gastos de playa y novedades con foto y resolución.
- **FR-007** (RF-030): producción del dron.
- **FR-008** (RF-032 a RF-038, RF-064, RF-065): liquidación preliminar y definitiva, planillera, fondo de mantenimiento, beneficiarios, transferencias, ahorro, firma del motorista y reapertura.
- **FR-009** (RF-039 a RF-045): esperado por medio, arqueo, descuadres, validaciones, firmas, bloqueo y PDF.
- **FR-010** (RF-046 a RF-052): tablero, operación en vivo, reportes y consulta del dueño.
- **FR-011** (RF-053 a RF-056): tarifas, parámetros con vigencia, tramos y catálogos.
- **FR-012** (RF-057 a RF-061): usuarios, autenticación, PIN, auditoría y restablecimiento.
- **FR-013** (RF-062, RF-063): operación sin conexión y estado de sincronización.

Los requerimientos no funcionales son RNF-01 a RNF-25 (sección 8 del SRS).

### Respuestas del cliente a los puntos P-I a P-L (7-dic-2026)

Ver SRS 2.8.1 (v1.4) y `docs/Respuestas Preguntas Pendientes (P-I a P-L).pdf`.

- **P-I**: cada 60 minutos completos contratados se cobran como otro bloque de $400.000 (`tarifa.repite_bloque_60 = true`).
- **P-J**: la hora incompleta de la planillera cuenta completa y se usan los minutos cobrados (`planillera.redondeo_hora = 'arriba'`). **Reemplazada el 30-dic-2026** (SRS v1.8, RN-07): se paga por el total de minutos del día. Desde el 31-dic-2026 (SRS v1.10, RN-07 y RN-28), después de las tres primeras horas se cuenta por medias horas y se reparte por igual entre las motos que trabajaron.
- **P-K**: el fondo de mantenimiento es una bolsa común de la flota; si no alcanza para una reparación, la diferencia la asume el ingreso del dueño.
- **P-L**: la empresa retiene el ahorro de la transferencia del motorista y se lo entrega a solicitud, con un día de anticipación (`motorista.retiene_ahorro = true`).

Detalles abiertos que no bloquean (SRS 2.8.2): P-M, cómo se cobra al dueño el faltante del fondo (módulo de mantenimiento, fuera del alcance); P-N, el ahorro no puede superar el pago neto (interpretación por confirmar). El registro de solicitudes y entregas del ahorro (RF-066) queda fuera del alcance y se cotiza aparte (7-dic-2026): el sistema muestra el saldo retenido acumulado y las entregas se llevan por fuera.

### Entidades clave

Dueño, Moto, Empleado, Usuario, Plan de tarifa, Parámetro, Tramo de la planillera, Jornada (con su snapshot de parámetros), Jornada-moto, Servicio (transacción central), Pago, Tanqueo, Compra de gasolina, Gasto, Novedad, Registro del dron, Cierre de caja, Firma de jornada, Liquidación por moto, Liquidación por beneficiario, Jornada-motorista (ahorro y firma), Reapertura, Dispositivo y Operación de sincronización, Archivo, Notificación y Auditoría. Detalle en [data-model.md](data-model.md).

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001** (OB-1): 100 % de las liquidaciones por moto las calcula el Sistema; en la jornada piloto en paralelo coinciden con la planilla manual, salvo errores explicados de la planilla.
- **SC-002** (OB-2): 100 % de los servicios con hora de salida y llegada; excesos cobrados según la tarifa.
- **SC-003** (OB-3): cada cierre diario con diferencia $0 o con novedad soportada.
- **SC-004** (OB-4): toda creación, modificación, anulación y aprobación queda en la bitácora.
- **SC-005** (OB-5): el PDF de cada dueño está disponible al aprobar el cierre.
- **SC-006** (RNF-08): registrar un alquiler con cobro en efectivo toma 20 s o menos y 6 toques o menos.
- **SC-007** (RNF-02): un cambio de estado llega a todos los dispositivos conectados en 2 s o menos (p95).
- **SC-008** (RNF-21): la playa opera hasta 8 horas sin conexión y sincroniza 100 operaciones en 60 s o menos al volver la señal.

## Supuestos

- Rigen los supuestos S-01 a S-11 del SRS (sección 2.7).
- El alcance, el precio y el plazo son los de la propuesta comercial V1 (3 semanas). Las funcionalidades de prioridad Baja no entran; las de prioridad Media pueden pasar a la garantía si el plazo lo exige (RD-09).
- Fuera del alcance: módulo de mantenimiento por horas de uso, reservas en línea, pagos con QR o pasarela, dispersión bancaria automática, facturación electrónica DIAN, integración contable, envío automatizado por WhatsApp y aplicaciones nativas (SRS, sección 1.2).
