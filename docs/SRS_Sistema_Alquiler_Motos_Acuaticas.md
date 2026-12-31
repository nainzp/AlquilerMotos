# Especificación de Requerimientos de Software (SRS)
## Sistema web de gestión de alquiler de motos acuáticas en tiempo real — Malibú Sky

---

## 0. Control del documento

| Campo | Valor |
|---|---|
| Documento | Especificación de Requerimientos de Software (SRS) |
| Sistema | Sistema web de gestión de alquiler de motos acuáticas («el Sistema») |
| Cliente | Malibú Sky — alquiler de embarcaciones |
| Autor | Nain Zuñiga, especialista en Ingeniería de Software |
| Estándar de referencia | IEEE 830-1998 e ISO/IEC/IEEE 29148:2018 |
| Versión | 1.10 (borrador para validación) |
| Fecha | 31 de diciembre de 2026 |
| Estado | En revisión. Los puntos P-A a P-L están resueltos (sección 2.8). Quedan tres detalles abiertos que no bloquean la construcción (2.8.2). |

### 0.1 Historial de versiones

| Versión | Fecha | Autor | Descripción |
|---|---|---|---|
| 1.0 | 2026-12-07 | Nain Zuñiga | Primera versión. Consolida la planilla diaria, la propuesta comercial V1, la propuesta técnica de diseño y las respuestas del cliente al cuestionario operativo (6-dic-2026). |
| 1.1 | 2026-12-07 | Nain Zuñiga | Incorpora las respuestas del cliente a los puntos P-A a P-F (F-6). Cambios: tarifa con dos bloques fijos más minutos adicionales; fondo de mantenimiento descontado al dueño; planillera por moto al final del día; gasolina a precio fijo de $17.500 con diferencia de gasolina como ingreso de la empresa; tabla de motoristas con comisión, ahorro voluntario y firma (RF-064, RF-065, RN-24); costos cargados a cada moto. Se recalculan los ejemplos y casos de prueba y se agregan los puntos residuales P-I a P-L. |
| 1.2 | 2026-12-07 | Nain Zuñiga | Corrección del cliente a P-B: el 10 % de mantenimiento lo asume el motorista y se descuenta de su 20 %; el ingreso del dueño vuelve a ser base − motorista. Respuestas a P-G (el dinero del dron entra a la caja) y P-H (la pérdida la asume el ingreso del dueño). Se recalculan ejemplos y casos de prueba. |
| 1.3 | 2026-12-07 | Nain Zuñiga | Decisiones de diseño confirmadas al planear la implementación (`specs/001-gestion-alquiler-motos/research.md`, D-2 y D-10). D-2: en la reapertura los servicios «liquidado» vuelven a «finalizado» (RN-16, RF-038 y orden de la reapertura en 6.4, que ahora cambia el estado de la jornada antes de tocar firmas, liquidaciones y servicios). D-10: la secretaria ya no anula cobros por sí sola; necesita la autorización de un administrador (matriz 3.3, M08). |
| 1.4 | 2026-12-07 | Nain Zuñiga | Incorpora las respuestas del cliente a P-I a P-L (F-7). P-I: cada 60 minutos completos contratados se cobran como otro bloque de $400.000 (`tarifa.repite_bloque_60 = true`). P-J: se confirman la hora incompleta como completa y los minutos cobrados. P-K: el fondo de mantenimiento es una bolsa común de la flota (S-07, RF-035, vistas); si no alcanza para una reparación, la diferencia la asume el ingreso del dueño. P-L: la empresa retiene el ahorro voluntario de la transferencia del motorista y lo entrega a solicitud, con un día de anticipación (parámetro `motorista.retiene_ahorro`, tipo de beneficiario `ahorro_motorista`, RF-064, RF-066 nuevo, RN-15, RN-23, RN-24). Decisión del 7-dic-2026: el registro de solicitudes y entregas del ahorro (RF-066) queda fuera del alcance y se cotiza aparte (1.2). |
| 1.5 | 2026-12-22 | Nain Zuñiga | Incorpora el pedido del cliente del 22-dic-2026 (F-8): contrato firmado al registrar el alquiler, con PDF en curso y cerrado (RF-067), ampliación del tiempo en el mismo contrato (RF-068) y recargo del 8 % en el datáfono, fuera del reparto (RF-069, RN-25). Cambia el ejemplo 3 de caja y agrega CP-26 a CP-28. |
| 1.6 | 2026-12-22 | Nain Zuñiga | Las motos no se asignan a un motorista: rotan según quién esté libre, y la comisión del día se junta y se reparte en partes iguales entre los motoristas de la lista del día (F-9). Cambian S-04, RF-006, RF-007, RF-010, RF-017, RF-036, RF-064, RF-065, RN-11 y RN-24, el DDL (`jornada_motorista.en_turno`, `servicio.motorista_id` opcional), M-03 y M-11; nuevo parámetro `motorista.reparto`; se agregan CP-29 y CP-30. |
| 1.7 | 2026-12-27 | Nain Zuñiga | Nueve ajustes pedidos por el cliente (F-10): fila de espera con reservas (RF-070), la moto se elige al marcar la salida y no al vender (RF-010, RF-016, RF-017), acompañantes que se cambian antes de la llegada y motorista que acompaña al menor (RF-067), dron cobrado con el alquiler (RF-030, RF-067, RN-10), horas y tiempo de uso por moto (RF-015, RF-047), alertas con repetición configurable y sonido más fuerte (RF-019), horómetro con foto al abrir y al cerrar (RF-071, RF-006, RF-042) y almuerzo automático por motorista (RN-26, RN-08). Cambian el DDL y la matriz de RF-054; se agregan CP-31 a CP-36. |
| 1.8 | 2026-12-30 | Nain Zuñiga | Ajustes pedidos el 30-dic-2026 (F-11): pago combinado cuya suma es igual al saldo (RF-012), cambio de moto después de la salida y hasta la llegada, con razón de una lista configurable (RF-072, RF-056), exceso que se decide no cobrar, con nota (RF-073, RN-02), y pago de la planillera por el total de minutos del día, con la hora incompleta por fracción y repartido entre las motos según sus minutos (RN-07, RF-034, RF-055; reemplaza P-C y P-J). Los formularios no se cierran al tocar afuera y preguntan antes de descartar cambios (7.1), y el cursor queda en el nombre al llenar el contrato (M-04). Cambian el DDL y RF-054; se agregan CP-37 a CP-40. |
| 1.9 | 2026-12-31 | Nain Zuñiga | Ajustes que salieron de cerrar un día de prueba (31-dic-2026), pendientes de confirmar con el cliente: devolución de dinero al cliente con su salida de caja, que el administrador registra sin segunda aprobación (RF-074, RN-04, 3.4-1); aviso a quien puede aprobar una novedad y aprobación con sus credenciales en el mismo equipo (RF-029); los pendientes del cierre abren cada caso y permiten volver (RF-042); «Por aprobar» e «Ir a la oficina» en la playa (M-12, M-13). Cambia el DDL de `pago`; se agregan CP-41 y CP-42. |
| 1.10 | 2026-12-31 | Nain Zuñiga | El Sistema da las mismas cifras que la planilla de papel (F-12): la planillera se paga por medias horas después de las tres primeras (RN-07, RF-034, RF-054), cada moto asume una parte igual de la planillera y un almuerzo completo (RN-28, RN-26), la oficina puede ajustar ese reparto antes del cierre sin cambiar el total (RF-076), se corrige la moto de un alquiler terminado (RF-075) y el resumen diario trae los cuadros de la planilla (RF-077, RF-049). Cambia el DDL de `jornada_moto`; se agregan CP-43 a CP-46 y el punto P-O. |

### 0.2 Fuentes

| Id | Documento | Ubicación |
|---|---|---|
| F-1 | Formato de planillas diarias 2026 (planilla en papel vigente) | `docs/FORMATO DE PLANILLAS DIARIAS 2026.pdf.pdf` |
| F-2 | Propuesta comercial V1 (alcance, precio y cronograma de 3 semanas) | `docs/Propuesta Sistema de Alquiler Motos Acuaticas V1.pdf` |
| F-3 | Propuesta técnica de diseño (roles, flujo, estados, modelo, arquitectura) | `acuaticas-sistema-gestion/` |
| F-4 | Respuestas al cuestionario operativo, Malibú Sky, 6-dic-2026 | `docs/Respuestas cuestionario Malibu Sky.pdf` |
| F-5 | Lineamientos de plataforma y sistema de diseño entregados por el autor | Este documento, sección 7 |
| F-6 | Respuestas del cliente a las dudas de interpretación A–H (P-A a P-H), con su corrección de B, 7-dic-2026 | Comunicadas al autor; transcritas en el Anexo B y en `CLAUDE.md` |
| F-7 | Respuestas del cliente a las preguntas pendientes P-I a P-L, 7-dic-2026 | `docs/Respuestas Preguntas Pendientes (P-I a P-L).pdf` |
| F-8 | Pedido del cliente del 22-dic-2026 (contrato, ampliación y recargo) y foto del contrato de papel | Comunicado al autor; la foto tiene datos de un cliente real y no se guarda en el repositorio |
| F-9 | Observación de la operación en playa y respuestas sobre la rotación y el reparto de la comisión, 22-dic-2026 | Comunicadas al autor; transcritas en `CLAUDE.md` |
| F-10 | Nueve ajustes pedidos el 27-dic-2026 y respuestas sobre almuerzos, pago de la reserva, cobro del dron y menores de edad | Comunicados al autor; transcritos en `CLAUDE.md` |
| F-11 | Seis ajustes pedidos el 30-dic-2026 y respuestas sobre el pago de la planillera y el cambio de moto | Comunicados al autor; transcritos en `CLAUDE.md` |
| F-12 | Dos planillas de papel diligenciadas (15 y 27 de diciembre de 2026) y el pedido de que el Sistema dé las mismas cifras (31-dic-2026) | Fotos en poder del autor; las cifras están en `packages/dominio/test/planillas-reales.test.ts` |

**Prelación.** Cuando dos fuentes difieran, rige en este orden: F-12, F-11, F-10, F-9, F-8, F-7, F-6 y F-4 (reglas de cálculo del cliente; F-7 y F-6 precisan a F-4), este SRS, F-2 (alcance comercial), F-1, F-3. El ejemplo de liquidación de F-2 y F-3 (motorista de $160.000 sobre una venta de $1.000.000) **queda sustituido** por las fórmulas de F-4 (sección 5).

### 0.3 Aprobaciones

| Rol | Nombre | Firma | Fecha |
|---|---|---|---|
| Representante del cliente (Malibú Sky) | | | |
| Administrador del negocio | | | |
| Responsable del desarrollo | Nain Zuñiga | | |

---

## 1. Introducción

### 1.1 Propósito

Este documento especifica de forma completa y verificable los requerimientos funcionales, las reglas de negocio, el modelo de datos, la interfaz de usuario y los atributos de calidad del Sistema. Está dirigido a:

- **Cliente y administración del negocio**: para validar que el Sistema reproduce su operación y sus reglas de reparto.
- **Equipo de desarrollo**: como base única para el diseño, la construcción, las pruebas y la puesta en producción.
- **Responsable de pruebas**: para derivar casos de prueba y criterios de aceptación.

### 1.2 Alcance del producto

El Sistema reemplaza la planilla diaria en papel (F-1) del negocio de alquiler de motos acuáticas por una **aplicación web responsive única**, alojada en la nube, con sincronización en tiempo real, que se adapta a dos contextos de uso:

1. **Vista operativa móvil (playa)**: registro de alquileres en segundos, cobro con uno o varios medios de pago, cronómetro por moto con alertas, registro de tanqueos de gasolina, gastos de playa y novedades con fotografía. Funciona con conectividad intermitente.
2. **Vista administrativa de escritorio (oficina)**: tablero en tiempo real, cuadre de caja por medio de pago, liquidación automática por moto y por beneficiario, cadena de firmas y aprobación del cierre diario, auditoría, configuración y reportes en PDF y Excel.

La propuesta comercial (F-2) presenta el producto como «app móvil + módulo web». En este SRS **ambos entregables se implementan como una sola aplicación web responsive instalable (PWA)**: la «app móvil» es la vista operativa instalada en el celular y el «módulo web» es la vista administrativa. El alcance comercial no cambia.

**Objetivos del negocio**

| Id | Objetivo | Indicador de éxito |
|---|---|---|
| OB-1 | Eliminar los cálculos manuales de la liquidación diaria | 100 % de las liquidaciones por moto calculadas por el Sistema |
| OB-2 | Controlar el tiempo de cada alquiler y cobrar los excesos | 100 % de los servicios con hora de salida y llegada registradas; excesos cobrados según tarifa |
| OB-3 | Cuadrar la caja por medio de pago todos los días | Cierre diario con diferencia $0 o con novedad soportada |
| OB-4 | Dar trazabilidad a cada registro | Toda creación, modificación, anulación y aprobación queda en la bitácora de auditoría |
| OB-5 | Entregar a cada dueño su liquidación diaria | Reporte PDF por dueño disponible al aprobar el cierre |

**Dentro del alcance (entrega de 3 semanas, F-2)**

- Catálogo de motos, dueños y personal.
- Apertura de la jornada.
- Ventas, cobros y medios de pago.
- Cronómetro y control de tiempos.
- Gasolina.
- Gastos y novedades con evidencia.
- Registro del dron.
- Liquidación automática.
- Cierre de caja con firmas.
- Tablero en tiempo real.
- Reportes diarios en PDF y Excel.
- Configuración de tarifas y porcentajes.
- Usuarios con roles.
- Auditoría.
- Copias de respaldo.
- Operación sin conexión en la vista de playa.

**Fuera del alcance (se cotiza aparte, F-2)**

| Funcionalidad excluida | Observación |
|---|---|
| Módulo de mantenimiento por horas de uso | Solo se calcula, acumula y reporta el fondo del 10 % (sección 5). El registro de los usos del fondo (pagos de mantenimiento) es de ese módulo. |
| Reservas en línea por parte de clientes finales | — |
| Pagos con QR o pasarela de pagos integrada | — |
| Dispersión automática de pagos por API bancaria | El Sistema registra la transferencia hecha por fuera (RF-037). |
| Facturación electrónica ante la DIAN | No se requiere al inicio (F-4, respuesta 8). |
| Integración con software contable | — |
| Envío automatizado por API de WhatsApp | El Sistema genera el PDF y un enlace para compartirlo manualmente. |
| Aplicaciones nativas de tiendas (Google Play / App Store) | — |
| Registro de solicitudes y entregas del ahorro retenido (RF-066) | Decisión del 7-dic-2026. El Sistema retiene el ahorro y muestra el saldo acumulado de cada motorista; las entregas se llevan por fuera del Sistema y el saldo mostrado no las descuenta. |

### 1.3 Definiciones

| Término | Definición |
|---|---|
| Servicio / Alquiler | Uso de una moto por un cliente durante un tiempo contratado (un bloque de tarifa más minutos adicionales opcionales). Es la transacción central del Sistema. |
| Salida / Recorrido | Intervalo entre la marca de salida y la marca de llegada de un servicio. |
| Plan de tarifa / Bloque | Bloque de tiempo con valor fijo. Solo hay dos: 15 min por $120.000 y 60 min por $400.000. El de 60 es el único con descuento; el de 15 equivale a 15 × $8.000. |
| Minuto adicional | Todo minuto fuera de los bloques, contratado al vender o consumido de más al regresar. Vale $8.000. |
| Minutos adicionales contratados | Minutos que el cliente pide sobre el bloque al momento de la venta (por ejemplo, 90 min = bloque de 60 + 30 adicionales). |
| Exceso | Minutos que el servicio supera al tiempo contratado. Cada minuto se cobra al valor del minuto adicional ($8.000). |
| Jornada | Día de operación. Agrupa servicios, pagos, tanqueos, gastos, novedades, registros del dron y un único cierre de caja. |
| Valor de venta | Suma del valor total de los servicios no anulados de una moto en la jornada. |
| Ingreso empresa | Porcentaje de la empresa sobre el valor de venta (20 %). |
| Neto valor de venta | Valor de venta menos el ingreso de la empresa. |
| Base de cálculo | Neto menos gasolina, otros gastos de playa, pago de planillera y almuerzo, todos cargados a la moto. |
| Motorista (comisión) | 20 % de la base de cálculo. Es la «Comisión» de la planilla. |
| Fondo de mantenimiento | 10 % del monto del motorista, que se le descuenta de su pago. Se acumula día a día para pagar el mantenimiento de las motos. |
| Pago neto del motorista | Comisión menos el fondo de mantenimiento. Es lo que se le transfiere. |
| Ingreso dueño | Base de cálculo menos el monto del motorista. Si la base es negativa, la pérdida la asume el ingreso del dueño. |
| Precio fijo de la gasolina | Valor por galón con el que se carga la gasolina a cada moto: $17.500, igual todos los días. |
| Precio real del día | Valor por galón efectivamente pagado por la gasolina en la jornada. |
| Diferencia de gasolina | Galones tanqueados × (precio fijo − precio real del día). Es un ingreso de la empresa que se acumula. |
| Ahorro voluntario | Aporte diario que cada motorista decide hacer. Se anota en la planilla; la empresa no lo descuenta. |
| Planillera / Planillero | Persona que controla tiempos y registra tanqueos. Recibe, al final de la jornada, un pago según los minutos cobrados del día en todas las motos (RN-07). |
| Motorista | Persona que conduce o acompaña la moto durante el servicio. Es el «Funcionario» de la tabla de pagos de la planilla. |
| Dron | Servicio de grabación aérea prestado por un operador particular. La empresa recibe el 20 % de lo cobrado. |
| Novedad | Hecho que afecta un servicio o la jornada: daño, incidente, exceso de tiempo, descuadre de caja u otro. |
| Arqueo | Conteo del valor real recaudado en cada medio de pago al cierre. |
| Descuadre | Diferencia distinta de cero entre lo contado y lo esperado en un medio de pago. |
| Liquidación preliminar | Cálculo en vivo durante la jornada. No es definitivo. |
| Liquidación definitiva | Cálculo congelado al aprobar el cierre. Es inmutable salvo reapertura auditada. |
| Beneficiario | Quien recibe dinero de la liquidación: empresa, dueño, motorista, planillera, operador del dron o fondo de mantenimiento. |
| Dispositivo | Navegador instalado (PWA) en un celular o computador, identificado para sincronización. |

### 1.4 Acrónimos

| Acrónimo | Significado |
|---|---|
| SRS | Software Requirements Specification |
| RF / RNF / RN | Requerimiento funcional / no funcional / regla de negocio |
| RBAC | Control de acceso basado en roles |
| PWA | Progressive Web App |
| API | Interfaz de programación de aplicaciones |
| SSE | Server-Sent Events |
| WS | WebSocket |
| DDL | Data Definition Language |
| PITR | Point-In-Time Recovery |
| OWASP / ASVS | Open Worldwide Application Security Project / Application Security Verification Standard |
| COP | Peso colombiano |
| TZ | Zona horaria (`America/Bogota`, UTC−5, sin horario de verano) |
| KPI | Indicador clave de desempeño |

### 1.5 Convenciones de este documento

- **Identificadores**: `RF-nnn` (funcional), `RN-nn` (regla de negocio), `RNF-nn` (no funcional), `CP-nn` (caso de prueba), `S-nn` (supuesto), `P-x` (punto pendiente de validación). Los números sin usar (RF-008, RF-009, RF-027, RF-031) quedan reservados; no corresponden a requerimientos eliminados. RF-064 y RF-065 se agregaron en la versión 1.1 y están en la sección 4.8.
- **Prioridad**: **Alta** = imprescindible para la salida a producción; **Media** = incluida en la entrega, puede quedar para la garantía si el plazo lo exige; **Baja** = mejora posterior, se cotiza aparte.
- **Criterios de aceptación** en formato *Dado / Cuando / Entonces* (Given / When / Then).
- **Montos** en pesos colombianos, sin decimales en pantalla. Separador de miles «.» (ejemplo: $1.250.000).
- **Fechas y horas** en la zona horaria `America/Bogota`; formato `dd/mm/aaaa` y `HH:mm` (24 h).
- Los **valores de ejemplo** de pantallas son ilustrativos; los parámetros indicados como «por defecto» son configurables.

### 1.6 Resumen ejecutivo

Malibú Sky opera hoy una flota de cinco motos acuáticas (ESCORPION II, MELISSA I, MISS NATALY II, DEREK y CELI), cada una de un dueño, con una planilla diaria en papel que mezcla tres procesos: liquidación por moto, control de tiempos y resumen de caja con seis medios de pago. Las cuentas se hacen a mano al final del día, los tiempos se anotan con reloj y lápiz, no hay histórico y la misma moto aparece con nombres distintos.

El Sistema digitaliza la jornada completa en nueve pasos:

1. Apertura de la jornada.
2. Venta del servicio.
3. Cobro.
4. Salida.
5. Llegada.
6. Tanqueo.
7. Cierre de caja.
8. Liquidación automática.
9. Aprobación con firmas digitales.

Aplica las reglas del cliente:
- Tarifa de dos bloques fijos (15 min $120.000; 60 min $400.000); todo otro minuto a $8.000.
- 20 % para la empresa sobre la venta.
- Costos cargados a cada moto: gasolina a precio fijo de $17.500 por galón, gastos de playa, planillera y almuerzo.
- 20 % para el motorista sobre la base que queda después de esos costos.
- 10 % del monto del motorista al fondo de mantenimiento, descontado de su pago.
- Si los costos superan el neto, la pérdida la asume el ingreso del dueño.
- Pago a la planillera por los minutos cobrados del día: $35.000 hasta tres horas y $15.000 por cada hora siguiente.
- Diferencia entre el precio fijo y el real de la gasolina como ingreso de la empresa.
- 20 % de lo producido por el dron para la empresa.
- Pagos diarios a dueños y motoristas, con ahorro voluntario y firma de cada motorista.

Todo queda auditado y bloqueado tras el cierre. Cada dueño recibe su reporte diario.

---

## 2. Descripción general del sistema

### 2.1 Perspectiva del producto

Producto nuevo e independiente: no reemplaza ni se integra con otro software existente. Una sola aplicación web responsive, servida por una API única, con dos experiencias:

| Experiencia | Usuarios | Dispositivo típico | Rasgos |
|---|---|---|---|
| **Playa** (operativa, *mobile-first*) | Jefe de playa, planillero(a), motorista, vendedor | Celular Android de gama media, uso a pleno sol, conectividad 4G intermitente | Tarjetas grandes por moto, botones táctiles de 48 px o más, cronómetros, cámara, cola sin conexión, modo de alto contraste |
| **Oficina** (administrativa, escritorio) | Administrador, secretaria | Computador con navegador moderno, pantalla de 1366 px o más | Sidebar fijo, tablas con filtros y paginación, KPIs, modales de confirmación, exportación |
| **Consulta de dueño** (solo lectura) | Dueño de moto | Celular o computador | Liquidaciones y servicios propios, descarga de PDF |

Las rutas se separan por prefijo (`/playa/*`, `/admin/*`, `/dueno/*`). El usuario entra a la experiencia de su rol; administrador, secretaria y jefe de playa pueden alternar entre playa y oficina.

### 2.2 Arquitectura conceptual

```
┌──────────────────────────── Clientes (navegador / PWA) ────────────────────────────┐
│  Vista Playa (móvil)          Vista Oficina (escritorio)        Vista Dueño        │
│  · Service Worker + caché     · Tablero en vivo                 · Solo lectura     │
│  · IndexedDB (cola offline)   · Caja, cierre, reportes                             │
└───────────────┬───────────────────────────────┬───────────────────────────────────┘
                │ HTTPS (REST/JSON)             │ WSS (eventos en tiempo real)
┌───────────────▼───────────────────────────────▼───────────────────────────────────┐
│                         API de aplicación (Node.js + TypeScript)                  │
│  Autenticación y RBAC │ Motor de tarifas │ Motor de liquidación │ Cronómetros y     │
│  alertas (planificador) │ Sincronización idempotente │ Auditoría │ Reportes PDF/XLSX│
└───────┬──────────────────────────┬───────────────────────────┬────────────────────┘
        │                          │                           │
┌───────▼────────┐      ┌──────────▼───────────┐     ┌─────────▼──────────┐
│ PostgreSQL 16+ │      │ Almacenamiento de    │     │ Copias de respaldo │
│ (datos, triggers│      │ objetos privado      │     │ (diarias + WAL)    │
│  de auditoría) │      │ (fotos, soportes, PDF)│     │ en otra ubicación  │
└────────────────┘      └──────────────────────┘     └────────────────────┘
```

**Stack de referencia** (ajustable sin afectar los requerimientos):

| Capa | Tecnología |
|---|---|
| Frontend | React 18 + TypeScript + Vite, Tailwind CSS 3 (`@tailwindcss/forms`), React Router 6, Workbox (PWA), IndexedDB (Dexie) |
| Backend | Node.js 22 LTS + TypeScript, NestJS, Socket.IO (WebSocket con *fallback* a *long polling*), validación con esquemas |
| Base de datos | PostgreSQL 16 o superior |
| Reportes | PDF generado en servidor (plantillas HTML renderizadas con Chromium sin cabeza o PDFKit); Excel con ExcelJS |
| Archivos | Almacenamiento de objetos compatible con S3, *bucket* privado, URLs firmadas de corta duración |
| Infraestructura | Servidor en la nube con TLS, *proxy* inverso, copias automáticas fuera del servidor |

### 2.3 Funciones principales

1. Gestión del catálogo de flota, dueños y personal.
2. Apertura de jornada con disponibilidad, gasolina inicial y asignación de personal.
3. Venta de servicios por plan de tarifa y cobro en uno o varios medios de pago.
4. Cronómetro en vivo por moto, alertas por vencimiento y cobro automático del exceso.
5. Tanqueos, compras de gasolina, gastos de playa y novedades con fotografía.
6. Registro del servicio de dron.
7. Liquidación automática por moto y por beneficiario, preliminar y definitiva.
8. Arqueo por medio de pago, novedades de descuadre, cadena de firmas y bloqueo.
9. Tablero en tiempo real, reportes PDF y Excel, consulta del dueño.
10. Configuración versionada de tarifas y porcentajes, usuarios, roles y auditoría.

### 2.4 Características de los usuarios

| Rol | Nivel técnico | Frecuencia | Contexto |
|---|---|---|---|
| Administrador | Medio | Diaria, en oficina | Configura, supervisa y aprueba. Responsable final del cierre. |
| Secretaria / Caja | Medio | Diaria | Registra pagos, concilia la caja y prepara el cierre. |
| Jefe de playa | Básico a medio | Diaria, en playa | Abre la jornada, asigna motos y personal, autoriza salidas, firma la revisión. |
| Planillero(a) | Básico | Diaria, en playa | Controla tiempos, registra tanqueos y novedades. |
| Motorista | Básico | Diaria, en playa | Marca salida y llegada de sus servicios, reporta novedades, consulta su pago. |
| Vendedor | Básico | Diaria, en playa | Registra ventas y cobros, consulta sus ventas. |
| Dueño de moto | Básico | Ocasional | Consulta la liquidación de sus motos. |

### 2.5 Entorno operativo

- Navegadores: Chrome y Edge (últimas 2 versiones), Safari iOS 16+, Chrome Android 10+, Firefox (últimas 2 versiones).
- Resolución mínima: 360 × 640 px (móvil); 1280 × 720 px (escritorio).
- Conectividad en playa: datos móviles 3G/4G con cortes de hasta 60 minutos.
- Servidor: Linux con Node.js 22 LTS, PostgreSQL 16+, almacenamiento de objetos y TLS.
- Zona horaria del negocio: `America/Bogota`.

### 2.6 Restricciones de diseño

| Id | Restricción |
|---|---|
| RD-01 | Aplicación web responsive única, instalable como PWA. No hay aplicaciones nativas. |
| RD-02 | Base de datos PostgreSQL. Fechas y horas en `TIMESTAMPTZ`; la jornada se identifica por fecha local de `America/Bogota`. |
| RD-03 | Interfaz con Tailwind CSS 3, tipografía Inter e iconos Material Symbols Outlined, según la sección 7. |
| RD-04 | Toda regla de cálculo (porcentajes, tarifas, tramos) es un parámetro versionado por fecha de vigencia. No se codifica en duro. |
| RD-05 | Ningún registro de una jornada cerrada se modifica ni se borra físicamente. Las correcciones pasan por reapertura auditada (RF-038). |
| RD-06 | Toda autorización se valida en el servidor; la interfaz solo oculta lo que el rol no puede hacer. |
| RD-07 | Montos en COP con 2 decimales en base de datos y redondeo a peso entero según RN-20. |
| RD-08 | Interfaz y reportes en español (Colombia). |
| RD-09 | Plazo de construcción de 3 semanas (F-2). Las funcionalidades de prioridad Baja no entran en ese plazo. |

### 2.7 Supuestos y dependencias

| Id | Supuesto |
|---|---|
| S-01 | Hay una sola jornada por fecha calendario; la operación no cruza la medianoche. |
| S-02 | Cada moto tiene un único dueño vigente. |
| S-03 | Un servicio usa una sola moto, un solo bloque de tarifa y, opcionalmente, minutos adicionales contratados. Si el cliente quiere más tiempo después de salir, el exceso se cobra por minuto adicional o se registra un servicio nuevo. |
| S-04 | Las motos no tienen motorista fijo: los motoristas rotan. La comisión de todas las motos del día se junta y se divide en partes iguales entre los motoristas de la lista del día, sin importar cuántos alquileres atendió cada uno ni si solo entregó la moto (F-9). Las jornadas abiertas antes de la v1.6 conservan el reparto en proporción a la venta que atendió cada uno. |
| S-05 | Una fracción de minuto de exceso cuenta como minuto completo (redondeo hacia arriba). Tolerancia por defecto: 0 minutos (parámetro). |
| S-06 | Los costos de gasolina, otros gastos de playa, planillera y almuerzo se cargan a cada moto y se liquidan por moto y por jornada, igual que en la planilla. Confirmado por el cliente (F-6, P-F). |
| S-07 | El fondo de mantenimiento es una bolsa común de la flota (F-7, P-K): su saldo es uno solo. El Sistema conserva lo que aporta cada moto como detalle informativo. |
| S-08 | El cliente suministra los datos de motos, dueños, personal y cuentas bancarias antes de la semana 1. |
| S-09 | El negocio dispone de al menos un celular con cámara y datos móviles por cada rol de playa activo. |
| S-10 | Las transferencias a dueños y motoristas se hacen por fuera del Sistema (banca en línea); el Sistema registra la referencia. |
| S-11 | Los tanqueos se registran en galones y se cargan a la moto al precio fijo. El precio real del día lo confirma la secretaria: el Sistema le sugiere el promedio ponderado de las compras de la jornada (valor ÷ galones) o, si no hubo compras, el precio de la última compra registrada. |

### 2.8 Puntos pendientes de validación con el cliente

Las respuestas del cliente al cuestionario (F-4) resolvieron las ocho preguntas iniciales y dejaron dudas de interpretación. El cliente respondió las ocho (P-A a P-H) el 7-dic-2026 y corrigió ese mismo día su respuesta a P-B (F-6). Las dudas que dejaron abiertas esas respuestas (P-I a P-L) las respondió también el 7-dic-2026 (F-7).

**2.8.1 Puntos resueltos (F-6 y F-7)**

| Id | Pregunta | Respuesta del cliente | Dónde se aplica |
|---|---|---|---|
| P-A | ¿Hay otros bloques de tarifa además de 15 y 60 minutos? ¿Cómo se cobra un servicio de 90 minutos? | Solo hay dos bloques fijos: 15 y 60 minutos. Después, cada minuto vale $8.000. El único descuento es el de 60 minutos a $400.000; todo otro minuto vale $8.000. Un servicio de 90 minutos es el bloque de 60 más 30 minutos a $8.000: $640.000. | RN-01, RN-02, RF-010, RF-011, RF-053 |
| P-B | ¿El 10 % de mantenimiento se le resta al motorista? ¿Para quién es? | Lo asume el motorista: se le descuenta de su 20 % (en el ejemplo recibe $46.000 − $4.600 = $41.400). Se acumula día a día como un rubro independiente para pagar después el mantenimiento de las motos. Corrige una primera respuesta que lo descontaba al dueño. | RN-08, RN-09, RF-035 |
| P-C | ¿El pago de la planillera es por cada salida o por moto en el día? | Por moto, al final de la jornada. **Reemplazada el 30-dic-2026 (F-11):** se paga por el total de minutos del día, sumando todas las motos. | RN-07, RF-034 |
| P-D | ¿Qué es la «Diferencia gasolina»? | La gasolina se carga a la moto a un precio fijo de $17.500 por galón todos los días («Costo gasolina»). Como el precio real cambia, al final se compara: diferencia = precio fijo ($17.500) − precio real del día. Es un ingreso de la empresa y se va acumulando. | RN-08, RN-12, RF-023 a RF-025 |
| P-E | ¿Existe el rol de vendedor? ¿Qué es la tabla «Funcionario / Comisión / Ahorro / Firma»? | Es la tabla de pago de los motoristas. Funcionario: el motorista. Comisión: el pago del motorista (20 %). Ahorro: su aporte voluntario diario. Firma: la de cada motorista. No hay comisión de vendedor. | RN-11, RN-24, RF-064, RF-065 |
| P-F | ¿Los costos se cargan a cada salida o a la moto en el día? | Se cargan de manera individual a cada moto. | S-06, RN-08 |
| P-G | ¿El dinero del dron entra a la caja de la empresa? | Sí. Los cobros del dron se registran por medio de pago, suman al esperado de caja y el 80 % se liquida al operador. | RN-10, RN-13, RF-030 |
| P-H | Si los costos superan el neto (base de cálculo negativa), ¿quién asume la pérdida? | El ingreso del dueño. El motorista recibe $0 (no hay aporte al fondo) y el ingreso del dueño queda negativo. | RN-22, RF-037 |
| P-I | Un servicio de 120 minutos o más, ¿se cobra como el bloque de 60 más minutos a $8.000 o como bloques de 60 repetidos? | Cada 60 minutos completos se cobran como otro bloque de $400.000; los minutos que sobran, a $8.000 (120 min = $800.000; 150 min = $1.040.000). El exceso al regresar sigue a $8.000 el minuto. | RN-01 (`tarifa.repite_bloque_60 = true`), CP-23 |
| P-J | Planillera: ¿cómo se cuenta una hora siguiente incompleta? ¿Minutos cobrados o reales? | La hora incompleta cuenta como completa (250 min = $65.000). Se cuentan los minutos cobrados de la moto en el día (contratados más exceso cobrado). **Reemplazada en parte el 30-dic-2026 (F-11):** la hora incompleta se paga por la fracción; se siguen contando los minutos cobrados. | RN-07 (`planillera.redondeo_hora = 'proporcional'`) |
| P-K | El fondo de mantenimiento, ¿por moto o bolsa común? | Bolsa común para todas las motos. Si el fondo no alcanza para una reparación, la diferencia la asume el ingreso del dueño. | S-07, RF-035, vistas de 6.5 |
| P-L | El ahorro voluntario, ¿lo retiene la empresa o solo se anota? | La empresa lo retiene: lo descuenta de la transferencia y lo guarda a nombre del motorista. Se entrega en cualquier momento a solicitud del motorista, con mínimo un día de anticipación. | RN-15, RN-23, RN-24, RF-064, RF-066 (`motorista.retiene_ahorro = true`) |

**2.8.2 Detalles abiertos**

No quedan dudas de interpretación del cuestionario. Quedan tres detalles que no bloquean la construcción:

| Id | Detalle | Mientras se define |
|---|---|---|
| P-M | Faltante del fondo de mantenimiento (P-K): cuándo y cómo se descuenta del ingreso del dueño (en su liquidación del día de la reparación u otro modo) y si es siempre el dueño de la moto reparada. | No aplica todavía: los usos del fondo son del módulo de mantenimiento, fuera del alcance (1.2). |
| P-N | El ahorro del día no puede superar el pago neto del motorista, porque se descuenta de su transferencia (P-L). Interpretación del autor, pendiente de confirmar con el cliente. | El Sistema rechaza un ahorro mayor que el pago neto (RF-064) y el motor no liquida una jornada en esa condición. |
| P-O | Reparto de la planillera en partes de $5.000 y de un almuerzo por moto, en el orden de la lista (RN-28). Se dedujo de dos planillas; con ese orden, las primeras motos de la lista asumen siempre un poco más. Tampoco se ha confirmado que la media hora empezada se pague completa. | El Sistema propone ese reparto y la oficina lo puede ajustar antes del cierre (RF-076). |

El precio real del día cuando hubo varias compras (promedio ponderado) o ninguna (última compra) es un supuesto operativo (S-11), no un punto pendiente: la secretaria lo confirma o corrige cada día.

---

## 3. Roles, perfiles y matriz de permisos (RBAC)

### 3.1 Descripción de roles

| Código | Rol | Experiencia | Responsabilidades |
|---|---|---|---|
| ADM | Administrador | Oficina y playa | Configura tarifas, porcentajes, catálogos y usuarios. Monitorea en vivo. Autoriza anulaciones y reaperturas. Aprueba novedades con ajuste de valor. Aprueba y bloquea el cierre. Exporta reportes. Consulta la auditoría. |
| SEC | Secretaria / Caja | Oficina | Registra pagos y gastos. Hace el arqueo por medio de pago, adjunta soportes y concilia la caja. Registra las transferencias diarias a beneficiarios. Exporta reportes diarios. |
| JP | Jefe de playa | Playa | Abre la jornada, habilita motos, registra gasolina inicial, asigna motoristas y planillera. Vende y cobra. Autoriza salidas y corrige horas con motivo. Aprueba tanqueos. Revisa y firma tiempos, tanqueos y novedades al cierre. |
| PLA | Planillero(a) | Playa | Registra ventas y cobros, marca salidas y llegadas, registra tanqueos, gastos y novedades con foto. Consulta su pago diario. |
| MOT | Motorista | Playa | Marca salida y llegada de los servicios asignados, reporta novedades, consulta sus servicios y su pago diario. |
| VEN | Vendedor | Playa | Registra ventas y cobros, reporta novedades, consulta sus ventas. |
| DUE | Dueño de moto | Consulta | Consulta servicios, liquidaciones y reportes **solo de sus motos**. Descarga su PDF diario. |

Un usuario tiene **un** rol. El administrador puede operar cualquier pantalla de playa. Los motoristas, planilleros y vendedores son además **empleados**; los motoristas y la planillera son beneficiarios de pagos, y el vendedor no recibe pago en la liquidación (F-6, P-E); los dueños son **dueños** (beneficiarios). Un empleado o dueño puede existir sin usuario de acceso.

### 3.2 Convenciones de la matriz

| Letra | Permiso |
|---|---|
| **C** | Crear |
| **L** | Leer |
| **A** | Actualizar (solo mientras la jornada esté abierta y el registro no esté anulado) |
| **N** | Anular (marca de anulación con motivo; nunca borrado físico) |
| **P** | Aprobar / firmar |
| **E** | Exportar (PDF / Excel) |
| **(p)** | Limitado a registros propios: los que creó, los asignados a él o, para el dueño, los de sus motos |
| **—** | Sin acceso |

### 3.3 Matriz de permisos por módulo

| Módulo | ADM | SEC | JP | PLA | MOT | VEN | DUE |
|---|---|---|---|---|---|---|---|
| M01 Configuración (tarifas, porcentajes, tramos, catálogos) | C L A N E | L | L | L (tarifas) | — | L (tarifas) | — |
| M02 Usuarios y roles | C L A N | — | — | — | — | — | — |
| M03 Flota (motos) | C L A N E | C L A E | L | L | L | L | L (p) |
| M04 Dueños | C L A N E | C L A E | L | — | — | — | L (p) |
| M05 Personal (empleados) | C L A N | C L A | L | — | — | — | — |
| M06 Jornada (apertura y asignaciones) | C L A | L | C L A | L | L | L | — |
| M07 Servicios (ventas) | C L A N E | C L A E | C L A | C L A | L (p) | C L (p) A (p) | L (p) |
| M08 Cobros (pagos de clientes) | C L A N E | C L A E | C L | C L | — | C L (p) | — |
| M09 Control de tiempo (salida, llegada, corrección) | L A | L | C L A | C L | C L (p) | L | — |
| M10 Gasolina (tanqueos y compras) | C L A N P E | C L E | C L P | C L | — | — | L (p) |
| M11 Gastos de playa | C L A N P E | C L A | C L | C L | — | — | L (p) |
| M12 Novedades | C L A N P E | C L | C L P | C L | C L (p) | C L (p) | L (p) |
| M13 Dron | C L A N E | C L A | C L | L | — | — | — |
| M14 Caja (arqueo y conciliación) | L P E | C L A E | L | — | — | — | — |
| M15 Cierre del día (firmas) | L P | C L P | L P | — | — | — | — |
| M16 Liquidaciones, transferencias, ahorro y firma de motoristas | L A P E | L A E | L A | L (p) | L A P (p) | — | L (p) E (p) |
| M17 Tablero y reportes | L E | L E | L | — | L (p) | L (p) | L (p) E (p) |
| M18 Auditoría | L E | — | — | — | — | — | — |
| M19 Reapertura de jornada | C P | — | — | — | — | — | — |

### 3.4 Reglas de acceso transversales

1. **Quien opera registra, quien supervisa aprueba**: ningún usuario aprueba una novedad, un tanqueo o un cierre que él mismo registró, salvo el administrador cuando sea el único usuario con ese permiso activo, lo que queda marcado en la auditoría. Las devoluciones de dinero al cliente son la excepción: el administrador las registra y las resuelve solo (RF-074).
2. La secretaria **prepara** el cierre (concilia); el jefe de playa **revisa y firma**; el administrador **aprueba y bloquea** (RF-043).
3. Las anulaciones de servicios y pagos requieren rol ADM o una autorización de ADM con su contraseña en el mismo dispositivo (RF-014). Esto rige también para la secretaria: la matriz 3.3 no le da permiso de anular cobros por sí sola (v1.3).
4. El alcance «(p)» se aplica en la API mediante filtros obligatorios por `usuario_id`, `empleado_id` o `dueno_id`; nunca solo en la interfaz.
5. Un usuario inactivo o bloqueado pierde la sesión en el siguiente intercambio con la API (máximo 15 minutos, vida del *token* de acceso).
6. Los permisos se asignan por rol. Cambiar la matriz requiere una versión nueva del Sistema; no se configuran permisos por usuario.

---

## 4. Requerimientos funcionales

Cada requerimiento indica prioridad, roles, tablas de la sección 6 y pantallas de la sección 7 con las que se relaciona. Las reglas de cálculo citadas (`RN-nn`) están en la sección 5.

### 4.1 Gestión de flota, dueños y personal

#### RF-001 · Registrar y editar dueño
- **Prioridad:** Alta · **Roles:** ADM, SEC · **Tablas:** `dueno` · **Pantalla:** O-13
- **Descripción:** Registrar a cada dueño con nombre completo, tipo y número de documento, teléfono, correo y datos de la cuenta para transferencias (banco, tipo de cuenta, número). Permite editar e inactivar.
- **Validaciones:**
  - Nombre obligatorio (3 a 120 caracteres).
  - Tipo de documento en {CC, CE, NIT, PP}.
  - La combinación tipo + número es única.
  - Teléfono colombiano de 10 dígitos que empieza por 3, o fijo de 7 a 10 dígitos.
  - Correo con formato válido (opcional).
  - Tipo de cuenta en {ahorros, corriente, billetera}. Si se informa el banco, el número de cuenta es obligatorio.
  - No se puede inactivar un dueño con motos activas.
- **Criterios de aceptación:**
  - *Dado* un administrador en Dueños, *cuando* registra un dueño con documento CC 12345678 ya existente, *entonces* el Sistema rechaza el registro con el mensaje «Ya existe un dueño con ese documento».
  - *Dado* un dueño con dos motos activas, *cuando* la secretaria intenta inactivarlo, *entonces* el Sistema lo impide e indica las motos que debe reasignar o inactivar primero.
  - *Dado* un dueño editado, *cuando* se guarda, *entonces* la bitácora de auditoría registra los valores anteriores y nuevos.

#### RF-002 · Registrar y editar moto
- **Prioridad:** Alta · **Roles:** ADM, SEC · **Tablas:** `moto` · **Pantalla:** O-12
- **Descripción:** Registrar cada moto con nombre único (catálogo canónico), código corto, dueño, matrícula, marca, modelo, año, capacidad del tanque en galones, horómetro inicial y, opcionalmente, un porcentaje de empresa propio que reemplaza al global.
- **Validaciones:**
  - El nombre es único sin distinguir mayúsculas ni espacios repetidos: «Miss Nataly II» y «MISS NATALY II» son el mismo.
  - Código de 2 a 10 caracteres alfanuméricos, único.
  - Dueño activo obligatorio.
  - Capacidad del tanque > 0.
  - Horómetro ≥ 0.
  - Año entre 1990 y el año actual + 1.
  - Porcentaje propio entre 0 y 100, o vacío.
- **Criterios de aceptación:**
  - *Dado* que existe «MISS NATALY II», *cuando* se intenta registrar «Miss  Nataly II», *entonces* el Sistema lo rechaza por nombre duplicado.
  - *Dado* una moto con porcentaje propio de 25 %, *cuando* se liquida una jornada, *entonces* el ingreso de la empresa de esa moto se calcula al 25 % y el resto de motos al porcentaje global.
  - *Dado* el arranque del Sistema, *cuando* se cargan los datos iniciales, *entonces* existen ESCORPION II, MELISSA I, MISS NATALY II, DEREK y CELI con sus dueños.

#### RF-003 · Gestionar disponibilidad de la moto
- **Prioridad:** Alta · **Roles:** ADM, SEC, JP · **Tablas:** `moto`, `jornada_moto` · **Pantallas:** O-12, M-02
- **Descripción:** Marcar una moto como activa o inactiva en el catálogo y, dentro de la jornada, como disponible, en mantenimiento o fuera de servicio, con observación. Los estados «en el agua» y «tanqueando» los asigna el Sistema.
- **Validaciones:**
  - Una moto en el agua no puede pasar a mantenimiento ni a fuera de servicio.
  - Una moto inactiva no aparece en la apertura de jornada.
  - La observación es obligatoria al marcar mantenimiento o fuera de servicio.
- **Criterios de aceptación:**
  - *Dado* CELI en mantenimiento, *cuando* un vendedor abre «Nuevo alquiler», *entonces* CELI no aparece como seleccionable.
  - *Dado* DEREK en el agua, *cuando* el jefe de playa intenta marcarla fuera de servicio, *entonces* el Sistema lo impide hasta registrar la llegada.

#### RF-004 · Registrar personal
- **Prioridad:** Alta · **Roles:** ADM, SEC · **Tablas:** `empleado`, `usuario` · **Pantalla:** O-14
- **Descripción:** Registrar a jefes de playa, planilleros(as), motoristas y vendedores con documento, teléfono, cargo y cuenta para transferencias. Opcionalmente, vincular un usuario de acceso.
- **Validaciones:**
  - Documento único.
  - Cargo en {jefe_playa, planillero, motorista, vendedor}.
  - Un empleado se vincula como máximo a un usuario, y el rol del usuario coincide con el cargo.
  - No se puede inactivar a un empleado asignado a una jornada abierta.
- **Criterios de aceptación:**
  - *Dado* un motorista sin usuario, *cuando* el jefe de playa lo asigna a una moto, *entonces* el Sistema lo permite y lo liquida como beneficiario, aunque no inicie sesión.
  - *Dado* un empleado con cargo «motorista», *cuando* se le vincula un usuario con rol «vendedor», *entonces* el Sistema lo rechaza.

#### RF-005 · Consultar catálogos
- **Prioridad:** Media · **Roles:** según la matriz 3.3 · **Pantallas:** O-12, O-13, O-14, D-01
- **Descripción:** Listar motos, dueños y personal con búsqueda por nombre o documento, filtro por estado y paginación. Exportar a Excel. El dueño solo ve sus motos.
- **Validaciones:**
  - Tamaño de página de 10, 25 o 50.
  - La exportación respeta los filtros aplicados.
- **Criterios de aceptación:**
  - *Dado* un dueño con una moto, *cuando* consulta la flota, *entonces* solo ve esa moto, y una solicitud directa a la API por otra moto devuelve 403.

### 4.2 Apertura de jornada

#### RF-006 · Abrir jornada
- **Prioridad:** Alta · **Roles:** JP, ADM · **Tablas:** `jornada`, `jornada_moto`, `parametro` · **Pantalla:** M-03
- **Descripción:** Crear la jornada del día (fecha local) con un asistente de tres pasos:
  1. Confirmar las motos disponibles.
  2. Registrar el nivel inicial de gasolina de cada moto (0–100 %) y su horómetro, con la foto (RF-071).
  3. Marcar los motoristas que trabajan hoy y elegir la planillera de la jornada.

  Al abrir, el Sistema congela una copia de los parámetros vigentes (`parametros_snapshot`) que usará la liquidación de esa jornada.
- **Validaciones:**
  - Solo una jornada por fecha.
  - No se puede abrir una jornada si la anterior no está cerrada; el administrador puede forzarlo con motivo, y queda una alerta en el tablero.
  - Al menos una moto disponible.
  - Gasolina inicial entera entre 0 y 100.
  - Con `horometro.obligatorio = true`, el horómetro y su foto en todas las motos.
  - Al menos un motorista en la lista del día. Las motos no se asignan a ninguno.
- **Criterios de aceptación:**
  - *Dado* que no existe jornada para hoy, *cuando* el jefe de playa completa el asistente, *entonces* la jornada queda «abierta», las motos quedan «disponible» y todos los dispositivos conectados ven el cambio en menos de 2 segundos.
  - *Dado* que ya existe la jornada de hoy, *cuando* otro usuario intenta abrirla, *entonces* el Sistema lo lleva a la jornada existente.
  - *Dado* un cambio de porcentaje de empresa con vigencia desde mañana, *cuando* se abre la jornada de hoy, *entonces* el snapshot conserva el porcentaje anterior.

#### RF-007 · Reasignar personal durante la jornada
- **Prioridad:** Media · **Roles:** JP, ADM · **Tablas:** `jornada_motorista`, `jornada`, `servicio` · **Pantallas:** M-02, M-06, O-03, O-05
- **Descripción:** Agregar o quitar motoristas de la lista del día, cambiar la planillera de la jornada, y definir o corregir quién atendió un alquiler después de la salida.
- **Validaciones:**
  - La lista se cambia hasta que la jornada se cierra, con señal y con la versión vigente de la jornada. Queda en la auditoría.
  - No se quita a un motorista que ya atendió un alquiler de la jornada. Al quitarlo, su ahorro del día queda en $0 y su firma, sin efecto.
  - Cambiar la lista cambia la parte de todos: deja sin efecto las firmas dadas.
  - Quién atendió un alquiler se corrige con la jornada «abierta» y solo entre los motoristas de la lista.
- **Criterios de aceptación:**
  - *Dado* una jornada con tres motoristas y una bolsa de $300.000, *cuando* el jefe de playa agrega un cuarto, *entonces* la parte de cada uno pasa de $100.000 a $75.000.

### 4.3 Alquileres y cobros

#### RF-010 · Crear servicio de alquiler
- **Prioridad:** Alta · **Roles:** VEN, PLA, JP, SEC, ADM · **Tablas:** `servicio` · **Pantallas:** M-04, O-04
- **Descripción:** Registrar un servicio eligiendo el bloque de tarifa (15 o 60 minutos), los minutos adicionales contratados (opcional, por defecto 0) y, opcionalmente, el vendedor, el nombre y teléfono del cliente y el número de personas (1 a 3). El Sistema calcula el valor contratado según RN-01 y crea el servicio en estado «vendido». El identificador lo genera el dispositivo (UUID) para permitir la operación sin conexión. La moto no se pide: el servicio queda en la fila de espera (RF-070) y la moto se elige al marcar la salida (RF-017).
- **Validaciones:**
  - Jornada abierta. No hace falta que haya una moto disponible.
  - Plan activo y vigente en la fecha de la jornada.
  - Minutos adicionales enteros entre 0 y 480.
  - Si se elige el bloque de 15 minutos y el tiempo total contratado queda entre 51 y 59 minutos, el Sistema sugiere el bloque de 60, que cuesta menos ($400.000); quien vende decide.
  - No se pide motorista: se define al marcar la salida (RF-017).
  - El vendedor es el usuario que registra si su rol es VEN; los demás roles pueden elegirlo.
  - Teléfono del cliente con 10 dígitos (opcional).
  - Número de personas entre 1 y 3.
- **Criterios de aceptación:**
  - *Dado* el plan de 60 minutos a $400.000, *cuando* el vendedor crea el servicio, *entonces* queda en «vendido» con valor del plan $400.000, sin moto y con su turno en la fila de espera.
  - *Dado* un cliente que pide 90 minutos, *cuando* se vende el bloque de 60 con 30 minutos adicionales, *entonces* el servicio queda con 90 minutos contratados y valor $400.000 + 30 × $8.000 = $640.000.
  - *Dado* un servicio creado sin conexión, *cuando* el dispositivo recupera la señal, *entonces* el servicio aparece en el servidor con el mismo identificador y sin duplicarse aunque el envío se repita.

#### RF-011 · Calcular el valor del servicio
- **Prioridad:** Alta · **Roles:** Sistema · **Tablas:** `servicio`, `plan_tarifa`, `parametro`
- **Descripción:** Calcular automáticamente el valor total de cada servicio como la suma del valor del plan, el valor de los minutos adicionales contratados (RN-01), el valor del exceso (RN-02) y los ajustes aprobados por novedad (RN-04). Recalcularlo cuando cambien la llegada o los ajustes.
- **Validaciones:**
  - El valor del plan y el del minuto adicional se copian al servicio en el momento de la venta y no cambian si luego cambia la tarifa.
  - El valor total nunca es negativo.
- **Criterios de aceptación:**
  - *Dado* un servicio de 15 minutos ($120.000) que regresa a los 19 min 10 s, *cuando* se registra la llegada, *entonces* el exceso es de 5 minutos (redondeo hacia arriba, tolerancia 0) y el valor total es $120.000 + 5 × $8.000 = $160.000.
  - *Dado* un servicio de 90 minutos contratados ($640.000) que regresa a los 92 min 30 s, *cuando* se registra la llegada, *entonces* el exceso es de 3 minutos y el valor total es $640.000 + $24.000 = $664.000.

#### RF-012 · Registrar cobro
- **Prioridad:** Alta · **Roles:** VEN, PLA, JP, SEC, ADM · **Tablas:** `pago` · **Pantallas:** M-05, O-05
- **Descripción:** Registrar uno o varios pagos de un servicio (pago mixto), cada uno con medio de pago (Efectivo, Davivienda, Nequi, Daviplata, Bancolombia, Datáfono u otros configurados), valor y referencia. Cuando la suma de pagos alcanza el valor total, el servicio pasa de «vendido» a «pagado». Para el efectivo, el Sistema calcula el cambio a devolver a partir del valor recibido. Si el alquiler lleva dron (RF-030), el saldo y el cobro incluyen los dos valores.
- **Validaciones:**
  - Valor > 0.
  - En las pantallas se eligen una o varias formas de pago con el valor de cada una, y la suma debe ser **igual** al saldo para confirmar (F-11). La API registra cada forma de pago por aparte y rechaza la que supere el saldo.
  - Si una de las formas de pago falla, las ya registradas se conservan, la pantalla dice cuáles son y solo se reintenta la que falta.
  - La referencia es obligatoria en medios que la exigen (todos menos efectivo), con 4 a 60 caracteres.
  - Una referencia no se repite en el mismo medio (salvo pagos anulados).
  - No se registran pagos en servicios anulados ni en jornadas cerradas.
- **Criterios de aceptación:**
  - *Dado* un servicio de $400.000, *cuando* se registran $250.000 en efectivo y $150.000 por Nequi con referencia «M123456», *entonces* el servicio queda «pagado» con dos pagos y el saldo es $0.
  - *Dado* un pago por Nequi con referencia «M123456» ya usada hoy, *cuando* se intenta registrar otro con la misma referencia, *entonces* el Sistema lo rechaza con «Referencia ya registrada».
  - *Dado* un pago en efectivo de $400.000 con $500.000 recibidos, *cuando* se confirma, *entonces* el Sistema muestra «Cambio: $100.000» y guarda el pago por $400.000.

#### RF-013 · Adjuntar comprobante de pago
- **Prioridad:** Media · **Roles:** VEN, PLA, JP, SEC, ADM · **Tablas:** `pago`, `archivo` · **Pantalla:** M-05
- **Descripción:** Adjuntar la foto o captura del comprobante de una transferencia o del voucher del datáfono.
- **Validaciones:**
  - Formatos JPEG, PNG, WEBP o PDF.
  - Hasta 10 MB antes de la compresión en el dispositivo (RNF-22).
  - Un comprobante por pago.
- **Criterios de aceptación:**
  - *Dado* un pago por Daviplata, *cuando* se adjunta la captura sin conexión, *entonces* la imagen queda en cola y se sube al recuperar la señal, sin bloquear la salida de la moto.

#### RF-014 · Anular servicio o pago
- **Prioridad:** Alta · **Roles:** ADM (o autorización de ADM) · **Tablas:** `servicio`, `pago` · **Pantallas:** O-05, M-06
- **Descripción:** Anular un servicio o un pago con motivo. Un servicio anulado no suma a ventas ni a liquidaciones. Sus pagos se anulan en cascada; si hubo dinero recibido, se registra la devolución como novedad. Si quien anula no es ADM, el Sistema pide usuario y contraseña de un administrador en el mismo dispositivo.
- **Validaciones:**
  - Motivo obligatorio de 15 a 500 caracteres.
  - No se anula un servicio en el agua: primero se registra la llegada.
  - No se anula nada en una jornada cerrada: primero se reabre (RF-038).
  - La autorización de ADM no se acepta si el administrador está inactivo o bloqueado.
- **Criterios de aceptación:**
  - *Dado* un servicio pagado de $120.000 que no salió al agua, *cuando* el administrador lo anula con motivo «Cliente desistió antes de salir, se devolvió efectivo», *entonces* el servicio pasa a «anulado», el pago queda anulado, la moto vuelve a «disponible» y la auditoría guarda quién, cuándo y por qué.
  - *Dado* un planillero sin autorización, *cuando* intenta anular, *entonces* el Sistema solicita las credenciales de un administrador y, sin ellas, no anula.

#### RF-015 · Consultar servicios
- **Prioridad:** Alta · **Roles:** según la matriz 3.3 · **Tablas:** `servicio`, `pago` · **Pantalla:** O-04
- **Descripción:** Listar los servicios de una jornada o de un rango de fechas. Filtros: moto, estado, motorista, vendedor, medio de pago y «con novedad». Columnas: hora de venta, moto, plan, motorista, salida, llegada, minutos reales, exceso, alquiler, dron, pagado, saldo y estado. Del día en curso muestra también, por moto, las salidas y el tiempo total de uso. Se puede abrir el detalle con el historial de estados y exportar a Excel.
- **Validaciones:**
  - El rango es de máximo 31 días en pantalla y 366 días en exportación.
- **Criterios de aceptación:**
  - *Dado* el filtro «estado = en el agua», *cuando* una moto registra llegada en otro dispositivo, *entonces* la fila desaparece del listado en menos de 2 segundos sin recargar la página.

#### RF-016 · Modificar servicio antes de la salida
- **Prioridad:** Media · **Roles:** JP, PLA, SEC, ADM, VEN (p) · **Tablas:** `servicio` · **Pantallas:** M-06, O-05
- **Descripción:** Cambiar el plan o los minutos adicionales contratados (y la moto, si ya la tiene) de un servicio en estado «vendido» o «pagado» antes de marcar la salida. Si el cambio modifica el valor, se recalcula el saldo; si queda saldo a favor del cliente, se registra la devolución como novedad.
- **Validaciones:**
  - Solo en estados «vendido» o «pagado».
  - La nueva moto debe estar disponible.
- **Criterios de aceptación:**
  - *Dado* un servicio pagado de 15 minutos ($120.000), *cuando* el cliente cambia al plan de 60 minutos, *entonces* el servicio vuelve a «vendido» con saldo de $280.000 hasta cobrar la diferencia.

#### RF-067 · Contrato de alquiler firmado
- **Prioridad:** Alta · **Roles:** quien registra ventas (M07 C): VEN (p), PLA, JP, SEC, ADM; el texto lo cambia ADM (M01) · **Tablas:** `contrato`, `contrato_persona`, `contrato_plantilla` · **Pantallas:** M-04, M-06, O-05, O-21
- **Descripción:** Al registrar el alquiler se diligencia el contrato: datos de quien contrata (nombre, documento, celular, dirección, ciudad, hospedaje) y de hasta dos acompañantes (nombre, edad, documento, celular), si se usará el dron (Sí/No) y su valor, el tiempo y el valor contratados. El cliente lee el texto en la pantalla y firma dibujando con el dedo. La venta y el contrato se guardan juntos, con número consecutivo.
- **Validaciones:**
  - Con el parámetro `contrato.obligatorio` en verdadero, no se registra la venta sin contrato.
  - Quien contrata es mayor de edad y firma; el acompañante adulto firma; el menor puede ir sin firma.
  - Con dron, el valor es mayor que cero. Al guardar el contrato se crea su registro de dron (RF-030), que se cobra junto con el alquiler.
  - Un menor de edad no contrata: contrata y firma un adulto, y el menor va como acompañante. El Sistema pide qué motorista lo acompañó, al vender o al marcar la salida; se puede definir después.
  - Antes de registrar la llegada se pueden agregar, corregir o quitar acompañantes. Exige señal. Cada cambio guarda una revisión nueva con sus firmas y su huella; lo firmado antes no se modifica. Con la llegada registrada ya no se cambian.
  - Si cambian el tiempo, el valor o el dron antes de guardar, se firma de nuevo. Lo guardado no se edita ni se borra; queda la huella SHA-256.
  - El tiempo total (contratado más exceso cobrado) se pone al registrar la llegada: el contrato pasa de «en curso» a «cerrado». Una venta anulada deja el contrato «anulado».
  - El PDF se genera al pedirlo y no se guarda. Los datos y las firmas se borran con la anonimización de los 24 meses (RNF-17).
- **Criterios de aceptación:**
  - *Dado* un alquiler de 15 minutos ampliado a 30, *cuando* se registra la llegada a tiempo, *entonces* el contrato cerrado muestra 15 minutos iniciales y 30 de tiempo total.
  - *Dado* un alquiler en el agua, *cuando* se agrega un acompañante con su firma, *entonces* el contrato lo muestra; *cuando* la llegada ya está registrada, *entonces* el Sistema no lo permite.

#### RF-068 · Ampliar el tiempo contratado
- **Prioridad:** Alta · **Roles:** quien registra ventas · **Tablas:** `servicio` · **Pantallas:** M-06, O-05
- **Descripción:** Sumar minutos a un servicio vendido, pagado o en el agua, antes de registrar la llegada. Los minutos se cobran con la tarifa de la venta (RN-01) y quedan como saldo. El cronómetro y las alertas usan el tiempo nuevo. Funciona sin conexión.
- **Validaciones:**
  - Solo suma minutos, hasta 480 adicionales. Con la llegada registrada, se hace otro alquiler con su contrato.
- **Criterios de aceptación:**
  - *Dado* un servicio de 15 minutos pagado y en el agua, *cuando* se amplía 15 minutos, *entonces* queda en 30 minutos, con valor de $240.000 y saldo de $120.000.

#### RF-069 · Recargo por medio de pago
- **Prioridad:** Alta · **Roles:** los de RF-012; el porcentaje lo cambia ADM · **Tablas:** `medio_pago`, `pago` · **Pantallas:** M-05, O-05, O-08, O-09, O-16
- **Descripción:** Cada medio de pago tiene un recargo en porcentaje: 8 % en el datáfono y 0 % en los demás. Al cobrar, el Sistema muestra el recargo y el total que se marca en el datáfono (RN-25).
- **Criterios de aceptación:**
  - *Dado* un saldo de $120.000, *cuando* se paga con datáfono, *entonces* se cobran $129.600, el saldo queda en $0 y la venta sigue en $120.000.

#### RF-070 · Fila de espera y reservas
- **Prioridad:** Alta · **Roles:** quien registra ventas (M07 C); la salida, los de RF-017 · **Tablas:** `servicio` (`es_reserva`, `moto_id` nulo), `contrato` · **Pantallas:** M-02, M-04, M-06, O-03, O-05
- **Descripción:** Los alquileres sin moto forman una fila en orden de llegada. La reserva se registra con los mismos datos de la venta, contrato y firmas incluidos, y se paga al reservar o al salir, según decida quien atiende. M-02 y O-03 muestran cada turno con el tiempo contratado, lo que debe y la hora estimada en que tendrá moto. Al registrar una llegada, el Sistema propone al primero de la fila para la moto que quedó libre y avisa que el tiempo va a empezar a correr; quien opera confirma, elige otro turno u otra moto, o cancela. Si la reserva debe, primero lleva al cobro. Al confirmar, la reserva pasa a alquiler en curso con su contrato.
- **Validaciones:**
  - Nada sale sin confirmar: el tiempo nunca empieza solo.
  - Una reserva sin pagos se retira de la fila con motivo (al menos 15 caracteres), sin autorización del administrador. Con pagos se anula (RF-014).
  - La jornada no se cierra con reservas pendientes (RF-042).
- **Criterios de aceptación:**
  - *Dado* una reserva pagada en el primer turno, *cuando* se registra la llegada de DEREK y se confirma, *entonces* la reserva queda «en el agua» en DEREK y su cronómetro empieza en ese momento.
  - *Dado* una reserva sin pagar, *cuando* le toca el turno, *entonces* el Sistema pide el cobro antes de marcar la salida.

### 4.4 Cronómetro y control en el agua

#### RF-017 · Marcar salida
- **Prioridad:** Alta · **Roles:** PLA, JP, MOT (p) · **Tablas:** `servicio`, `jornada_moto` · **Pantallas:** M-02, M-06
- **Descripción:** Marcar la salida de un servicio pagado. El Sistema registra la hora de salida (hora del servidor; si no hay conexión, la del dispositivo corregida según RNF-23), cambia el servicio a «en el agua» y la moto a «en el agua», e inicia el cronómetro en todos los dispositivos. Al marcarla se elige la moto, entre las disponibles; no se pide motorista. Si va un menor de edad, se elige el motorista que lo acompaña (RF-067).
- **Validaciones:**
  - El servicio está en estado «pagado» (saldo $0).
  - La moto está disponible en la jornada.
  - El motorista que acompaña al menor está en la lista del día.
  - Un motorista de la lista puede marcar la salida de un alquiler sin motorista, que queda a su nombre; no marca los de otro.
  - El parámetro `salida.permite_sin_pago` (por defecto `false`) permite salir con saldo solo a JP y ADM, con motivo.
  - Una moto no puede tener dos servicios en el agua al mismo tiempo; la base de datos lo garantiza con un índice único parcial.
- **Criterios de aceptación:**
  - *Dado* un servicio pagado en ESCORPION II, *cuando* el planillero marca la salida a las 10:00:00, *entonces* la tarjeta de la moto muestra «En el agua · 00:00 / 60′» y el tablero de oficina lo refleja en menos de 2 segundos.
  - *Dado* un servicio con saldo de $80.000, *cuando* un planillero intenta marcar la salida, *entonces* el Sistema lo impide con «Saldo pendiente: $80.000».

#### RF-018 · Cronómetro en vivo
- **Prioridad:** Alta · **Roles:** todos los de playa y oficina · **Pantallas:** M-02, M-06, O-03
- **Descripción:** Mostrar por cada moto en el agua el tiempo transcurrido, el tiempo restante y una barra de progreso. El cálculo se hace en el cliente con la hora de salida del servidor y la diferencia de reloj medida (RNF-23), de modo que el cronómetro sigue avanzando sin conexión.
- **Validaciones:**
  - El desfase entre dispositivos conectados es menor a 2 segundos.
  - Formato `mm:ss` hasta 59:59 y `h:mm:ss` desde una hora.
- **Criterios de aceptación:**
  - *Dado* un servicio de 15 minutos con salida a las 10:00:00, *cuando* son las 10:12:30, *entonces* todas las vistas muestran «12:30 / 15′ · faltan 2:30».
  - *Dado* un celular que pierde la señal, *cuando* pasan 5 minutos, *entonces* su cronómetro siguió avanzando sin congelarse.

#### RF-019 · Alertas de tiempo
- **Prioridad:** Alta · **Roles:** PLA, JP, MOT (p), ADM · **Tablas:** `notificacion` · **Pantallas:** M-02, O-03
- **Descripción:** Emitir alertas por cada servicio en el agua:
  - **Por vencer**, cuando falten `alerta.minutos_previos` minutos (por defecto 3): la tarjeta en ámbar, vibración y sonido de unos 3 segundos.
  - **Vencido**, al cumplirse el tiempo: la tarjeta en carmesí con el contador de exceso en vivo, sonido de unos 6 segundos y notificación al jefe de playa.
  - **Repetición**: desde la primera alerta, el sonido se repite cada `alerta.repetir_minutos` minutos (por defecto 1) hasta registrar la llegada. Al vencer suena de una vez, sin esperar la repetición.

  Las alertas se calculan en el dispositivo (funcionan sin señal) y además las emite el planificador del servidor a los dispositivos conectados.
- **Validaciones:**
  - El sonido se puede silenciar por dispositivo, nunca globalmente.
  - Los dos parámetros los cambia el administrador en O-16 y rigen desde la siguiente jornada.
  - El volumen lo pone el celular. M-12 tiene un botón para probar el sonido.
- **Criterios de aceptación:**
  - *Dado* un servicio de 15 minutos, *cuando* llega el minuto 12:00, *entonces* la tarjeta pasa a ámbar con «Faltan 3′» y el celular vibra.
  - *Dado* el mismo servicio, *cuando* llega el minuto 15:00 sin llegada registrada, *entonces* la tarjeta pasa a carmesí con «Vencido +0:01» incrementándose, y el jefe de playa recibe la notificación.

#### RF-020 · Marcar llegada y calcular el exceso
- **Prioridad:** Alta · **Roles:** PLA, JP, MOT (p) · **Tablas:** `servicio`, `jornada_moto` · **Pantalla:** M-06
- **Descripción:** Registrar la llegada del servicio. El Sistema calcula los minutos reales, los minutos de exceso y el valor del exceso (RN-02), cambia el servicio a «finalizado» y la moto a «disponible». Permite registrar una novedad en el mismo paso (RF-028).
- **Validaciones:**
  - La hora de llegada es posterior a la de salida.
  - Si el servicio dura más de 4 horas, el Sistema pide confirmación al registrar la llegada.
- **Criterios de aceptación:**
  - *Dado* un servicio de 60 minutos con salida a las 10:00:00, *cuando* se marca la llegada a las 10:58:40, *entonces* los minutos reales son 59, el exceso es 0 y el servicio queda «finalizado».
  - *Dado* el mismo servicio, *cuando* la llegada es a las 11:02:05, *entonces* los minutos reales son 63, el exceso es 3 minutos ($24.000) y el servicio queda con saldo de $24.000.

#### RF-021 · Cobrar el exceso
- **Prioridad:** Alta · **Roles:** VEN, PLA, JP, SEC, ADM · **Tablas:** `pago` · **Pantalla:** M-05
- **Descripción:** Al finalizar un servicio con exceso, el Sistema abre el cobro del saldo. Sigue el mismo procedimiento de RF-012 con concepto «exceso».
- **Validaciones:**
  - No se puede cerrar la caja con servicios finalizados que tengan saldo distinto de $0 (RF-042).
- **Criterios de aceptación:**
  - *Dado* un saldo de exceso de $24.000, *cuando* se cobra en efectivo, *entonces* el servicio queda saldado y el esperado de efectivo de la caja aumenta en $24.000.

#### RF-022 · Corregir horas de salida o llegada
- **Prioridad:** Media · **Roles:** JP, ADM · **Tablas:** `servicio` · **Pantallas:** M-06, O-05
- **Descripción:** Corregir la hora de salida o de llegada cuando se marcó tarde o por error, con motivo. El Sistema recalcula los minutos, el exceso y el valor.
- **Validaciones:**
  - Motivo obligatorio (≥ 15 caracteres).
  - La hora corregida está dentro de la fecha de la jornada y no es posterior a la hora actual.
  - La llegada es posterior a la salida.
  - Solo en jornadas abiertas.
- **Criterios de aceptación:**
  - *Dado* una llegada marcada a las 11:10 que realmente fue a las 11:01, *cuando* el jefe de playa la corrige con motivo, *entonces* el exceso se recalcula, el saldo cambia y la auditoría guarda ambas horas.

#### RF-072 · Cambiar la moto después de la salida
- **Prioridad:** Alta · **Roles:** JP, PLA, MOT (p), ADM · **Tablas:** `servicio`, `servicio_cambio_moto`, `motivo_cambio_moto`, `jornada_moto` · **Pantallas:** M-06, O-05, O-16
- **Descripción:** Reemplazar la moto de un alquiler que está en el agua, por ejemplo por una falla mecánica (F-11). Se elige la moto nueva y la razón, de una lista que administra ADM (iniciales: FALLA MECÁNICA y OTRA), con una anotación opcional. El tiempo contratado sigue corriendo. Toda la venta queda en la moto que termina; el tiempo de uso se separa por moto, para compararlo con el horómetro.
- **Validaciones:**
  - Solo con el servicio «en el agua»: después de la llegada ya no se cambia.
  - La razón es obligatoria y está activa; la anotación tiene hasta 300 caracteres.
  - La moto nueva es distinta y está disponible en la jornada.
  - La hora del cambio está entre la salida (o el cambio anterior) y ahora; ni la llegada ni una corrección de horas pueden dejarla por fuera.
  - La moto que vuelve queda en mantenimiento, con la razón como observación, si así se marca (la razón lo propone); si no, queda disponible.
  - Funciona sin señal (`servicio.cambiar_moto`, RF-062). El historial no se corrige ni se borra.
- **Criterios de aceptación:**
  - *Dado* un alquiler en ESCORPION II que salió a las 10:00, *cuando* a las 10:05 se cambia a CELI por FALLA MECÁNICA y llega a las 10:15, *entonces* la venta es de CELI, el uso es de 5 minutos para ESCORPION II y 10 para CELI, y ESCORPION II queda en mantenimiento.

#### RF-073 · No cobrar el exceso
- **Prioridad:** Alta · **Roles:** JP, ADM · **Tablas:** `servicio`, `novedad` · **Pantallas:** M-05, M-06, O-05
- **Descripción:** Decidir que los minutos adicionales de un alquiler que ya volvió no se cobren (F-11), con una nota que explique por qué. La otra forma es corregir la hora de llegada o de salida (RF-022), que también exige motivo. Los minutos de más quedan registrados como «sin cobro», no entran en la venta, en la liquidación ni en el pago de la planillera, y aparecen con su nota en el detalle, el PDF del cierre y el Excel. Se puede volver a cobrar, también con nota.
- **Validaciones:**
  - Solo después de la llegada, con la jornada abierta y en línea.
  - Nota obligatoria, de 15 a 500 caracteres.
  - Si el exceso ya estaba pagado, queda una novedad con el saldo a favor del cliente.
  - Una corrección posterior de las horas conserva la decisión.
- **Criterios de aceptación:**
  - *Dado* un alquiler de 15 minutos que volvió a los 25, *cuando* el jefe de playa decide no cobrar el exceso con su nota, *entonces* el saldo baja de $80.000 a $0 y el detalle muestra «10 min de más sin cobrar».

#### RF-074 · Registrar la devolución al cliente
- **Prioridad:** Alta · **Roles:** ADM; SEC, JP, PLA y VEN (los suyos) con autorización de ADM · **Tablas:** `pago`, `novedad` · **Pantallas:** O-05, O-07, M-06, M-13
- **Descripción:** Cuando el cliente pagó más de lo que vale el servicio (horas corregidas, exceso sin cobro, ajuste o cambio de plan), el Sistema calcula el valor por devolver y abre una novedad de devolución con aviso al administrador. Al registrar la devolución se elige el medio por el que salió el dinero y se escribe por qué. El valor se descuenta de la caja en ese medio, el saldo del servicio queda en $0 y las novedades de devolución del servicio quedan resueltas.
- **Validaciones:**
  - El valor es el saldo a favor completo; si cambió mientras se llenaba el formulario, se pide revisarlo.
  - Nota obligatoria, de 5 a 500 caracteres; referencia opcional.
  - Exige señal y la jornada sin cerrar.
  - Una novedad con dinero por devolver no se aprueba sin registrar la devolución.
  - Se devuelve lo abonado al saldo; el recargo del datáfono no se devuelve (pendiente de confirmar).
  - Se anula como un pago (RF-014) y el dinero queda otra vez por devolver.
- **Criterios de aceptación:**
  - *Dado* un alquiler de $120.000 por el que se pagaron $200.000, *cuando* el administrador registra la devolución por Nequi, *entonces* el saldo es $0, el esperado de Nequi baja $80.000 y la novedad queda aprobada a su nombre.
  - *Dado* el mismo caso, *cuando* la registra la secretaria, *entonces* el Sistema pide el usuario y la contraseña de un administrador.

#### RF-075 · Corregir la moto de un alquiler terminado
- **Prioridad:** Alta · **Roles:** JP, ADM · **Tablas:** `servicio`, `novedad` · **Pantallas:** O-05, M-06
- **Descripción:** Pasar a otra moto un alquiler que ya volvió, cuando en la salida se marcó la que no era (F-12). La venta, los minutos y las novedades del servicio pasan a la moto correcta; las horas y los pagos no cambian. No es un cambio de moto en el agua (RF-072): no separa el uso por moto ni deja una razón del catálogo.
- **Validaciones:**
  - Solo con el servicio finalizado, la jornada abierta y en línea.
  - La moto nueva es de la misma jornada y distinta de la actual.
  - Motivo obligatorio, de 15 a 500 caracteres; queda en la auditoría.
- **Criterios de aceptación:**
  - *Dado* un alquiler de $120.000 terminado en MISS NATALY II que era de CELI, *cuando* el jefe de playa corrige la moto con su motivo, *entonces* la venta de MISS NATALY II baja $120.000, la de CELI sube $120.000 y la caja no cambia.

---

### 4.5 Gestión de gasolina

#### RF-023 · Registrar tanqueo
- **Prioridad:** Alta · **Roles:** PLA, JP, ADM · **Tablas:** `tanqueo`, `archivo` · **Pantalla:** M-07
- **Descripción:** Registrar cada tanqueo con moto, galones y foto opcional del recibo. El Sistema lo valora al precio fijo `gasolina.precio_fijo_galon` ($17.500) de la jornada (F-6, P-D), que se muestra sin opción de cambio, y marca la moto «tanqueando» mientras el formulario está abierto. El jefe de playa aprueba los tanqueos registrados por otros.
- **Validaciones:**
  - Galones > 0, con 2 decimales, y ≤ capacidad del tanque de la moto.
  - El precio por galón es el fijo del snapshot de la jornada; no se edita en playa.
  - No se registra un tanqueo de una moto en el agua.
- **Criterios de aceptación:**
  - *Dado* DEREK con tanque de 18,5 galones, *cuando* se registran 20 galones, *entonces* el Sistema lo rechaza por superar la capacidad.
  - *Dado* un tanqueo de 6 galones, *cuando* se guarda, *entonces* el valor es 6 × $17.500 = $105.000 y suma a la gasolina de DEREK en la liquidación preliminar, aunque ese día el galón se haya comprado a otro precio.

#### RF-024 · Registrar compra de gasolina
- **Prioridad:** Media · **Roles:** SEC, JP, ADM · **Tablas:** `compra_gasolina` · **Pantalla:** O-06
- **Descripción:** Registrar las compras de gasolina del día (galones, valor, proveedor, soporte y medio de pago si sale de la caja). De ellas sale el precio real del galón que el Sistema sugiere para la jornada (RF-025, RN-12).
- **Validaciones:**
  - Galones > 0.
  - Valor > 0.
  - Si se indica medio de pago, la compra se registra como egreso de caja.
- **Criterios de aceptación:**
  - *Dado* una compra de 30 galones por $495.000 pagada en efectivo, *cuando* se guarda, *entonces* el esperado de efectivo de la caja disminuye en $495.000.

#### RF-025 · Precio real del día y diferencia de gasolina
- **Prioridad:** Alta · **Roles:** SEC y ADM registran; JP consulta · **Tablas:** `jornada`, `tanqueo`, `compra_gasolina` · **Pantallas:** O-06, O-10
- **Descripción:** Registrar el precio real del galón de la jornada y calcular la diferencia de gasolina (RN-12), que es un ingreso de la empresa (F-6, P-D). El Sistema sugiere el precio como el promedio ponderado de las compras del día (Σ valor ÷ Σ galones) o, si no hubo compras, el de la última compra registrada (S-11); la secretaria lo confirma o lo corrige con motivo. Mostrar por jornada y por moto los galones y el valor cargado a precio fijo, el costo real y la diferencia.
- **Validaciones:**
  - Precio real > 0.
  - Obligatorio para iniciar el cierre cuando la jornada tuvo tanqueos (RF-042).
  - Si se corrige el valor sugerido, el motivo es obligatorio (≥ 15 caracteres) y queda en la auditoría.
- **Criterios de aceptación:**
  - *Dado* tanqueos por 28 galones (cargados a las motos por 28 × $17.500 = $490.000) y una compra de 30 galones por $495.000, *cuando* la secretaria confirma el precio sugerido de $16.500, *entonces* el costo real es $462.000 y la diferencia de gasolina es $28.000, que se suma al ingreso de la empresa.
  - *Dado* un precio real de $18.000, *cuando* se calcula la diferencia de 10 galones, *entonces* es −$5.000 y reduce el ingreso de la empresa.

### 4.6 Gastos y novedades con evidencia fotográfica

#### RF-026 · Registrar gasto de playa
- **Prioridad:** Alta · **Roles:** PLA, JP, SEC, ADM · **Tablas:** `gasto`, `tipo_gasto`, `archivo` · **Pantalla:** M-08
- **Descripción:** Registrar gastos con tipo, valor, descripción, moto (cuando el tipo entra en la liquidación), soporte opcional y medio de pago si sale de la caja. Tipos iniciales:
  - **Almuerzo**: por moto; entra en la liquidación como «Almuerzo».
  - **Otros gastos de playa**: por moto; entra como «Otros gastos de playa».
  - **Insumos**: general; no entra en la liquidación por moto.
  - **Otro egreso**: general.
- **Validaciones:**
  - Valor > 0.
  - Moto obligatoria para los tipos que entran en la liquidación.
  - Descripción de 3 a 200 caracteres.
  - Jornada abierta.
- **Criterios de aceptación:**
  - *Dado* un almuerzo de $15.000 para el motorista de ESCORPION II pagado en efectivo, *cuando* se registra, *entonces* la liquidación preliminar de ESCORPION II muestra Almuerzo $15.000 y el esperado de efectivo disminuye en $15.000.

#### RF-028 · Reportar novedad con foto
- **Prioridad:** Alta · **Roles:** todos los de playa, SEC, ADM · **Tablas:** `novedad`, `novedad_archivo`, `archivo` · **Pantallas:** M-09, M-06
- **Descripción:** Reportar una novedad con tipo (daño, incidente, exceso de tiempo, devolución, descuadre de caja u otro), descripción, moto y servicio opcionales, propuesta de ajuste de valor (positivo o negativo) y hasta 5 fotos tomadas con la cámara o de la galería. Queda en estado «reportada».
- **Validaciones:**
  - Descripción de 10 a 1.000 caracteres.
  - Los tipos «daño» e «incidente» exigen al menos una foto.
  - Cada foto ≤ 10 MB antes de la compresión.
  - El ajuste solo se permite en tipos que lo admiten.
  - Un ajuste negativo no puede dejar el valor del servicio por debajo de $0.
- **Criterios de aceptación:**
  - *Dado* un daño en el casco de MELISSA I, *cuando* el motorista lo reporta sin foto, *entonces* el Sistema exige al menos una foto.
  - *Dado* una novedad con foto creada sin conexión, *cuando* vuelve la señal, *entonces* la novedad y sus fotos llegan al servidor y el jefe de playa recibe la notificación.

#### RF-029 · Resolver novedad
- **Prioridad:** Alta · **Roles:** JP (sin ajuste de valor), ADM (con o sin ajuste) · **Tablas:** `novedad`, `servicio` · **Pantallas:** O-07, M-09
- **Descripción:** Aprobar o rechazar una novedad con comentario. Si se aprueba con ajuste de valor, el ajuste se suma al valor del servicio (RN-04) y modifica su saldo.
- **Validaciones:**
  - Quien resuelve no es quien reportó (regla 3.4-1), salvo el ADM con las devoluciones (RF-074).
  - Quien no puede resolverla ve quién la reportó y quién debe aprobarla. Puede enviarle un aviso (uno cada 10 minutos por novedad) o pasarle el equipo para que la resuelva con su usuario y contraseña, sin cerrar la sesión abierta; queda a nombre de quien escribe sus credenciales.
  - Un ajuste de valor solo lo aprueba ADM.
  - No se cierra la caja con novedades en estado «reportada» (RF-042).
- **Criterios de aceptación:**
  - *Dado* una novedad de exceso con ajuste de −$16.000 (cortesía), *cuando* el administrador la aprueba, *entonces* el valor total del servicio baja $16.000 y la liquidación se recalcula.

### 4.7 Servicio de dron

#### RF-030 · Registrar producción del dron
- **Prioridad:** Media · **Roles:** JP, SEC, ADM · **Tablas:** `registro_dron`, `pago` · **Pantalla:** O-08
- **Descripción:** Registrar lo cobrado por el servicio de dron (por cliente o en un total del día), el nombre del operador y, si `dron.recaudo_en_caja = true`, los pagos por medio de pago. El Sistema calcula el ingreso de la empresa (20 %) y el valor del operador (80 %) según RN-10. El dron pedido en un contrato crea su registro solo, unido al alquiler, y se cobra con él en un solo total (RF-012).
- **Validaciones:**
  - Valor > 0.
  - Operador obligatorio.
  - Si el recaudo va a la caja, la suma de los pagos es igual al valor cobrado.
- **Criterios de aceptación:**
  - *Dado* un registro de dron por $300.000 pagado en efectivo, *cuando* se guarda, *entonces* el ingreso de la empresa es $60.000, el valor del operador es $240.000 y el esperado de efectivo aumenta en $300.000.

### 4.8 Liquidación automática

#### RF-032 · Liquidación preliminar en vivo
- **Prioridad:** Alta · **Roles:** ADM, SEC, JP; MOT, PLA, VEN y DUE en su alcance (p) · **Tablas:** cálculo sobre `servicio`, `tanqueo`, `gasto`, `jornada_moto` · **Pantallas:** O-11, M-11, D-01
- **Descripción:** Calcular en todo momento, con los datos registrados, la liquidación por moto (RN-05 a RN-09) y por beneficiario, marcada «Preliminar». Se recalcula ante cualquier cambio y se publica por tiempo real.
- **Criterios de aceptación:**
  - *Dado* el ejemplo del cliente (60 minutos, $400.000; gasolina $30.000, playa $10.000, planillera $35.000, almuerzo $15.000), *cuando* se consulta la liquidación, *entonces* muestra: empresa $80.000, neto $320.000, base $230.000, motorista $46.000, mantenimiento $4.600, pago neto del motorista $41.400 e ingreso del dueño $184.000.

#### RF-033 · Liquidación definitiva al aprobar el cierre
- **Prioridad:** Alta · **Roles:** Sistema (disparada por ADM en RF-043) · **Tablas:** `liquidacion_moto`, `liquidacion_beneficiario`
- **Descripción:** Al aprobar el cierre, calcular y guardar la liquidación definitiva con los parámetros congelados de la jornada, número de versión y huella SHA-256. Generar una línea por beneficiario (RN-23): empresa, diferencia de gasolina, costos de operación, cada dueño, cada motorista, la planillera, operador del dron y fondo de mantenimiento de cada moto.
- **Validaciones:**
  - Por cada moto se cumple la identidad de cuadre (RN-09); si no se cumple, la aprobación se aborta con error.
  - La suma de las líneas de beneficiarios es igual al total vendido más lo producido por el dron.
- **Criterios de aceptación:**
  - *Dado* una jornada aprobada, *cuando* se consulta su liquidación, *entonces* se marca «Definitiva v1» y ningún usuario puede editarla.

#### RF-034 · Pago de la planillera por tramos
- **Prioridad:** Alta · **Roles:** Sistema · **Tablas:** `tramo_pago_planillera`
- **Descripción:** Calcular el pago de la planillera por el total de minutos cobrados del día, sumando todas las motos (F-11), según la tabla de tramos y el valor de la hora adicional, que después de las tres primeras se cuenta por medias horas (RN-07, F-12). El pago se reparte como costo entre las motos que trabajaron (RN-28). M-11 le muestra a la planillera los minutos del día, el total y lo que aporta cada moto.
- **Criterios de aceptación:**
  - *Dado* un día con 94 minutos cobrados, *cuando* se liquida, *entonces* el pago de la planillera es $35.000.
  - *Dado* un día con 270 minutos en cuatro motos, *cuando* se liquida, *entonces* el pago es $57.500 y las motos asumen $15.000, $15.000, $15.000 y $12.500, en el orden de la lista.
  - *Dado* un día con 225 minutos en cuatro motos, *cuando* se liquida, *entonces* el pago es $50.000 y las motos asumen $15.000, $15.000, $10.000 y $10.000.
  - *Dado* una jornada abierta antes de un cambio de regla, *cuando* se liquida, *entonces* conserva la regla con la que se abrió.

#### RF-076 · Ajustar el reparto de la planillera y los almuerzos
- **Prioridad:** Alta · **Roles:** ADM, SEC, JP · **Tablas:** `jornada_moto` · **Pantallas:** O-11, O-10
- **Descripción:** El Sistema propone cuánto asume cada moto de la planillera y de los almuerzos (RN-28). Antes del cierre, la oficina puede escribir otro reparto (F-12) o volver al propuesto. El total del día no se puede cambiar.
- **Validaciones:**
  - Pesos enteros, sin negativos, y con la misma suma que el total; una moto sin alquileres no asume nada.
  - Solo con la jornada sin cerrar y en línea.
  - Un cambio después de las firmas del cierre las deja sin efecto (RN-19).
  - Si después cambia el día y el reparto ya no suma el total, rige el propuesto, la preliminar lo advierte y el cierre queda bloqueado hasta revisarlo.
- **Criterios de aceptación:**
  - *Dado* una planillera de $50.000, *cuando* la secretaria reparte $45.000, *entonces* el Sistema muestra «Faltan $5.000» y no guarda.
  - *Dado* un reparto guardado a mano, *cuando* se vende otro alquiler que cambia el total, *entonces* el cierre pide revisar el reparto.

#### RF-035 · Fondo de mantenimiento
- **Prioridad:** Alta · **Roles:** Sistema; ADM y SEC consultan · **Pantalla:** O-11
- **Descripción:** Calcular el 10 % del monto del motorista (RN-08), descontarlo del pago del motorista (F-6, P-B) y acumularlo día a día como un rubro independiente para pagar el mantenimiento de las motos. Es una **bolsa común de la flota** (F-7, P-K): el Sistema muestra un solo saldo y, como detalle, lo que ha aportado cada moto. Si el fondo no alcanza para una reparación, la diferencia la asume el ingreso del dueño (P-M). El registro de los usos del fondo pertenece al módulo de mantenimiento (fuera del alcance, sección 1.2); mientras tanto el saldo es la suma de los aportes.
- **Criterios de aceptación:**
  - *Dado* un motorista de $46.000 y una base de $230.000, *cuando* se liquida, *entonces* el fondo de la moto recibe $4.600, el pago neto del motorista es $41.400 y el ingreso del dueño es $184.000.
  - *Dado* aportes de $4.600 de ESCORPION II y $2.000 de DEREK en jornadas cerradas, *cuando* se consulta el fondo, *entonces* el saldo de la bolsa común es $6.600 y el detalle muestra $4.600 y $2.000 por moto.

#### RF-036 · Liquidación por beneficiario
- **Prioridad:** Alta · **Roles:** ADM, SEC; cada beneficiario en su alcance (p) · **Pantallas:** O-11, M-11, D-02
- **Descripción:** Mostrar por jornada el total a pagar a cada beneficiario con el detalle por moto y por servicio, y los datos bancarios para la transferencia.
- **Criterios de aceptación:**
  - *Dado* un motorista de la lista del día, *cuando* consulta «Mi día», *entonces* ve la bolsa de comisiones, entre cuántos se reparte, su parte y los alquileres que atendió, y no ve el ahorro ni la transferencia de otros motoristas.

#### RF-037 · Registrar transferencias diarias
- **Prioridad:** Media · **Roles:** SEC, ADM · **Tablas:** `liquidacion_beneficiario`, `archivo` · **Pantalla:** O-11
- **Descripción:** Marcar cada línea de beneficiario como «transferido», con la referencia, la fecha y hora y un comprobante opcional, o como «retenido» con motivo (por ejemplo, ingreso del dueño negativo según RN-22). Los pagos son diarios (F-4, respuesta 7).
- **Validaciones:**
  - Solo sobre liquidaciones definitivas.
  - Referencia obligatoria al marcar «transferido».
  - Una línea con valor ≤ $0 no se marca «transferido».
- **Criterios de aceptación:**
  - *Dado* la liquidación definitiva de ayer, *cuando* la secretaria registra la transferencia al dueño de CELI con referencia, *entonces* la línea queda «transferido» y el dueño la ve así en su consulta.

#### RF-064 · Ahorro voluntario del motorista
- **Prioridad:** Media · **Roles:** MOT (el propio), JP, SEC, ADM · **Tablas:** `jornada_motorista` · **Pantallas:** M-11, O-11
- **Descripción:** Registrar el valor que cada motorista aporta voluntariamente como ahorro en la jornada (columna «Ahorro» de la planilla, F-6, P-E). La empresa lo retiene (F-7, P-L): se descuenta de su transferencia del día y se acumula a su nombre hasta que lo solicite (RF-066). Aparece en la tabla de motoristas, en el PDF del cierre y en el resumen final («Ahorro empleados») (RN-24). Con `motorista.retiene_ahorro = false` solo se anotaría.
- **Validaciones:**
  - Valor ≥ 0, en pesos enteros.
  - Solo para motoristas de la lista del día.
  - Jornada no cerrada.
  - Con retención, no mayor que el pago neto del motorista en la jornada (P-N). Si una corrección posterior baja el neto por debajo del ahorro, el cierre lo señala como bloqueante (RF-042) hasta corregir el ahorro.
- **Criterios de aceptación:**
  - *Dado* un motorista con comisión preliminar de $67.520 y pago neto de $60.768, *cuando* registra un ahorro de $10.000, *entonces* el resumen final suma $10.000 en «Ahorro empleados», su transferencia es de $50.768 y su saldo de ahorro aumenta $10.000 al aprobar el cierre.
  - *Dado* el mismo motorista, *cuando* intenta registrar un ahorro de $70.000, *entonces* el Sistema lo rechaza porque supera su pago neto.

#### RF-065 · Firma del motorista
- **Prioridad:** Media · **Roles:** MOT (el propio); JP consulta · **Tablas:** `jornada_motorista` · **Pantallas:** M-11, O-10, O-11
- **Descripción:** Cada motorista confirma en «Mi día», con su PIN, su comisión y su ahorro de la jornada. El Sistema guarda la fecha y hora, el dispositivo y la huella SHA-256 de lo firmado. Reemplaza la columna «Firma» de la tabla de motoristas de la planilla (RN-24).
- **Validaciones:**
  - Solo firma el propio motorista, con su PIN.
  - Con la bolsa común, la firma se habilita al iniciar el cierre: antes, cada alquiler cambia la parte de todos. Al iniciarlo, los motoristas de la lista reciben el aviso «Firme su día».
  - Si después cambia su comisión o su ahorro, la firma se invalida y el motorista recibe una notificación para firmar de nuevo.
  - La falta de firma no bloquea el cierre: RF-042 la muestra como advertencia y el PDF del cierre la marca «Pendiente».
- **Criterios de aceptación:**
  - *Dado* un motorista que firmó con comisión de $46.000, *cuando* se corrige un tanqueo de cualquier moto y cambia su parte, *entonces* su firma queda invalidada y M-11 le pide firmar de nuevo.
  - *Dado* un motorista sin firma, *cuando* la secretaria inicia el cierre, *entonces* la lista de verificación muestra «1 motorista sin firmar» como advertencia y el botón sigue habilitado.

#### RF-066 · Saldo y entrega del ahorro retenido
- **Prioridad:** Baja · **Roles:** MOT (el propio), SEC, ADM · **Tablas:** `liquidacion_beneficiario` (vista `v_ahorro_motorista`) y el registro de entregas · **Pantallas:** M-11, O-11
- **Descripción:** Mostrar a cada motorista y a la oficina el ahorro que la empresa le ha retenido (suma de sus líneas `ahorro_motorista` vigentes) menos lo entregado. El motorista puede pedir su ahorro en cualquier momento, con mínimo un día de anticipación (F-7, P-L); la secretaria registra la entrega con fecha, valor, medio y referencia, y el saldo baja.
- **Alcance:** el saldo retenido (suma de las líneas `ahorro_motorista`) sale de la liquidación diaria y entra en el MVP. El registro de solicitudes y entregas es una funcionalidad nueva frente a la propuesta comercial V1 (F-2): **queda fuera del alcance y se cotiza aparte** (decisión del 7-dic-2026, sección 1.2). Mientras no se contrate, las entregas se llevan por fuera del Sistema y el saldo mostrado es el retenido acumulado, sin descontarlas; las validaciones y los criterios sobre entregas de este requisito aplican solo a esa ampliación.
- **Validaciones:**
  - La entrega no supera el saldo.
  - La fecha de entrega es al menos un día posterior a la solicitud.
- **Criterios de aceptación:**
  - *Dado* un motorista con $10.000 retenidos en dos jornadas de $5.000, *cuando* consulta «Mi día», *entonces* ve un saldo de ahorro de $10.000.

#### RF-038 · Reapertura y reliquidación auditada
- **Prioridad:** Alta · **Roles:** ADM · **Tablas:** `jornada_reapertura`, `liquidacion_moto`, `liquidacion_beneficiario`, `firma_jornada` · **Pantalla:** O-19
- **Descripción:** Reabrir una jornada cerrada con motivo para corregir registros. La jornada vuelve a «en cierre», las firmas de la versión anterior quedan históricas, los servicios «liquidado» vuelven a «finalizado» para poder corregirse (RN-16) y, al aprobar de nuevo, se genera la versión N+1 de la liquidación. Las líneas ya transferidas de la versión anterior se comparan con la nueva y el Sistema calcula las diferencias a pagar o a descontar.
- **Validaciones:**
  - Motivo ≥ 30 caracteres.
  - Requiere la contraseña del administrador.
  - No se reabre una jornada con más de `reapertura.dias_maximos` días de antigüedad (por defecto 30).
- **Criterios de aceptación:**
  - *Dado* una jornada cerrada con un tanqueo mal digitado, *cuando* el administrador la reabre, corrige y aprueba, *entonces* existe la versión v2, la v1 sigue consultable y el reporte muestra la diferencia por beneficiario.

### 4.9 Cierre de caja diario

#### RF-039 · Calcular el esperado por medio de pago
- **Prioridad:** Alta · **Roles:** Sistema; SEC y ADM consultan · **Tablas:** `pago`, `gasto`, `compra_gasolina`, `registro_dron` · **Pantalla:** O-09
- **Descripción:** Calcular en vivo, para cada medio de pago, el valor esperado según RN-13: pagos de servicios y del dron menos los egresos pagados con ese medio.
- **Criterios de aceptación:**
  - *Dado* cobros en efectivo por $1.200.000 y gastos en efectivo por $45.000, *cuando* se consulta la caja, *entonces* el esperado de efectivo es $1.155.000.

#### RF-040 · Registrar el arqueo
- **Prioridad:** Alta · **Roles:** SEC (prepara), ADM · **Tablas:** `cierre_caja`, `cierre_caja_medio` · **Pantalla:** O-09
- **Descripción:** Digitar el valor contado o verificado en cada medio de pago (efectivo contado, saldos y movimientos de cada cuenta, cierre del datáfono), con soportes adjuntos. El Sistema calcula la diferencia por medio y la total.
- **Validaciones:**
  - Valores ≥ 0.
  - Todos los medios con movimiento en la jornada deben tener valor contado.
  - Soporte obligatorio para el datáfono (cierre de lote) cuando tuvo movimiento.
- **Criterios de aceptación:**
  - *Dado* un esperado de Nequi de $620.000, *cuando* la secretaria digita $620.000, *entonces* la fila muestra diferencia $0 con indicador verde.

#### RF-041 · Descuadre con novedad obligatoria
- **Prioridad:** Alta · **Roles:** SEC, ADM · **Tablas:** `novedad` · **Pantalla:** O-09
- **Descripción:** Si algún medio tiene una diferencia cuyo valor absoluto supera `caja.tolerancia` (por defecto $0), el Sistema exige crear una novedad de tipo «descuadre de caja» por ese medio, con valor, responsable, explicación y soporte, antes de continuar.
- **Criterios de aceptación:**
  - *Dado* efectivo esperado $1.155.000 y contado $1.150.000, *cuando* la secretaria intenta enviar el cierre a firma, *entonces* el Sistema lo bloquea hasta registrar la novedad de descuadre de −$5.000 con responsable.

#### RF-042 · Validaciones previas al cierre
- **Prioridad:** Alta · **Roles:** Sistema · **Pantalla:** O-10
- **Descripción:** Antes de pasar la jornada a «en cierre» y antes de cada firma, el Sistema verifica:
  - No hay servicios en estado «vendido», «pagado» ni «en el agua».
  - No hay servicios finalizados con saldo distinto de $0.
  - El reparto a mano de la planillera y de los almuerzos, si lo hay, suma el total del día (RF-076).
  - No hay novedades en estado «reportada».
  - No hay tanqueos sin aprobar.
  - Todos los dispositivos que operaron la jornada reportan 0 operaciones pendientes de sincronizar, o el jefe de playa lo confirma de forma explícita.
  - Los descuadres tienen su novedad.
  - El precio real de la gasolina del día está registrado, si hubo tanqueos (RF-025).
  - Con `horometro.obligatorio = true`, todas las motos tienen el horómetro del cierre con su foto (RF-071).

  Muestra una lista de verificación. Cada pendiente abre su caso (el servicio o la novedad, en la fecha de la jornada) y, al resolverlo, se vuelve al cierre. Como advertencia, sin bloquear, muestra los motoristas que no han firmado (RF-065).
- **Criterios de aceptación:**
  - *Dado* un servicio todavía en el agua, *cuando* la secretaria intenta iniciar el cierre, *entonces* la lista muestra «1 servicio en el agua: ESCORPION II» y el botón «Iniciar cierre» queda deshabilitado.

#### RF-043 · Cadena de firmas digitales
- **Prioridad:** Alta · **Roles:** JP, SEC, ADM · **Tablas:** `firma_jornada` · **Pantalla:** O-10
- **Descripción:** El cierre avanza en tres firmas, cada una con confirmación de contraseña (o PIN en el dispositivo de playa del jefe), comentario opcional y huella SHA-256 del resumen firmado:
  1. **Revisión del jefe de playa**: tiempos, tanqueos y novedades. La jornada pasa a «revisada».
  2. **Conciliación de la secretaria**: caja y soportes. La jornada pasa a «conciliada».
  3. **Aprobación del administrador**: dispara RF-033 y RF-044. La jornada pasa a «cerrada».

  Cualquier firmante puede devolver la jornada a «en cierre» con motivo.
- **Validaciones:**
  - El orden de las firmas es obligatorio.
  - Una persona no firma dos etapas, salvo el administrador cuando no haya otro usuario activo del rol, lo que queda marcado.
  - Si cambia cualquier dato después de una firma, las firmas posteriores a ese dato se invalidan y el Sistema avisa.
- **Criterios de aceptación:**
  - *Dado* una jornada «revisada», *cuando* alguien registra un gasto nuevo, *entonces* la firma del jefe queda invalidada y la jornada vuelve a «en cierre».
  - *Dado* las tres firmas completas, *cuando* el administrador aprueba, *entonces* la jornada queda «cerrada», se genera la liquidación definitiva y se crean el PDF del cierre y los PDF por dueño.

#### RF-044 · Bloqueo de la jornada cerrada
- **Prioridad:** Alta · **Roles:** Sistema · **Tablas:** todas las transaccionales
- **Descripción:** Una jornada cerrada no acepta inserciones, modificaciones ni anulaciones en servicios, pagos, tanqueos, gastos, novedades, registros del dron, arqueo ni firmas. La base de datos lo garantiza con triggers (sección 6.4), además de la API.
- **Criterios de aceptación:**
  - *Dado* una jornada cerrada, *cuando* una petición directa a la API intenta modificar un pago, *entonces* responde 409 «Jornada cerrada»; y si se intenta por SQL con el rol de aplicación, el trigger lanza una excepción.

#### RF-045 · PDF del cierre diario
- **Prioridad:** Alta · **Roles:** ADM, SEC, JP · **Pantalla:** O-10
- **Descripción:** Generar el PDF del cierre: la planilla digital con las mismas tres secciones de F-1 (liquidación por moto, control de tiempo con la tabla de motoristas —funcionario, comisión, ahorro y firma— y resumen de caja), novedades, ingresos del dron, firmas con nombre, fecha y hora, y huella de verificación.
- **Criterios de aceptación:**
  - *Dado* una jornada cerrada, *cuando* se descarga el PDF, *entonces* sus totales coinciden exactamente con la liquidación definitiva y con el reporte Excel del mismo día.

### 4.10 Tablero de control y reportes

#### RF-046 · Tablero en tiempo real
- **Prioridad:** Alta · **Roles:** ADM, SEC, JP · **Pantalla:** O-02
- **Descripción:** Mostrar para la jornada activa:
  - **KPIs:** ventas del día, número de servicios, horas en el agua y estado de la caja.
  - **Gráficos y paneles:** ventas por moto (barras horizontales), distribución por medio de pago, motos en el agua con su cronómetro y alertas abiertas.
  - **Actividad:** últimos movimientos.

  Todo se actualiza por eventos en tiempo real.
- **Criterios de aceptación:**
  - *Dado* el tablero abierto, *cuando* se registra un pago en playa, *entonces* el KPI de ventas y la distribución por medio cambian en menos de 2 segundos.

#### RF-047 · Operación en vivo
- **Prioridad:** Alta · **Roles:** ADM, SEC, JP · **Pantalla:** O-03
- **Descripción:** Vista de escritorio con una tarjeta por moto, equivalente a la de playa (estado, cronómetro, gasolina, motorista y servicio actual), desde la que se pueden ejecutar las mismas acciones de playa según el rol.
- **Criterios de aceptación:**
  - *Dado* dos usuarios en oficina y playa, *cuando* uno marca la llegada, *entonces* la tarjeta cambia en ambos.

#### RF-071 · Horómetro de las motos
- **Prioridad:** Alta · **Roles:** JP, ADM (M06) · **Tablas:** `jornada_moto`, `moto`, `archivo` · **Pantallas:** M-02, M-03, O-03, O-10
- **Descripción:** Registrar la lectura del horómetro de cada moto, en horas, al abrir y al cerrar la jornada, con su foto. El recorrido de la moto es la diferencia por 60, en minutos (RN-27). O-10 y el resumen diario lo muestran junto al tiempo marcado en el Sistema y a los minutos cobrados. La apertura muestra la última lectura conocida.
- **Validaciones:**
  - Cada lectura lleva su foto. Hasta dos decimales.
  - La lectura del cierre no es menor que la de la apertura, y no se anota con la moto en el agua.
  - La lectura se puede corregir hasta cerrar la jornada; queda en la auditoría. Exige señal.
- **Criterios de aceptación:**
  - *Dado* un horómetro de 811,9 al abrir y 814,4 al cerrar, *cuando* se consulta el cierre, *entonces* el recorrido es de 150 minutos.

#### RF-048 · Reporte diario por dueño
- **Prioridad:** Alta · **Roles:** ADM, SEC; DUE (p) · **Pantallas:** O-11, D-02
- **Descripción:** Generar, al aprobar el cierre, un PDF por dueño con:
  - Sus motos y sus servicios (hora, plan, minutos, valor).
  - Valor de venta, empresa, neto, galones y gasolina a precio fijo, otros gastos, planillera, almuerzo, motorista e ingreso del dueño.
  - Aporte del día de cada moto al fondo de mantenimiento (bolsa común) y saldo de la bolsa.
  - Estado de la transferencia.

  Desde la oficina se puede descargar o compartir por un enlace firmado con vigencia de 7 días.
- **Criterios de aceptación:**
  - *Dado* un dueño con dos motos, *cuando* se genera su PDF, *entonces* contiene ambas motos con subtotales y un total, y no contiene información de otros dueños.

#### RF-049 · Resumen diario en PDF y Excel
- **Prioridad:** Alta · **Roles:** ADM, SEC, JP · **Pantalla:** O-15
- **Descripción:** Exportar la jornada (preliminar o definitiva) en PDF y Excel. El Excel trae una hoja por sección:
  - Liquidación por moto.
  - Servicios.
  - Pagos por medio.
  - Gastos y tanqueos.
  - Novedades.
  - Dron.
  - Beneficiarios.

  Antes de esas secciones van los cuadros de la planilla de papel (RF-077).

  Las celdas son numéricas (no texto) y tienen formato de moneda.
- **Criterios de aceptación:**
  - *Dado* una jornada preliminar, *cuando* se exporta, *entonces* el archivo y cada hoja llevan la marca «PRELIMINAR».

#### RF-077 · Cuadros de la planilla en el resumen diario
- **Prioridad:** Alta · **Roles:** ADM, SEC, JP · **Pantalla:** O-15
- **Descripción:** El resumen diario empieza con los mismos cuadros de la planilla de papel (F-1, FR-01), con sus nombres y en su orden, para compararlos renglón por renglón (F-12):
  - Planilla: la liquidación de todas las motos de la jornada, también las que no salieron.
  - Control de tiempo: horómetro al salir y al llegar, minutos, minutos cobrados y diferencia (RN-27).
  - Funcionarios: comisión, ahorro y firma.
  - Resumen: venta de los alquileres por medio de pago. Como en el papel, el efectivo va sin los almuerzos, que tienen su renglón, y el dron se informa aparte; el total es el valor de venta.
  - Resumen final: ingreso de los dueños, ingreso de la empresa, diferencia de gasolina, dron, ahorro y 10 % de mantenimiento. «Diferencia motocarro» no se incluye (F-4, R3).
- **Criterios de aceptación:**
  - *Dado* los datos de la planilla del 27 de diciembre, *cuando* se descarga el resumen, *entonces* sus cuadros traen las cifras de CP-44 y el total del resumen es igual al valor de venta.

#### RF-050 · Reportes por rango de fechas
- **Prioridad:** Media · **Roles:** ADM, SEC · **Pantalla:** O-15
- **Descripción:** Reportes en Excel y PDF por rango:
  - Ventas por moto y por día.
  - Ventas por medio de pago.
  - Pagos por beneficiario.
  - Fondo de mantenimiento: saldo de la bolsa común y aporte acumulado de cada moto.
  - Gasolina por moto.
  - Diferencia de gasolina acumulada (galones, precio real por día y diferencia).
  - Comisión, ahorro retenido y saldo de ahorro por motorista.
  - Novedades.
  - Descuadres.

  Solo usan liquidaciones definitivas, salvo que se marque «incluir preliminar».
- **Criterios de aceptación:**
  - *Dado* el reporte «Pagos por beneficiario» del 1 al 31 de diciembre, *cuando* se exporta, *entonces* el total coincide con la suma de las liquidaciones definitivas vigentes del período.

#### RF-051 · Consulta del dueño
- **Prioridad:** Media · **Roles:** DUE · **Pantallas:** D-01, D-02
- **Descripción:** El dueño inicia sesión y ve un resumen por día de sus motos (ventas, ingreso del dueño y estado de la transferencia), el detalle de cada liquidación definitiva y la descarga de su PDF. La liquidación preliminar del día en curso solo se muestra si `dueno.ve_preliminar = true` (por defecto `false`).
- **Criterios de aceptación:**
  - *Dado* un dueño autenticado, *cuando* solicita por la API la liquidación de una moto que no es suya, *entonces* recibe 403 y el intento queda en la auditoría.

#### RF-052 · Centro de notificaciones
- **Prioridad:** Media · **Roles:** todos · **Tablas:** `notificacion`
- **Descripción:** Mostrar en la campana del encabezado, con contador de no leídas, las notificaciones de tiempos vencidos, novedades reportadas, tanqueos por aprobar, descuadres, firmas pendientes, jornada cerrada y transferencias registradas, filtradas por rol y alcance.
- **Criterios de aceptación:**
  - *Dado* una novedad reportada, *cuando* el jefe de playa abre la campana, *entonces* la ve como no leída con un enlace a la novedad, y al abrirla baja el contador.

### 4.11 Configuración de tarifas y porcentajes

#### RF-053 · Planes de tarifa
- **Prioridad:** Alta · **Roles:** ADM · **Tablas:** `plan_tarifa` · **Pantalla:** O-16
- **Descripción:** Crear, editar e inactivar planes (nombre, minutos, valor) con fecha de vigencia. Valores iniciales, los dos únicos bloques que ofrece el negocio (F-6, P-A): 15 min a $120.000 y 60 min a $400.000. El valor del minuto adicional es el parámetro `tarifa.valor_minuto` (RF-054).
- **Validaciones:**
  - Minutos entre 1 y 480.
  - Valor > 0.
  - No se repiten los minutos entre planes vigentes en la misma fecha.
  - Un cambio de valor crea una vigencia nueva; no se edita la vigente.
- **Criterios de aceptación:**
  - *Dado* el plan de 60 min a $400.000, *cuando* el administrador lo cambia a $420.000 desde el 1 de enero, *entonces* las ventas de diciembre conservan $400.000 y las de enero usan $420.000.

#### RF-054 · Parámetros con vigencia
- **Prioridad:** Alta · **Roles:** ADM · **Tablas:** `parametro` · **Pantalla:** O-16
- **Descripción:** Administrar los parámetros de cálculo con fecha de vigencia y su historial. Lista inicial:

  | Clave | Valor inicial | Fuente |
  |---|---|---|
  | `empresa.porcentaje` | 20 | F-4, R1 |
  | `motorista.porcentaje` | 20 | F-4, R1 |
  | `motorista.retiene_ahorro` | true | F-7, P-L |
  | `motorista.reparto` | `partes_iguales` | F-9 (RN-11) |
  | `mantenimiento.porcentaje` | 10 | F-4, R4; F-6, P-B |
  | `tarifa.valor_minuto` | 8000 | F-4, R2; F-6, P-A |
  | `tarifa.repite_bloque_60` | true | F-7, P-I |
  | `exceso.tolerancia_minutos` | 0 | S-05 |
  | `exceso.redondeo` | "arriba" | S-05 |
  | `gasolina.precio_fijo_galon` | 17500 | F-6, P-D |
  | `dron.porcentaje_empresa` | 20 | F-4, R3 |
  | `dron.recaudo_en_caja` | true | F-6, P-G |
  | `planillera.base` | "jornada" | F-11 (RN-07); "por_moto" es la regla anterior |
  | `planillera.redondeo_hora` | "media_hora" | F-12 (RN-07) |
  | `planillera.reparto` | "iguales_por_moto" | F-12 (RN-28); "por_minutos" es la regla anterior |
  | `planillera.reparto_multiplo` | 5000 | F-12 (RN-28) |
  | `planillera.valor_hora_adicional` | 15000 | F-4, R6 |
  | `liquidacion.base_negativa` | "cargo_dueno" | F-6, P-H |
  | `caja.tolerancia` | 0 | RF-041 |
  | `alerta.minutos_previos` | 3 | RF-019 |
  | `alerta.repetir_minutos` | 1 | F-10 (RF-019) |
  | `almuerzo.valor_motorista` | 15000 | F-10 (RN-26) |
  | `almuerzo.reparto` | "uno_por_moto" | F-12 (RN-28); "iguales_por_moto" es la regla anterior |
  | `horometro.obligatorio` | true | F-10 (RF-071) |
  | `salida.permite_sin_pago` | false | RF-017 |
  | `dueno.ve_preliminar` | false | RF-051 |
  | `reapertura.dias_maximos` | 30 | RF-038 |
  | `clientes.meses_anonimizacion` | 24 | RNF-17 |

- **Validaciones:**
  - Los porcentajes están entre 0 y 100.
  - Los valores son ≥ 0.
  - Las vigencias de una misma clave no se solapan (restricción de exclusión).
  - Una vigencia no puede empezar en una fecha con jornada ya abierta.
- **Criterios de aceptación:**
  - *Dado* `empresa.porcentaje = 20`, *cuando* se intenta crear una vigencia de 25 % que empieza hoy con la jornada ya abierta, *entonces* el Sistema exige que empiece mañana o después.

#### RF-055 · Tabla de pago de la planillera
- **Prioridad:** Alta · **Roles:** ADM · **Tablas:** `tramo_pago_planillera` · **Pantalla:** O-16
- **Descripción:** Administrar los tramos de pago con vigencia. Valores iniciales: 1–180 min a $35.000; más $15.000 por cada hora siguiente (parámetro).
- **Validaciones:**
  - Los tramos son contiguos, sin huecos ni solapes.
  - El primer tramo empieza en 1.
- **Criterios de aceptación:**
  - *Dado* un tramo 1–180 y otro 200–240, *cuando* se guarda, *entonces* el Sistema rechaza el hueco de 181 a 199 minutos.

#### RF-056 · Catálogos de medios de pago, gastos, novedades y razones de cambio de moto
- **Prioridad:** Media · **Roles:** ADM · **Tablas:** `medio_pago`, `tipo_gasto`, `tipo_novedad`, `motivo_cambio_moto` · **Pantalla:** O-16
- **Descripción:** Administrar los medios de pago (nombre, si es efectivo, si exige referencia, orden, activo), los tipos de gasto (si entran en la liquidación y en qué columna), los tipos de novedad (si exigen foto, si admiten ajuste) y las razones para cambiar la moto en el agua (si proponen dejar en mantenimiento la que vuelve; iniciales: FALLA MECÁNICA y OTRA). Medios iniciales: Efectivo, Davivienda, Nequi, Daviplata, Bancolombia y Datáfono.
- **Validaciones:**
  - No se elimina un elemento con movimientos; solo se inactiva.
- **Criterios de aceptación:**
  - *Dado* el medio «Davivienda» con pagos, *cuando* el administrador lo inactiva, *entonces* deja de ofrecerse en cobros nuevos y sigue apareciendo en los reportes históricos.

### 4.12 Usuarios, autenticación y auditoría

#### RF-057 · Gestión de usuarios
- **Prioridad:** Alta · **Roles:** ADM · **Tablas:** `usuario` · **Pantalla:** O-17
- **Descripción:** Crear, editar, inactivar y desbloquear usuarios con nombre de usuario, nombre completo, rol, correo, teléfono y vínculo con empleado o dueño. Al crear o restablecer, el Sistema genera una contraseña temporal de un solo uso que exige cambio en el primer ingreso.
- **Validaciones:**
  - Nombre de usuario único (3 a 40 caracteres: letras, números, punto y guion bajo).
  - Debe quedar al menos un administrador activo.
  - Un usuario con rol DUE debe estar vinculado a un dueño.
- **Criterios de aceptación:**
  - *Dado* un único administrador activo, *cuando* intenta inactivarse a sí mismo, *entonces* el Sistema lo impide.

#### RF-058 · Autenticación y sesión
- **Prioridad:** Alta · **Roles:** todos · **Tablas:** `usuario`, `sesion` · **Pantalla:** O-01 / M-01
- **Descripción:** Inicio de sesión con usuario y contraseña. Sesión con *token* de acceso de 15 minutos y *token* de renovación rotativo:
  - 12 horas en dispositivos de playa.
  - 8 horas en oficina.
  - 30 días para dueños.

  Al iniciar sesión se registra el dispositivo. Desde el perfil se puede cerrar sesión, y desde Usuarios el administrador puede cerrar las sesiones de un usuario.
- **Validaciones:**
  - Contraseña de mínimo 10 caracteres, que no esté entre las 10.000 más comunes.
  - Tras 5 intentos fallidos en 15 minutos, bloqueo de 15 minutos.
  - Mensajes de error genéricos («Usuario o contraseña incorrectos»).
- **Criterios de aceptación:**
  - *Dado* 5 intentos fallidos, *cuando* se intenta un sexto, *entonces* el Sistema responde «Cuenta bloqueada temporalmente» sin revelar si el usuario existe, y la auditoría registra los intentos.

#### RF-059 · Bloqueo con PIN en el dispositivo de playa
- **Prioridad:** Media · **Roles:** JP, PLA, MOT, VEN · **Tablas:** `usuario` · **Pantalla:** M-01
- **Descripción:** Tras 5 minutos sin uso, la vista de playa se bloquea y se desbloquea con un PIN de 6 dígitos del usuario. Así se cambia rápido de operador en un celular compartido sin cerrar la sesión: el PIN de otro usuario cambia el usuario activo y registra el cambio.
- **Validaciones:**
  - El PIN no puede ser una secuencia trivial (123456, 000000, etc.).
  - Tras 5 errores se exige la contraseña completa.
- **Criterios de aceptación:**
  - *Dado* un celular compartido, *cuando* el motorista desbloquea con su PIN, *entonces* las acciones siguientes quedan a su nombre.

#### RF-060 · Bitácora de auditoría
- **Prioridad:** Alta · **Roles:** ADM · **Tablas:** `auditoria.registro` · **Pantalla:** O-18
- **Descripción:** Registrar automáticamente toda inserción, actualización y anulación en las tablas de negocio, con usuario, dispositivo, IP, fecha y hora, valores antes y después, y motivo cuando aplica. Registrar también los eventos de seguridad: ingresos, fallos, bloqueos, cambios de rol, accesos denegados (403) y exportaciones. Se consulta con filtros por fecha, usuario, tabla, acción y registro, y se exporta a Excel. La bitácora es de solo inserción.
- **Validaciones:**
  - El rol de aplicación de la base de datos no tiene permisos de UPDATE ni DELETE sobre la bitácora.
- **Criterios de aceptación:**
  - *Dado* un tanqueo corregido de 6 a 5 galones ($105.000 a $87.500), *cuando* se consulta la bitácora del tanqueo, *entonces* aparece el cambio con ambos valores, el usuario y la hora.

#### RF-061 · Restablecer contraseña
- **Prioridad:** Media · **Roles:** ADM · **Pantalla:** O-17
- **Descripción:** El administrador genera una contraseña temporal para otro usuario. No hay recuperación por correo en esta versión. Restablecerla revoca todas las sesiones de ese usuario.
- **Criterios de aceptación:**
  - *Dado* un restablecimiento, *cuando* el usuario intenta usar un *token* anterior, *entonces* la API responde 401.

### 4.13 Operación sin conexión y sincronización

#### RF-062 · Operación sin conexión en playa
- **Prioridad:** Alta · **Roles:** JP, PLA, MOT, VEN · **Tablas:** `operacion_sync`, `dispositivo` · **Pantallas:** M-02, M-10
- **Descripción:** Sin conexión, la vista de playa permite:
  - Crear servicios y registrar cobros.
  - Marcar salidas y llegadas.
  - Registrar tanqueos y gastos.
  - Reportar novedades con fotos.

  Las operaciones quedan en una cola local cifrada (IndexedDB) con identificador único, y se envían en orden al recuperar la señal. El servidor las aplica de forma idempotente y responde por cada una: aplicada, duplicada, en conflicto o rechazada. Las operaciones en conflicto se muestran al usuario para resolverlas.
- **Validaciones:**
  - Sin conexión no se puede abrir la jornada, cerrar la caja, firmar, anular ni cambiar la configuración.
  - La cola soporta al menos 500 operaciones y 200 MB de fotos.
- **Criterios de aceptación:**
  - *Dado* dos celulares sin señal que venden la misma moto, *cuando* ambos sincronizan, *entonces* el primero en llegar se aplica y el segundo queda «en conflicto: moto no disponible», con la opción de cambiar de moto o anular.
  - *Dado* una operación reenviada tres veces por cortes de red, *cuando* llega al servidor, *entonces* se aplica una sola vez.

#### RF-063 · Estado de sincronización
- **Prioridad:** Alta · **Roles:** todos los de playa; JP y ADM ven todos los dispositivos · **Pantallas:** M-10, O-10
- **Descripción:** Indicador permanente de conexión (en línea / sin conexión / sincronizando) con el número de operaciones pendientes. Cada dispositivo reporta un latido (cada 30 s cuando está en línea) con su número de pendientes, que se muestra en la lista de verificación del cierre (RF-042).
- **Criterios de aceptación:**
  - *Dado* un celular con 3 operaciones pendientes, *cuando* la secretaria revisa el cierre, *entonces* ve «Celular Planillera: 3 pendientes, último contacto 14:32».

---

## 5. Reglas de negocio y fórmulas de liquidación

### 5.1 Notación

Para una moto *m* en una jornada *j*:

| Símbolo | Significado |
|---|---|
| S(m,j) | Conjunto de servicios de *m* en *j* con estado distinto de «anulado» |
| VT(s) | Valor total del servicio *s* |
| V | Valor de venta de la moto en la jornada |
| pE, pM, pK, pD | Porcentajes de empresa, motorista, mantenimiento y empresa sobre dron (parámetros en %) |
| G, O, A | Gasolina (a precio fijo), otros gastos de playa y almuerzo cargados a la moto en la jornada |
| PL | Pago de la planillera por la moto en la jornada |
| PF, PR | Precio fijo del galón (`gasolina.precio_fijo_galon`, $17.500) y precio real del galón en la jornada |
| VM | Valor del minuto adicional (`tarifa.valor_minuto`, $8.000) |
| ⌈x⌉ | Redondeo hacia arriba; **R(x)** = redondeo al peso entero más cercano, con las mitades alejándose de cero |

### 5.2 Tarifas y valor del servicio

**RN-01 · Valor contratado (F-4, respuesta 2; F-6, P-A).** El negocio ofrece solo dos bloques fijos: 15 min a $120.000 y 60 min a $400.000. El bloque de 60 es el único descuento; el de 15 equivale a 15 × VM. Fuera de los bloques, todo minuto vale VM, tanto si se contrata al vender (minutos adicionales) como si se consume de más al regresar (exceso, RN-02).

```
minutos_contratados = plan.minutos + minutos_adicionales
valor_plan          = plan.valor
valor_adicional     = minutos_adicionales × VM
valor_contratado    = valor_plan + valor_adicional
```

- Ejemplos: 15 min → $120.000; 30 min → bloque de 15 + 15 adicionales = $240.000; 60 min → $400.000; 90 min → bloque de 60 + 30 adicionales = $640.000.
- Con `tarifa.repite_bloque_60 = true` (valor vigente, F-7, P-I), sobre un bloque de 60 cada 60 minutos adicionales completos se cobran al valor del bloque: `valor_adicional = ⌊adicionales / 60⌋ × plan60.valor + (adicionales mod 60) × VM`. Así, 120 minutos valen $800.000 y 150 minutos $1.040.000. Con `false`, 120 minutos valdrían $400.000 + 60 × $8.000 = $880.000.
- Si se elige el bloque de 15 y el total contratado queda entre 51 y 59 minutos, el Sistema sugiere el bloque de 60, que cuesta menos (RF-010).
- Al vender, el servicio copia los minutos y el valor del plan vigente en la fecha de la jornada y el VM vigente. Un cambio de tarifa posterior no afecta servicios ya vendidos.

**RN-02 · Exceso de tiempo.**

```
minutos_reales  = ⌈ (llegada_en − salida_en) en segundos / 60 ⌉
minutos_exceso  = max(0, minutos_reales − minutos_contratados − tolerancia)
valor_exceso    = minutos_exceso × VM                            (VM = $8.000)
```

- `tolerancia` = `exceso.tolerancia_minutos` (por defecto 0).
- El exceso siempre se cobra por minuto, aunque el tiempo total llegue a 60 minutos: un servicio de 15 minutos que regresa a los 60 vale $120.000 + 45 × $8.000 = $480.000.

**RN-03 · Valor total, saldo y estado de pago.**

```
VT(s)    = valor_plan + valor_adicional + valor_exceso + valor_ajuste
saldo(s) = VT(s) − Σ pagos no anulados de s
```

- Un servicio en «vendido» pasa a «pagado» cuando `saldo = 0`.
- Un servicio «finalizado» con `saldo > 0` bloquea el cierre de caja.
- `saldo < 0` no se permite: el Sistema rechaza el pago que lo produciría.

**RN-04 · Ajuste por novedad.**

- `valor_ajuste` es la suma de los ajustes de las novedades **aprobadas** asociadas al servicio.
- Solo el administrador aprueba ajustes.
- `VT(s) ≥ 0` siempre.
- Un ajuste negativo sobre un servicio ya pagado genera un saldo a favor del cliente. Ese saldo queda como novedad de devolución y se cierra con un pago en negativo, por el medio en que se entregó el dinero y con su nota (RF-074).

### 5.3 Liquidación por moto (F-4, respuestas 1, 4 y 5; F-6, P-B a P-D y P-F)

Todos los costos se cargan de manera individual a cada moto y la liquidación se hace por moto y por jornada (F-6, P-F).

**RN-05 · Valor de venta y minutos facturados.**

```
V          = Σ VT(s), s ∈ S(m,j)
MINUTOS    = Σ (minutos_contratados(s) + minutos_exceso(s)), s ∈ S(m,j)
```

`minutos_contratados` incluye los minutos adicionales contratados.

**RN-06 · Ingreso de la empresa y neto.**

```
pE         = moto.porcentaje_empresa  si está definido;  si no, empresa.porcentaje (20)
EMPRESA    = R(V × pE / 100)
NETO       = V − EMPRESA
```

**RN-07 · Pago de la planillera (F-4, respuesta 6; F-11).** Se paga una vez al final de la jornada, según los minutos cobrados del día en todas las motos, `MD = Σ MINUTOS(m)`: contratados más exceso cobrado. Un exceso que se decidió no cobrar (RF-073) no cuenta.

| Minutos cobrados del día (MD) | Pago (PD) |
|---|---|
| 0 | $0 |
| 1 a 180 | $35.000 |
| > 180 | $35.000 + $7.500 por cada media hora siguiente, completa o empezada |

Ejemplos: 225 minutos (45 más) son dos medias horas y pagan $50.000; 270 minutos son tres y pagan $57.500. El pago se reparte como costo entre las motos según RN-28.

Parámetros: `planillera.redondeo_hora` admite `media_hora` (vigente, F-12), `proporcional`, `arriba` y `abajo`; `planillera.base` admite `jornada` (vigente) y `por_moto`. Una jornada sin `planillera.base` en su copia de parámetros se liquida con la regla anterior: por cada moto, con los tramos de 1 a 180 ($35.000) y de 181 a 240 ($50.000) y la hora incompleta completa.

**RN-08 · Base de cálculo, motorista y mantenimiento.**

```
G            = R(GALONES(m) × PF)                                   (PF = $17.500)
BASE         = NETO − G − O − PL − A
MOTORISTA    = R(max(BASE, 0) × pM / 100)                           (pM = 20)
MANTENIM.    = R(MOTORISTA × pK / 100)                              (pK = 10)
MOTOR_NETO   = MOTORISTA − MANTENIM.
```

- GALONES(m) es la suma de los galones de los tanqueos aprobados y no anulados de la moto en la jornada. La gasolina se carga a la moto al precio fijo PF, no al precio real (F-6, P-D); la diferencia entre ambos es un ingreso de la empresa (RN-12).
- O y A son las sumas de los gastos no anulados de la moto en la jornada, de los tipos que alimentan las columnas «otros_playa» y «almuerzo». Con `almuerzo.valor_motorista` mayor que 0, A sale de RN-26 y no se registran gastos de almuerzo.
- MOTORISTA es la «Comisión» de la planilla (F-6, P-E).
- El fondo de mantenimiento MANTENIM. lo asume el motorista: se calcula sobre su monto (F-4, respuesta 4) y se le descuenta de su pago (F-6, P-B). Al motorista se le transfiere MOTOR_NETO. El dueño no participa en el fondo.
- Con varios motoristas en la moto, MANTENIM. y MOTOR_NETO se calculan por motorista sobre su parte (RN-11).

**RN-09 · Ingreso del dueño e identidad de cuadre.**

```
DUENO = BASE − MOTORISTA
```

Identidad obligatoria por moto (la base de datos la verifica con un `CHECK`); el fondo de mantenimiento está dentro de MOTORISTA (`MOTORISTA = MOTOR_NETO + MANTENIM.`):

```
V = EMPRESA + G + O + PL + A + MOTORISTA + DUENO
```

**RN-22 · Base negativa (F-6, P-H).** Si `BASE < 0`, la pérdida la asume el ingreso del dueño: MOTORISTA = 0, MANTENIM. = 0 y DUENO = BASE (negativo). Con `liquidacion.base_negativa = 'cargo_dueno'`, la línea del dueño queda «retenida», con un saldo a su cargo que se muestra como alerta en el tablero y en su reporte. No se transfiere.

**RN-26 · Almuerzos de los motoristas (F-10).** Con `almuerzo.valor_motorista = VA > 0`:

```
ALMUERZOS = VA × n                         (n = motoristas de la lista del día)
Σ A(m)    = ALMUERZOS                      (cuánto asume cada moto: RN-28; 0 en las que no trabajaron)
```

A(m) se resta antes del porcentaje del motorista (RN-08). Si ninguna moto trabajó, no se cargan. Ejemplo: 3 motoristas × $15.000 = $45.000; con 4 motos, las tres primeras asumen $15.000 y la cuarta $0. Las jornadas abiertas antes de la v1.7 siguen con los gastos de almuerzo registrados.

**RN-27 · Recorrido por horómetro (F-10).** `MIN_HOROMETRO = R((lectura al cerrar − lectura al abrir) × 60)`. Es informativo: no cambia lo que se cobra ni la liquidación.

**RN-28 · Reparto de la planillera y los almuerzos entre las motos (F-12).** Solo entre las motos con servicios en el día, en el orden de la lista de motos (por nombre):

- **Planillera:** partes iguales en múltiplos de `planillera.reparto_multiplo` ($5.000). Los múltiplos que sobran van de a uno a las primeras motos, y lo que no completa un múltiplo, a la siguiente. $50.000 entre 4 son $15.000, $15.000, $10.000 y $10.000; $57.500 entre 4 son $15.000, $15.000, $15.000 y $12.500.
- **Almuerzos:** uno completo a cada moto; si hay más almuerzos que motos, se da otra vuelta.
- **Ajuste a mano (RF-076):** si existe y suma el total, reemplaza la propuesta; si dejó de sumarlo, rige la propuesta y el cierre pide revisarlo.

La propuesta se dedujo de las dos planillas de F-12 y reproduce sus cifras; está pendiente de confirmar con el cliente (P-O). Una jornada sin `planillera.reparto` o sin `almuerzo.reparto` en su copia de parámetros reparte como antes: la planillera según los minutos de cada moto y los almuerzos por igual entre las que trabajaron.

### 5.4 Otros conceptos

**RN-10 · Dron (F-4, respuesta 3; F-6, P-G).** El dinero del dron entra a la caja de la empresa. Para cada registro de dron con valor producido `D`:

```
EMPRESA_DRON  = R(D × pD / 100)            (pD = 20)
OPERADOR_DRON = D − EMPRESA_DRON
```

El dron pedido con un alquiler (F-10) se cobra en el mismo total, pero no suma a la venta de la moto: el Sistema separa cada pago en alquiler y dron, primero el alquiler.

Si `dron.recaudo_en_caja = true`, los cobros del dron suman al esperado de caja y el operador es un beneficiario que se transfiere. Si es `false`, solo se registra el valor que el operador debe entregar a la empresa (`EMPRESA_DRON`), como un pago de concepto «dron».

**RN-11 · Reparto entre motoristas (F-9).** Con `motorista.reparto = 'partes_iguales'`:

- La bolsa de comisiones del día es la suma de MOTORISTA de todas las motos, y se divide entre los *n* motoristas de la lista del día:

  ```
  BOLSA         = Σ MOTORISTA(m)
  MOTORISTA_k   = BOLSA / n
  MANTENIM._k   = (Σ MANTENIM.(m)) / n
  MOTOR_NETO_k  = MOTORISTA_k − MANTENIM._k
  ```

  Las divisiones se hacen en pesos enteros; los pesos que sobran se dan de a uno a los primeros de la lista, en orden de nombre, para que la suma sea exacta. El cálculo de cada moto (empresa, dueño, fondo) no cambia.
- Cuentan todos los de la lista, aunque lleguen tarde, se vayan antes o no atiendan ningún alquiler.
- Si hay comisión y la lista está vacía, el cierre se bloquea hasta completarla.
- Ejemplo: bolsa de $300.000 entre 4 = $75.000; mantenimiento $7.500; pago neto $67.500.

Con `motorista.reparto = 'por_servicio'`, y en las jornadas abiertas antes de la v1.6:

- A cada motorista *k* que atendió la moto le corresponde:

  ```
  MOTORISTA_k   = R(MOTORISTA × V_k / V)
  MANTENIM._k   = R(MOTORISTA_k × pK / 100)
  MOTOR_NETO_k  = MOTORISTA_k − MANTENIM._k
  ```

  donde V_k es la suma de VT de los servicios que atendió. El residuo de redondeo de MOTORISTA_k se asigna al motorista con mayor V_k. En ese caso, el MANTENIM. de la moto es Σ MANTENIM._k (puede diferir en $1 de R(MOTORISTA × pK / 100) por redondeo).
- La «Comisión» de un motorista en la jornada es la suma de sus MOTORISTA_k en todas las motos que manejó; su pago es la suma de sus MOTOR_NETO_k.
- No hay comisión de vendedor (F-6, P-E): el «funcionario» de la planilla es el motorista.

**RN-12 · Diferencia de gasolina (F-6, P-D).** Es un ingreso de la empresa que se acumula día a día:

```
GAL             = Σ GALONES(m) de todas las motos de la jornada
COSTO_REAL_GAS  = R(GAL × PR)
DIF_GASOLINA    = Σ G(m) − COSTO_REAL_GAS              (≈ GAL × (PF − PR))
```

- PR es el precio real del galón confirmado para la jornada (`jornada.precio_real_galon`, RF-025, S-11).
- Se calcula con Σ G(m) para que el redondeo no rompa la identidad de RN-23.
- Si PR > PF, la diferencia es negativa y reduce el ingreso de la empresa.
- Ejemplo: 28 galones, PF $17.500, PR $16.500 → 490.000 − 462.000 = $28.000.

**RN-24 · Tabla de motoristas: comisión, ahorro y firma (F-6, P-E).** Reemplaza la tabla «Funcionario / Comisión / Ahorro / Firma» de F-1. Por cada motorista de la jornada:

| Columna de F-1 | En el Sistema |
|---|---|
| Funcionario | El motorista |
| Comisión | Su parte de la bolsa de comisiones del día (RN-11) |
| (Mantenimiento 10 % y pago neto) | MANTENIM._k descontado de la comisión y MOTOR_NETO_k a transferir (F-6, P-B). Columnas que el Sistema agrega a la tabla de F-1 |
| Ahorro | Aporte voluntario del día (RF-064). La empresa lo retiene: se descuenta de la transferencia (pago neto − ahorro) y se acumula a nombre del motorista (F-7, P-L; RF-066). No reduce la comisión ni el fondo |
| Firma | Confirmación del motorista con su PIN, con huella de lo firmado (RF-065). Se invalida si cambian la comisión o el ahorro |

**Concepto de la planilla que no se calcula:** la **diferencia motocarro**, que el cliente indicó que no se contempla (F-4, respuesta 3). No aparece en el Sistema.

### 5.5 Caja y cierre

**RN-13 · Esperado por medio de pago.** Para cada medio *p* en la jornada *j*:

```
ESPERADO(p) = Σ (pago + recargo) no anulados con medio p (servicios y dron; RN-25)
            − Σ gastos no anulados pagados con medio p
            − Σ compras de gasolina no anuladas pagadas con medio p
```

**RN-25 · Recargo por medio de pago (F-8).** `RECARGO = valor pagado con el medio × recargo del medio` (8 % en el datáfono), redondeado al peso. Se cobra encima del valor y entra a la caja de ese medio, pero no abona al saldo, no es venta y no entra en la base de la empresa, del dueño ni del motorista. En un pago mixto se aplica solo a la parte pagada con el medio. El resumen final lo muestra aparte.

**RN-14 · Diferencia y descuadre.**

```
DIF(p)    = CONTADO(p) − ESPERADO(p)
DIF_TOTAL = Σ DIF(p)
```

- Si |DIF(p)| > `caja.tolerancia` (por defecto $0), se exige una novedad de tipo «descuadre de caja» con medio, valor, responsable, explicación y soporte.
- La caja está «cuadrada» cuando todos los DIF(p) = 0, o «conciliada con novedades» cuando todos los descuadres tienen su novedad aprobada por el administrador.

**RN-15 · Resumen final del día** (reemplaza el bloque «Resumen final» de F-1):

| Concepto | Fórmula |
|---|---|
| Total vendido (motos) | Σ V de todas las motos |
| Producido dron | Σ D |
| Ingreso dueños | Σ DUENO |
| Ingreso empresa 20 % (motos) | Σ EMPRESA |
| Ingreso empresa (dron) | Σ EMPRESA_DRON |
| Diferencia gasolina | DIF_GASOLINA |
| Comisión motoristas 20 % | Σ MOTORISTA |
| Fondo de mantenimiento 10 % (descontado a los motoristas) | Σ MANTENIM. |
| Pago neto motoristas | Σ MOTOR_NETO |
| Ahorro empleados (voluntario, retenido por la empresa) | Σ ahorro voluntario de los motoristas |
| Transferencia a motoristas | Σ MOTOR_NETO − Σ ahorro retenido |
| Pago planillera | Σ PL |
| Costos de operación (gasolina a precio real, otros, almuerzo) | COSTO_REAL_GAS + Σ (O + A) |
| Novedades con ajuste | Σ valor_ajuste aprobado |
| Descuadre de caja | DIF_TOTAL |
| **Total recaudado** | Σ CONTADO(p) |

Control: `Total vendido + Producido dron (si recaudo en caja) − Σ egresos de caja + DIF_TOTAL = Total recaudado`.

**RN-23 · Líneas de beneficiario** generadas al aprobar el cierre. Su suma es `Total vendido + Producido dron`. El ahorro retenido sale de la línea del motorista y va a una línea propia (F-7, P-L).

| Tipo | Valor | Beneficiario |
|---|---|---|
| empresa | Σ EMPRESA + Σ EMPRESA_DRON | Malibú Sky |
| diferencia_gasolina | DIF_GASOLINA | Malibú Sky (rubro acumulable, RN-12) |
| costos_operacion | COSTO_REAL_GAS + Σ (O + A) | Malibú Sky (reintegro de lo pagado) |
| dueno | Σ DUENO de sus motos | Cada dueño |
| motorista | Σ MOTOR_NETO_k − ahorro retenido (comisión menos mantenimiento menos ahorro) | Cada motorista |
| ahorro_motorista | Ahorro retenido del día (no se transfiere; estado «no_aplica») | Malibú Sky, a nombre de cada motorista (RF-066) |
| fondo_mantenimiento | MANTENIM. de cada moto | Bolsa común de la flota (una línea por moto, para conservar el aporte de cada una) |
| planillero | Σ PL | Planillera de la jornada |
| operador_dron | Σ OPERADOR_DRON | Operador del dron |

Comprobación: `diferencia_gasolina + costos_operacion = Σ (G + O + A)` y `motorista + ahorro_motorista + fondo_mantenimiento = Σ MOTORISTA`, por lo que la suma de las líneas es Σ V + Σ D por la identidad de RN-09.

### 5.6 Estados y ciclo de vida

**RN-16 · Máquina de estados del servicio.**

| Desde | Hacia | Evento | Condición | Rol |
|---|---|---|---|---|
| — | vendido | Crear servicio (queda en la fila, sin moto) | Jornada abierta | VEN, PLA, JP, SEC, ADM |
| vendido | pagado | Pago que deja el saldo en 0 | saldo = 0 | VEN, PLA, JP, SEC, ADM |
| pagado | vendido | Cambio de plan con mayor valor | saldo > 0 | JP, PLA, SEC, ADM |
| pagado | en_agua | Marcar salida, con la moto elegida | saldo = 0 (o excepción RF-017) y moto disponible | PLA, JP, MOT (p) |
| en_agua | finalizado | Marcar llegada | llegada > salida | PLA, JP, MOT (p) |
| vendido | anulado | Retirar de la fila una reserva sin pagos (RF-070) | Motivo; sin pagos | VEN (p), PLA, JP, SEC, ADM |
| vendido, pagado, finalizado | anulado | Anular | Motivo; ADM o su autorización; jornada no cerrada | ADM |
| finalizado | liquidado | Aprobación del cierre | Jornada aprobada | Sistema |
| liquidado | finalizado | Reapertura de la jornada (RF-038) | Reapertura autorizada por ADM; queda en la auditoría | Sistema |

La «novedad» no es un estado: un servicio tiene novedades asociadas y se muestra con la insignia «Con novedad». Un servicio «en_agua» no se anula.

**RN-17 · Máquina de estados de la jornada.**

| Desde | Hacia | Evento | Rol |
|---|---|---|---|
| — | abierta | Abrir jornada | JP, ADM |
| abierta | en_cierre | Iniciar cierre (validaciones RF-042) | SEC, ADM |
| en_cierre | revisada | Firma del jefe de playa | JP |
| revisada | conciliada | Firma de conciliación | SEC |
| conciliada | cerrada | Aprobación | ADM |
| en_cierre, revisada, conciliada | abierta | Devolver a operación (por ejemplo, olvido de un servicio) | ADM |
| revisada, conciliada | en_cierre | Devolver con motivo o cambio de datos | JP, SEC, ADM |
| cerrada | en_cierre | Reapertura auditada (RF-038) | ADM |

### 5.7 Anulaciones, bloqueo y redondeo

**RN-18 · Anulaciones.**
- Nada se borra físicamente: se anula con motivo, usuario, autorizador y fecha.
- Anular un servicio anula sus pagos.
- Anular un pago devuelve el servicio a «vendido» si el saldo queda mayor que 0 y el servicio no ha salido. Si ya salió, el servicio conserva su estado y queda con saldo pendiente.
- Los tanqueos, gastos, compras y registros del dron también se anulan con motivo. Solo los anula el ADM, o el JP si el registro es del mismo día y lo creó otro usuario.

**RN-19 · Bloqueo y reapertura.**
- Con la jornada «cerrada», ninguna tabla transaccional acepta cambios (trigger en la sección 6.4).
- La reapertura genera la versión N+1 y conserva la versión N con `vigente = false`.
- Las transferencias ya hechas no se modifican. El Sistema calcula `delta = valor(N+1) − valor(N)` por beneficiario y lo presenta como «diferencia a pagar» (delta > 0) o «diferencia a descontar» (delta < 0) en la siguiente transferencia.

**RN-20 · Redondeo y precisión.**
- Los cálculos usan aritmética decimal exacta: `NUMERIC` en la base de datos y una biblioteca decimal en la API, nunca coma flotante.
- Cada resultado porcentual se redondea con R(x) al peso entero, en el orden de las fórmulas.
- El ingreso del dueño se obtiene por diferencia, nunca por porcentaje, para que la identidad RN-09 se cumpla siempre.
- Galones con 2 decimales. El valor del tanqueo se redondea a peso entero.

**RN-21 · Vigencia de parámetros.**
- Cada jornada guarda al abrir una copia (`parametros_snapshot`) de todos los parámetros, planes y tramos vigentes en su fecha.
- La liquidación usa siempre esa copia.
- Un cambio de configuración solo puede entrar en vigor desde la fecha siguiente a la última jornada abierta.

### 5.8 Ejemplos de verificación

**Ejemplo 1: el del cliente (F-4), con el fondo de mantenimiento descontado al motorista (F-6, P-B).** Una salida de 60 minutos con costos supuestos. La gasolina de $30.000 es la del ejemplo del cliente; en operación real sería galones × $17.500.

| Concepto | Cálculo | Valor |
|---|---|---|
| Valor de venta | Plan de 60 min | $400.000 |
| Ingreso empresa | 400.000 × 20 % | $80.000 |
| Neto | 400.000 − 80.000 | $320.000 |
| Gasolina + otros + planillera + almuerzo | 30.000 + 10.000 + 35.000 + 15.000 | $90.000 |
| Base de cálculo | 320.000 − 90.000 | $230.000 |
| Motorista (comisión) | 230.000 × 20 % | $46.000 |
| Fondo de mantenimiento (se le descuenta al motorista) | 46.000 × 10 % | $4.600 |
| Pago neto del motorista | 46.000 − 4.600 | $41.400 |
| Ingreso dueño | 230.000 − 46.000 | $184.000 |
| Identidad | 80.000 + 90.000 + 46.000 + 184.000 | $400.000 ✔ |

**Ejemplo 2: ESCORPION II en un día con tres servicios.** Se tanquearon 8 galones, cargados al precio fijo de $17.500. El precio real del día es supuesto: $16.500.

| Servicio | Plan | Salida → llegada | Minutos reales | Exceso | VT |
|---|---|---|---|---|---|
| 1 | 60 min | 09:00:00 → 09:59:30 | 60 | 0 | $400.000 |
| 2 | 15 min | 10:30:00 → 10:44:50 | 15 | 0 | $120.000 |
| 3 | 15 min | 11:30:00 → 11:48:20 | 19 | 4 | $120.000 + $32.000 = $152.000 |

| Concepto | Cálculo | Valor |
|---|---|---|
| Valor de venta V | 400.000 + 120.000 + 152.000 | $672.000 |
| Minutos facturados | 60 + 15 + 19 | 94 |
| Empresa | 672.000 × 20 % | $134.400 |
| Neto | 672.000 − 134.400 | $537.600 |
| Gasolina G (precio fijo) | 8 × 17.500 | $140.000 |
| Otros gastos O | — | $10.000 |
| Planillera PL | 94 min en el día (es la única moto que trabajó) → tramo 1–180 | $35.000 |
| Almuerzo A | — | $15.000 |
| Base | 537.600 − 140.000 − 10.000 − 35.000 − 15.000 | $337.600 |
| Motorista (comisión) | 337.600 × 20 % | $67.520 |
| Mantenimiento (descontado al motorista) | 67.520 × 10 % | $6.752 |
| Pago neto del motorista | 67.520 − 6.752 | $60.768 |
| Dueño | 337.600 − 67.520 | $270.080 |
| Identidad | 134.400 + 140.000 + 10.000 + 35.000 + 15.000 + 67.520 + 270.080 | $672.000 ✔ |
| Diferencia de gasolina (empresa) | 140.000 − 8 × 16.500 | $8.000 |

**Ejemplo 3: caja de la misma jornada**, con un registro de dron de $300.000 en efectivo, almuerzo y otros gastos pagados en efectivo y sin compras de gasolina en el día (la secretaria confirma el precio real de $16.500 de la última compra).

| Medio | Ingresos | Egresos | Esperado | Contado | Diferencia |
|---|---|---|---|---|---|
| Efectivo | 250.000 + 120.000 + 32.000 + 300.000 = 702.000 | 15.000 + 10.000 = 25.000 | $677.000 | $677.000 | $0 |
| Nequi | 150.000 | — | $150.000 | $150.000 | $0 |
| Datáfono | 120.000 + 9.600 de recargo = 129.600 | — | $129.600 | $129.600 | $0 |
| **Total** | **$981.600** | **$25.000** | **$956.600** | **$956.600** | **$0** |

Pagos del ejemplo: el servicio 1 se pagó con $250.000 en efectivo y $150.000 por Nequi; el servicio 2, con datáfono; el servicio 3, en efectivo, plan y exceso.

**Líneas de beneficiario del ejemplo** (suma $972.000 = $672.000 + $300.000):

| Beneficiario | Valor |
|---|---|
| Empresa (134.400 + dron 60.000) | $194.400 |
| Diferencia de gasolina | $8.000 |
| Costos de operación (gasolina real 132.000 + 10.000 + 15.000) | $157.000 |
| Dueño de ESCORPION II | $270.080 |
| Motorista (67.520 − 6.752) | $60.768 |
| Fondo de mantenimiento (aporte de ESCORPION II a la bolsa común) | $6.752 |
| Planillera | $35.000 |
| Operador del dron | $240.000 |

Si el motorista registró un ahorro voluntario de $10.000, la empresa lo retiene: su línea baja a $50.768, aparece una línea «ahorro_motorista» de $10.000 y el resumen final lo muestra en «Ahorro empleados». La suma de las líneas sigue en $972.000 (RN-24, F-7, P-L).

---

## 6. Diseño de base de datos (PostgreSQL)

### 6.1 Entidades

| Entidad (tabla) | Descripción | Requerimientos |
|---|---|---|
| `usuario` | Cuenta de acceso con rol | RF-057 a RF-061 |
| `dueno` | Propietario de motos y beneficiario | RF-001 |
| `empleado` | Jefe de playa, planillero, motorista o vendedor; beneficiario | RF-004 |
| `moto` | Catálogo canónico de la flota | RF-002, RF-003 |
| `medio_pago`, `tipo_gasto`, `tipo_novedad` | Catálogos configurables | RF-056 |
| `parametro` | Parámetros de cálculo con vigencia | RF-054 |
| `plan_tarifa` | Bloques de tiempo y valor con vigencia | RF-053 |
| `tramo_pago_planillera` | Tabla de pago de la planillera con vigencia | RF-055 |
| `motivo_cambio_moto`, `servicio_cambio_moto` | Razones y cambios de moto después de la salida | RF-072 |
| `jornada` | Día de operación y su estado | RF-006, RN-17 |
| `jornada_moto` | Disponibilidad, gasolina inicial y motorista por moto y jornada | RF-006, RF-007, RF-003 |
| `servicio` | Alquiler: transacción central | RF-010 a RF-022 |
| `pago` | Cobro por medio de pago (servicios y dron) | RF-012, RF-021, RF-030 |
| `tanqueo` | Gasolina cargada a una moto | RF-023 |
| `compra_gasolina` | Compra de gasolina del día | RF-024 |
| `gasto` | Gastos de playa y egresos | RF-026 |
| `novedad`, `novedad_archivo` | Novedades y sus fotos | RF-028, RF-029, RF-041 |
| `registro_dron` | Producción del dron | RF-030 |
| `archivo` | Metadatos de fotos, soportes y PDF | RF-013, RF-028, RF-045 |
| `cierre_caja`, `cierre_caja_medio` | Arqueo por medio de pago | RF-039 a RF-041 |
| `firma_jornada` | Firmas digitales del cierre | RF-043 |
| `liquidacion_moto` | Liquidación por moto, versionada | RF-032, RF-033 |
| `liquidacion_beneficiario` | Líneas por beneficiario y transferencias | RF-036, RF-037 |
| `jornada_motorista` | Ahorro voluntario y firma de cada motorista en la jornada | RF-064, RF-065 |
| `jornada_reapertura` | Reaperturas auditadas | RF-038 |
| `dispositivo`, `operacion_sync` | Dispositivos y cola idempotente | RF-062, RF-063 |
| `sesion` | Tokens de renovación | RF-058 |
| `notificacion` | Centro de notificaciones | RF-052 |
| `auditoria.registro`, `auditoria.evento_seguridad` | Bitácoras de solo inserción | RF-060 |

### 6.2 Relaciones principales

```
dueno 1──N moto                     usuario 0..1──1 dueno / empleado
jornada 1──N jornada_moto N──1 moto
jornada_moto N──1 empleado (motorista)
jornada 1──N servicio N──1 moto
servicio N──1 plan_tarifa ;  servicio N──1 empleado (motorista) ; servicio N──0..1 empleado (vendedor)
servicio 1──N pago N──1 medio_pago ;  servicio 1──0..1 registro_dron
contrato 1──N contrato_revision 1──N contrato_persona
jornada 1──N registro_dron 1──N pago
jornada 1──N tanqueo N──1 moto ;  jornada 1──N compra_gasolina
jornada 1──N gasto N──0..1 moto ;  gasto N──1 tipo_gasto
jornada 1──N novedad N──0..1 servicio ; novedad N──M archivo (novedad_archivo)
jornada 1──1 cierre_caja 1──N cierre_caja_medio N──1 medio_pago
jornada 1──N firma_jornada ; jornada 1──N jornada_reapertura
jornada 1──N liquidacion_moto (versión) ; jornada 1──N liquidacion_beneficiario (versión)
jornada 1──N jornada_motorista N──1 empleado (motorista)
dispositivo 1──N operacion_sync ; usuario 1──N sesion
```

### 6.3 Script DDL

```sql
-- =====================================================================
-- Sistema de gestión de alquiler de motos acuáticas — PostgreSQL 16+
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;   -- restricciones de exclusión por vigencia

CREATE SCHEMA IF NOT EXISTS alquiler;
CREATE SCHEMA IF NOT EXISTS auditoria;
SET search_path TO alquiler, public;

-- La base trabaja en UTC; la API convierte a America/Bogota.
-- ALTER DATABASE alquiler_motos SET timezone TO 'UTC';   -- reemplazar por el nombre real de la BD

-- ---------------------------------------------------------------------
-- Dominios y tipos
-- ---------------------------------------------------------------------
CREATE DOMAIN monto       AS NUMERIC(14,2) CHECK (VALUE >= 0);
CREATE DOMAIN monto_signo AS NUMERIC(14,2);
CREATE DOMAIN porcentaje  AS NUMERIC(5,2)  CHECK (VALUE >= 0 AND VALUE <= 100);
CREATE DOMAIN telefono    AS VARCHAR(10)   CHECK (VALUE ~ '^[0-9]{7,10}$');

CREATE TYPE rol_usuario          AS ENUM ('administrador','secretaria','jefe_playa','planillero','motorista','vendedor','dueno');
CREATE TYPE cargo_empleado       AS ENUM ('jefe_playa','planillero','motorista','vendedor');
CREATE TYPE estado_jornada       AS ENUM ('abierta','en_cierre','revisada','conciliada','cerrada');
CREATE TYPE estado_moto_jornada  AS ENUM ('disponible','en_agua','tanqueando','mantenimiento','fuera_servicio');
CREATE TYPE estado_servicio      AS ENUM ('vendido','pagado','en_agua','finalizado','liquidado','anulado');
CREATE TYPE concepto_pago        AS ENUM ('plan','exceso','ajuste','dron');
CREATE TYPE estado_novedad       AS ENUM ('reportada','aprobada','rechazada');
CREATE TYPE etapa_firma          AS ENUM ('revision_jefe','conciliacion','aprobacion');
CREATE TYPE tipo_beneficiario    AS ENUM ('empresa','diferencia_gasolina','costos_operacion','dueno','motorista','planillero','operador_dron','fondo_mantenimiento','ahorro_motorista');
CREATE TYPE estado_transferencia AS ENUM ('pendiente','transferido','retenido','no_aplica');
CREATE TYPE tipo_archivo         AS ENUM ('foto_novedad','recibo_tanqueo','comprobante_pago','soporte_gasto','soporte_caja','soporte_transferencia','pdf_cierre','pdf_dueno');
CREATE TYPE resultado_sync       AS ENUM ('aplicada','duplicada','conflicto','rechazada');

-- ---------------------------------------------------------------------
-- Seguridad y personas
-- ---------------------------------------------------------------------
CREATE TABLE usuario (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario            CITEXT       NOT NULL UNIQUE CHECK (usuario ~ '^[A-Za-z0-9._]{3,40}$'),
  nombre_completo    VARCHAR(120) NOT NULL CHECK (length(btrim(nombre_completo)) >= 3),
  email              CITEXT UNIQUE,
  telefono           telefono,
  rol                rol_usuario  NOT NULL,
  password_hash      TEXT         NOT NULL,            -- Argon2id
  pin_hash           TEXT,                             -- Argon2id, solo roles de playa
  debe_cambiar_clave BOOLEAN      NOT NULL DEFAULT true,
  intentos_fallidos  SMALLINT     NOT NULL DEFAULT 0 CHECK (intentos_fallidos >= 0),
  bloqueado_hasta    TIMESTAMPTZ,
  ultimo_acceso      TIMESTAMPTZ,
  activo             BOOLEAN      NOT NULL DEFAULT true,
  creado_en          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  creado_por         UUID REFERENCES usuario(id),
  actualizado_en     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  actualizado_por    UUID REFERENCES usuario(id)
);

CREATE TABLE dueno (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_completo  VARCHAR(120) NOT NULL CHECK (length(btrim(nombre_completo)) >= 3),
  tipo_documento   VARCHAR(4)   NOT NULL CHECK (tipo_documento IN ('CC','CE','NIT','PP')),
  numero_documento VARCHAR(20)  NOT NULL CHECK (numero_documento ~ '^[0-9A-Za-z-]{4,20}$'),
  telefono         telefono,
  email            CITEXT,
  banco            VARCHAR(60),
  tipo_cuenta      VARCHAR(10) CHECK (tipo_cuenta IN ('ahorros','corriente','billetera')),
  numero_cuenta    VARCHAR(30),
  usuario_id       UUID UNIQUE REFERENCES usuario(id),
  activo           BOOLEAN NOT NULL DEFAULT true,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por       UUID REFERENCES usuario(id),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por  UUID REFERENCES usuario(id),
  CONSTRAINT uq_dueno_documento UNIQUE (tipo_documento, numero_documento),
  CONSTRAINT ck_dueno_cuenta CHECK (banco IS NULL OR numero_cuenta IS NOT NULL)
);

CREATE TABLE empleado (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_completo  VARCHAR(120)   NOT NULL CHECK (length(btrim(nombre_completo)) >= 3),
  tipo_documento   VARCHAR(4)     NOT NULL CHECK (tipo_documento IN ('CC','CE','PP','PPT')),
  numero_documento VARCHAR(20)    NOT NULL,
  telefono         telefono,
  cargo            cargo_empleado NOT NULL,
  banco            VARCHAR(60),
  tipo_cuenta      VARCHAR(10) CHECK (tipo_cuenta IN ('ahorros','corriente','billetera')),
  numero_cuenta    VARCHAR(30),
  usuario_id       UUID UNIQUE REFERENCES usuario(id),
  activo           BOOLEAN NOT NULL DEFAULT true,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por       UUID REFERENCES usuario(id),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por  UUID REFERENCES usuario(id),
  CONSTRAINT uq_empleado_documento UNIQUE (tipo_documento, numero_documento)
);

-- ---------------------------------------------------------------------
-- Flota y catálogos
-- ---------------------------------------------------------------------
CREATE TABLE moto (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre               CITEXT       NOT NULL UNIQUE,
  codigo               VARCHAR(10)  NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9]{2,10}$'),
  dueno_id             UUID         NOT NULL REFERENCES dueno(id),
  matricula            VARCHAR(20)  UNIQUE,
  marca                VARCHAR(40),
  modelo               VARCHAR(40),
  anio                 SMALLINT CHECK (anio BETWEEN 1990 AND 2100),
  capacidad_tanque_gal NUMERIC(5,2) NOT NULL CHECK (capacidad_tanque_gal > 0),
  horometro            NUMERIC(9,1) NOT NULL DEFAULT 0 CHECK (horometro >= 0),
  porcentaje_empresa   porcentaje,                         -- NULL = usa el global
  activo               BOOLEAN NOT NULL DEFAULT true,
  notas                VARCHAR(500),
  creado_en            TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por           UUID REFERENCES usuario(id),
  actualizado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por      UUID REFERENCES usuario(id),
  -- Nombre canónico: mayúsculas y espacios simples ("MISS NATALY II")
  CONSTRAINT ck_moto_nombre_canonico
    CHECK (nombre::text = upper(regexp_replace(btrim(nombre::text), '\s+', ' ', 'g')))
);

CREATE TABLE medio_pago (
  id                  SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo              VARCHAR(20) NOT NULL UNIQUE,
  nombre              VARCHAR(40) NOT NULL UNIQUE,
  es_efectivo         BOOLEAN NOT NULL DEFAULT false,
  requiere_referencia BOOLEAN NOT NULL DEFAULT true,
  requiere_soporte_cierre BOOLEAN NOT NULL DEFAULT false,
  orden               SMALLINT NOT NULL DEFAULT 0,
  activo              BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE tipo_gasto (
  id                  SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo              VARCHAR(20) NOT NULL UNIQUE,
  nombre              VARCHAR(60) NOT NULL,
  columna_liquidacion VARCHAR(12) CHECK (columna_liquidacion IN ('otros_playa','almuerzo')), -- NULL = no entra
  activo              BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE tipo_novedad (
  id                   SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo               VARCHAR(20) NOT NULL UNIQUE,
  nombre               VARCHAR(60) NOT NULL,
  requiere_foto        BOOLEAN NOT NULL DEFAULT false,
  permite_ajuste_valor BOOLEAN NOT NULL DEFAULT false,
  activo               BOOLEAN NOT NULL DEFAULT true
);

-- ---------------------------------------------------------------------
-- Configuración con vigencia
-- ---------------------------------------------------------------------
CREATE TABLE parametro (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clave          VARCHAR(60) NOT NULL CHECK (clave ~ '^[a-z_]+\.[a-z_]+$'),
  valor          JSONB       NOT NULL,
  descripcion    VARCHAR(200),
  vigente_desde  DATE        NOT NULL,
  vigente_hasta  DATE,                                   -- exclusiva; NULL = indefinida
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por     UUID REFERENCES usuario(id),
  CONSTRAINT ck_parametro_vigencia CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  CONSTRAINT ex_parametro_solape EXCLUDE USING gist
    (clave WITH =, daterange(vigente_desde, vigente_hasta, '[)') WITH &&)
);

CREATE TABLE plan_tarifa (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre         VARCHAR(40) NOT NULL,
  minutos        SMALLINT    NOT NULL CHECK (minutos BETWEEN 1 AND 480),
  valor          monto       NOT NULL CHECK (valor > 0),
  vigente_desde  DATE        NOT NULL,
  vigente_hasta  DATE,
  activo         BOOLEAN     NOT NULL DEFAULT true,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por     UUID REFERENCES usuario(id),
  CONSTRAINT ck_plan_vigencia CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  CONSTRAINT ex_plan_solape EXCLUDE USING gist
    (minutos WITH =, daterange(vigente_desde, vigente_hasta, '[)') WITH &&) WHERE (activo)
);

CREATE TABLE tramo_pago_planillera (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  minutos_desde  INTEGER NOT NULL CHECK (minutos_desde >= 1),
  minutos_hasta  INTEGER NOT NULL,
  valor          monto   NOT NULL,
  vigente_desde  DATE    NOT NULL,
  vigente_hasta  DATE,
  CONSTRAINT ck_tramo_rango CHECK (minutos_hasta >= minutos_desde),
  CONSTRAINT ck_tramo_vigencia CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  CONSTRAINT ex_tramo_solape EXCLUDE USING gist
    (int4range(minutos_desde, minutos_hasta, '[]') WITH &&,
     daterange(vigente_desde, vigente_hasta, '[)') WITH &&)
);

-- ---------------------------------------------------------------------
-- Dispositivos y archivos
-- ---------------------------------------------------------------------
CREATE TABLE dispositivo (
  id              UUID PRIMARY KEY,                     -- generado por la PWA al instalarse
  nombre          VARCHAR(80) NOT NULL,
  usuario_id      UUID REFERENCES usuario(id),          -- último usuario activo
  user_agent      TEXT,
  version_app     VARCHAR(20),
  ultimo_latido   TIMESTAMPTZ,
  pendientes      INTEGER NOT NULL DEFAULT 0 CHECK (pendientes >= 0),
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE archivo (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo            tipo_archivo NOT NULL,
  clave_objeto    TEXT         NOT NULL UNIQUE,         -- ruta en el bucket privado
  nombre_original VARCHAR(200),
  mime            VARCHAR(60)  NOT NULL
                  CHECK (mime IN ('image/jpeg','image/png','image/webp','application/pdf')),
  tamano_bytes    INTEGER      NOT NULL CHECK (tamano_bytes > 0 AND tamano_bytes <= 10485760),
  sha256          CHAR(64)     NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  subido_por      UUID REFERENCES usuario(id),
  subido_en       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Jornada
-- ---------------------------------------------------------------------
CREATE TABLE jornada (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha                   DATE           NOT NULL UNIQUE,      -- fecha local America/Bogota
  estado                  estado_jornada NOT NULL DEFAULT 'abierta',
  planillero_id           UUID REFERENCES empleado(id),
  parametros_snapshot     JSONB          NOT NULL,             -- parámetros, planes y tramos vigentes
  precio_real_galon       NUMERIC(14,2)  CHECK (precio_real_galon IS NULL OR precio_real_galon > 0),  -- RF-025
  precio_real_motivo      VARCHAR(300),                        -- si se corrigió el valor sugerido
  version_liquidacion     SMALLINT       NOT NULL DEFAULT 0 CHECK (version_liquidacion >= 0),
  apertura_forzada_motivo TEXT,
  abierta_por             UUID NOT NULL REFERENCES usuario(id),
  abierta_en              TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrada_en              TIMESTAMPTZ,
  actualizado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_jornada_cierre CHECK ((estado = 'cerrada') = (cerrada_en IS NOT NULL))
);

CREATE TABLE jornada_moto (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id           UUID NOT NULL REFERENCES jornada(id),
  moto_id              UUID NOT NULL REFERENCES moto(id),
  estado               estado_moto_jornada NOT NULL DEFAULT 'disponible',
  gasolina_inicial_pct SMALLINT NOT NULL CHECK (gasolina_inicial_pct BETWEEN 0 AND 100),
  motorista_id         UUID REFERENCES empleado(id),          -- solo jornadas anteriores a la v1.6
  observacion          VARCHAR(300),
  horometro_inicial         NUMERIC(8,2) CHECK (horometro_inicial >= 0),   -- RF-071: horas, con foto
  horometro_inicial_foto_id UUID REFERENCES archivo(id),
  horometro_final           NUMERIC(8,2) CHECK (horometro_final >= horometro_inicial),
  horometro_final_foto_id   UUID REFERENCES archivo(id),
  planillera_ajuste    monto,                                 -- RF-076: reparto a mano; NULL = el propuesto
  almuerzo_ajuste      monto,
  actualizado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_jornada_moto_ajuste CHECK (planillera_ajuste = trunc(planillera_ajuste)
                                       AND almuerzo_ajuste = trunc(almuerzo_ajuste)),
  CONSTRAINT uq_jornada_moto UNIQUE (jornada_id, moto_id),
  CONSTRAINT ck_jornada_moto_obs CHECK (estado NOT IN ('mantenimiento','fuera_servicio') OR observacion IS NOT NULL)
);

-- ---------------------------------------------------------------------
-- Servicios, pagos y dron
-- ---------------------------------------------------------------------
CREATE TABLE servicio (
  id                  UUID PRIMARY KEY,                      -- UUID generado por el dispositivo
  jornada_id          UUID     NOT NULL REFERENCES jornada(id),
  moto_id             UUID     REFERENCES moto(id),             -- se elige en la salida (RF-017)
  es_reserva          BOOLEAN  NOT NULL DEFAULT false,          -- RF-070
  con_menor           BOOLEAN  NOT NULL DEFAULT false,
  motorista_menor_id  UUID     REFERENCES empleado(id),         -- quien acompañó al menor (RF-067)
  plan_tarifa_id      INTEGER  NOT NULL REFERENCES plan_tarifa(id),
  minutos_adicionales SMALLINT NOT NULL DEFAULT 0 CHECK (minutos_adicionales BETWEEN 0 AND 480),
  minutos_contratados SMALLINT NOT NULL CHECK (minutos_contratados > minutos_adicionales),  -- plan + adicionales
  valor_plan          monto    NOT NULL CHECK (valor_plan > 0),
  valor_minuto        monto    NOT NULL,                       -- tarifa.valor_minuto: adicionales y exceso
  valor_adicional     monto    NOT NULL DEFAULT 0,             -- RN-01
  motorista_id        UUID     REFERENCES empleado(id),        -- quien atiende; se define en la salida (RF-017)
  vendedor_id         UUID     REFERENCES empleado(id),
  cliente_nombre      VARCHAR(120),
  cliente_telefono    telefono,
  personas            SMALLINT NOT NULL DEFAULT 1 CHECK (personas BETWEEN 1 AND 3),
  estado              estado_servicio NOT NULL DEFAULT 'vendido',
  salida_en           TIMESTAMPTZ,
  llegada_en          TIMESTAMPTZ,
  minutos_reales      INTEGER CHECK (minutos_reales >= 0),
  minutos_exceso      INTEGER  NOT NULL DEFAULT 0 CHECK (minutos_exceso >= 0),
  valor_exceso        monto    NOT NULL DEFAULT 0,
  exceso_exonerado    BOOLEAN  NOT NULL DEFAULT false,         -- RF-073: minutos de más que no se cobran
  minutos_exonerados  INTEGER  NOT NULL DEFAULT 0 CHECK (minutos_exonerados >= 0),
  exoneracion_motivo  VARCHAR(500),
  exonerado_por       UUID REFERENCES usuario(id),
  exonerado_en        TIMESTAMPTZ,
  valor_ajuste        monto_signo NOT NULL DEFAULT 0,
  valor_total         NUMERIC(14,2) GENERATED ALWAYS AS (valor_plan + valor_adicional + valor_exceso + valor_ajuste) STORED,
  anulado_motivo      TEXT,
  anulado_por         UUID REFERENCES usuario(id),
  autorizado_por      UUID REFERENCES usuario(id),
  anulado_en          TIMESTAMPTZ,
  dispositivo_id      UUID REFERENCES dispositivo(id),
  version             INTEGER NOT NULL DEFAULT 1,             -- control de concurrencia optimista
  creado_en           TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por          UUID REFERENCES usuario(id),
  actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por     UUID REFERENCES usuario(id),
  CONSTRAINT ck_servicio_moto_estado CHECK (moto_id IS NOT NULL OR estado IN ('vendido','pagado','anulado')),
  CONSTRAINT ck_servicio_total_no_negativo CHECK (valor_plan + valor_adicional + valor_exceso + valor_ajuste >= 0),
  CONSTRAINT ck_servicio_adicional CHECK ((minutos_adicionales = 0) = (valor_adicional = 0)),
  CONSTRAINT ck_servicio_exceso    CHECK (valor_exceso = minutos_exceso * valor_minuto),
  CONSTRAINT ck_servicio_exonerado CHECK (                     -- con nota y responsable, y sin exceso cobrado
    CASE WHEN exceso_exonerado
      THEN minutos_exceso = 0 AND length(coalesce(exoneracion_motivo, '')) >= 15
           AND exonerado_por IS NOT NULL AND exonerado_en IS NOT NULL
      ELSE minutos_exonerados = 0 AND exoneracion_motivo IS NULL
           AND exonerado_por IS NULL AND exonerado_en IS NULL
    END),
  CONSTRAINT ck_servicio_llegada CHECK (llegada_en IS NULL OR (salida_en IS NOT NULL AND llegada_en > salida_en)),
  CONSTRAINT ck_servicio_salida_estado CHECK (estado NOT IN ('en_agua','finalizado','liquidado') OR salida_en IS NOT NULL),
  CONSTRAINT ck_servicio_llegada_estado CHECK (estado NOT IN ('finalizado','liquidado') OR llegada_en IS NOT NULL),
  CONSTRAINT ck_servicio_anulado CHECK (
    (estado = 'anulado') = (anulado_en IS NOT NULL AND anulado_por IS NOT NULL
                            AND length(coalesce(anulado_motivo,'')) >= 15))
);

-- RF-072: cambios de moto después de la salida (solo se insertan)
CREATE TABLE motivo_cambio_moto (
  id              SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo          VARCHAR(20) NOT NULL UNIQUE,
  nombre          VARCHAR(60) NOT NULL,
  a_mantenimiento BOOLEAN NOT NULL DEFAULT false,              -- propone dejar en mantenimiento la que vuelve
  activo          BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE servicio_cambio_moto (
  id               UUID PRIMARY KEY,                           -- UUID generado por el dispositivo
  servicio_id      UUID NOT NULL REFERENCES servicio(id),
  jornada_id       UUID NOT NULL REFERENCES jornada(id),
  moto_anterior_id UUID NOT NULL REFERENCES moto(id),
  moto_nueva_id    UUID NOT NULL REFERENCES moto(id),
  motivo_id        SMALLINT NOT NULL REFERENCES motivo_cambio_moto(id),
  nota             VARCHAR(300),
  cambiado_en      TIMESTAMPTZ NOT NULL,
  origen           origen_hora NOT NULL,
  dispositivo_id   UUID REFERENCES dispositivo(id),
  registrado_por   UUID NOT NULL REFERENCES usuario(id),
  registrado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_cambio_moto_distintas CHECK (moto_anterior_id <> moto_nueva_id)
);

CREATE TABLE registro_dron (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id       UUID NOT NULL REFERENCES jornada(id),
  servicio_id      UUID REFERENCES servicio(id),                -- dron pedido con el alquiler
  operador_nombre  VARCHAR(120) NOT NULL,
  descripcion      VARCHAR(200),
  valor_producido  monto NOT NULL CHECK (valor_producido > 0),
  pct_empresa      porcentaje NOT NULL,
  valor_empresa    NUMERIC(14,2) GENERATED ALWAYS AS (round(valor_producido * pct_empresa / 100, 0)) STORED,
  valor_operador   NUMERIC(14,2) GENERATED ALWAYS AS (valor_producido - round(valor_producido * pct_empresa / 100, 0)) STORED,
  recaudo_en_caja  BOOLEAN NOT NULL,
  anulado          BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo   TEXT,
  anulado_por      UUID REFERENCES usuario(id),
  anulado_en       TIMESTAMPTZ,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  creado_por       UUID REFERENCES usuario(id),
  CONSTRAINT ck_dron_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

CREATE TABLE pago (
  id               UUID PRIMARY KEY,                         -- UUID del dispositivo
  jornada_id       UUID NOT NULL REFERENCES jornada(id),
  servicio_id      UUID REFERENCES servicio(id),
  registro_dron_id UUID REFERENCES registro_dron(id),
  pago_principal_id UUID REFERENCES pago(id),                -- parte de un mismo cobro (alquiler y dron)
  concepto         concepto_pago NOT NULL,
  medio_pago_id    SMALLINT NOT NULL REFERENCES medio_pago(id),
  valor            monto_signo NOT NULL,                     -- negativo: devolución al cliente (RF-074)
  nota             VARCHAR(500),                             -- por qué se devolvió
  autorizado_por   UUID REFERENCES usuario(id),              -- ADM que autorizó la devolución
  referencia       VARCHAR(60) CHECK (referencia IS NULL OR length(referencia) >= 4),
  comprobante_id   UUID REFERENCES archivo(id),
  anulado          BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo   TEXT,
  anulado_por      UUID REFERENCES usuario(id),
  anulado_en       TIMESTAMPTZ,
  dispositivo_id   UUID REFERENCES dispositivo(id),
  registrado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por   UUID REFERENCES usuario(id),
  CONSTRAINT ck_pago_valor CHECK (valor > 0 OR (valor < 0 AND recargo = 0 AND length(coalesce(nota, '')) >= 5)),
  CONSTRAINT ck_pago_origen CHECK (num_nonnulls(servicio_id, registro_dron_id) = 1),
  CONSTRAINT ck_pago_concepto CHECK ((concepto = 'dron') = (registro_dron_id IS NOT NULL)),
  CONSTRAINT ck_pago_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

-- ---------------------------------------------------------------------
-- Gasolina, gastos y novedades
-- ---------------------------------------------------------------------
CREATE TABLE tanqueo (
  id              UUID PRIMARY KEY,
  jornada_id      UUID NOT NULL REFERENCES jornada(id),
  moto_id         UUID NOT NULL REFERENCES moto(id),
  galones         NUMERIC(6,2) NOT NULL CHECK (galones > 0),
  precio_galon    monto NOT NULL CHECK (precio_galon > 0),    -- precio fijo del snapshot (gasolina.precio_fijo_galon)
  valor           NUMERIC(14,2) GENERATED ALWAYS AS (round(galones * precio_galon, 0)) STORED,
  recibo_id       UUID REFERENCES archivo(id),
  aprobado_por    UUID REFERENCES usuario(id),
  aprobado_en     TIMESTAMPTZ,
  anulado         BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo  TEXT,
  anulado_por     UUID REFERENCES usuario(id),
  anulado_en      TIMESTAMPTZ,
  dispositivo_id  UUID REFERENCES dispositivo(id),
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por  UUID REFERENCES usuario(id),
  CONSTRAINT ck_tanqueo_aprobacion CHECK ((aprobado_por IS NULL) = (aprobado_en IS NULL)),
  CONSTRAINT ck_tanqueo_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

CREATE TABLE compra_gasolina (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id      UUID NOT NULL REFERENCES jornada(id),
  galones         NUMERIC(7,2) NOT NULL CHECK (galones > 0),
  valor           monto NOT NULL CHECK (valor > 0),
  proveedor       VARCHAR(80),
  medio_pago_id   SMALLINT REFERENCES medio_pago(id),         -- NULL = no sale de la caja
  soporte_id      UUID REFERENCES archivo(id),
  anulado         BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo  TEXT,
  anulado_por     UUID REFERENCES usuario(id),
  anulado_en      TIMESTAMPTZ,
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por  UUID REFERENCES usuario(id),
  CONSTRAINT ck_compra_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

CREATE TABLE gasto (
  id              UUID PRIMARY KEY,
  jornada_id      UUID NOT NULL REFERENCES jornada(id),
  tipo_gasto_id   SMALLINT NOT NULL REFERENCES tipo_gasto(id),
  moto_id         UUID REFERENCES moto(id),                   -- obligatoria si el tipo entra en la liquidación (trigger)
  valor           monto NOT NULL CHECK (valor > 0),
  descripcion     VARCHAR(200) NOT NULL CHECK (length(btrim(descripcion)) >= 3),
  medio_pago_id   SMALLINT REFERENCES medio_pago(id),         -- NULL = no sale de la caja
  soporte_id      UUID REFERENCES archivo(id),
  anulado         BOOLEAN NOT NULL DEFAULT false,
  anulado_motivo  TEXT,
  anulado_por     UUID REFERENCES usuario(id),
  anulado_en      TIMESTAMPTZ,
  dispositivo_id  UUID REFERENCES dispositivo(id),
  registrado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrado_por  UUID REFERENCES usuario(id),
  CONSTRAINT ck_gasto_anulado CHECK (NOT anulado OR (anulado_motivo IS NOT NULL AND anulado_en IS NOT NULL))
);

CREATE TABLE novedad (
  id                    UUID PRIMARY KEY,
  jornada_id            UUID NOT NULL REFERENCES jornada(id),
  tipo_novedad_id       SMALLINT NOT NULL REFERENCES tipo_novedad(id),
  moto_id               UUID REFERENCES moto(id),
  servicio_id           UUID REFERENCES servicio(id),
  medio_pago_id         SMALLINT REFERENCES medio_pago(id),   -- para descuadres de caja
  responsable_empleado  UUID REFERENCES empleado(id),
  responsable_usuario   UUID REFERENCES usuario(id),
  descripcion           TEXT NOT NULL CHECK (length(descripcion) BETWEEN 10 AND 1000),
  valor_ajuste          monto_signo NOT NULL DEFAULT 0,
  estado                estado_novedad NOT NULL DEFAULT 'reportada',
  reportado_por         UUID NOT NULL REFERENCES usuario(id),
  reportado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  resuelto_por          UUID REFERENCES usuario(id),
  resuelto_en           TIMESTAMPTZ,
  comentario_resolucion VARCHAR(500),
  dispositivo_id        UUID REFERENCES dispositivo(id),
  CONSTRAINT ck_novedad_resolucion CHECK ((estado = 'reportada') = (resuelto_en IS NULL))
);

CREATE TABLE novedad_archivo (
  novedad_id UUID NOT NULL REFERENCES novedad(id),
  archivo_id UUID NOT NULL REFERENCES archivo(id),
  PRIMARY KEY (novedad_id, archivo_id)
);

-- ---------------------------------------------------------------------
-- Caja, firmas y liquidación
-- ---------------------------------------------------------------------
CREATE TABLE cierre_caja (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id       UUID NOT NULL UNIQUE REFERENCES jornada(id),
  total_vendido    monto NOT NULL DEFAULT 0,
  total_dron       monto NOT NULL DEFAULT 0,
  total_egresos    monto NOT NULL DEFAULT 0,
  total_esperado   monto_signo NOT NULL DEFAULT 0,
  total_contado    monto NOT NULL DEFAULT 0,
  diferencia_total NUMERIC(14,2) GENERATED ALWAYS AS (total_contado - total_esperado) STORED,
  observaciones    VARCHAR(1000),
  preparado_por    UUID REFERENCES usuario(id),
  preparado_en     TIMESTAMPTZ,
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cierre_caja_medio (
  cierre_caja_id UUID     NOT NULL REFERENCES cierre_caja(id),
  jornada_id     UUID     NOT NULL REFERENCES jornada(id),   -- redundante, para el trigger de bloqueo
  medio_pago_id  SMALLINT NOT NULL REFERENCES medio_pago(id),
  valor_esperado monto_signo NOT NULL,
  valor_contado  monto,
  diferencia     NUMERIC(14,2) GENERATED ALWAYS AS (valor_contado - valor_esperado) STORED,
  soporte_id     UUID REFERENCES archivo(id),
  novedad_id     UUID REFERENCES novedad(id),                -- novedad de descuadre
  PRIMARY KEY (cierre_caja_id, medio_pago_id)
);

CREATE TABLE firma_jornada (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id          UUID NOT NULL REFERENCES jornada(id),
  version_liquidacion SMALLINT NOT NULL,
  etapa               etapa_firma NOT NULL,
  usuario_id          UUID NOT NULL REFERENCES usuario(id),
  firmado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  hash_resumen        CHAR(64) NOT NULL CHECK (hash_resumen ~ '^[0-9a-f]{64}$'),
  comentario          VARCHAR(500),
  vigente             BOOLEAN NOT NULL DEFAULT true,
  invalidada_en       TIMESTAMPTZ,
  invalidada_motivo   VARCHAR(300),
  CONSTRAINT ck_firma_invalidada CHECK (vigente = (invalidada_en IS NULL))
);

CREATE TABLE liquidacion_moto (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id         UUID NOT NULL REFERENCES jornada(id),
  moto_id            UUID NOT NULL REFERENCES moto(id),
  version            SMALLINT NOT NULL CHECK (version >= 1),
  vigente            BOOLEAN  NOT NULL DEFAULT true,
  servicios          INTEGER  NOT NULL CHECK (servicios >= 0),
  minutos_facturados INTEGER  NOT NULL CHECK (minutos_facturados >= 0),
  valor_venta        monto NOT NULL,
  pct_empresa        porcentaje NOT NULL,
  ingreso_empresa    monto NOT NULL,
  neto               monto NOT NULL,
  galones            NUMERIC(7,2) NOT NULL CHECK (galones >= 0),
  gasolina           monto NOT NULL,                          -- galones × precio fijo (RN-08)
  otros_playa        monto NOT NULL,
  planillera         monto NOT NULL,
  almuerzo           monto NOT NULL,
  base_calculo       monto_signo NOT NULL,
  motorista          monto NOT NULL,                          -- comisión 20 % (bruto)
  mantenimiento      monto NOT NULL,                          -- 10 % del motorista, descontado de su pago
  motorista_neto     monto NOT NULL,                          -- lo que se transfiere a los motoristas
  ingreso_dueno      monto_signo NOT NULL,
  parametros         JSONB NOT NULL,                          -- valores usados en el cálculo
  hash_calculo       CHAR(64) NOT NULL,
  calculado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_liq_moto_version UNIQUE (jornada_id, moto_id, version),
  CONSTRAINT ck_liq_neto        CHECK (neto = valor_venta - ingreso_empresa),
  CONSTRAINT ck_liq_base        CHECK (base_calculo = neto - gasolina - otros_playa - planillera - almuerzo),
  CONSTRAINT ck_liq_dueno       CHECK (ingreso_dueno = base_calculo - motorista),
  CONSTRAINT ck_liq_motorista   CHECK (motorista_neto = motorista - mantenimiento),
  CONSTRAINT ck_liq_identidad   CHECK (valor_venta = ingreso_empresa + gasolina + otros_playa + planillera
                                                     + almuerzo + motorista + ingreso_dueno)
);

CREATE TABLE liquidacion_beneficiario (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id            UUID NOT NULL REFERENCES jornada(id),
  version               SMALLINT NOT NULL CHECK (version >= 1),
  vigente               BOOLEAN NOT NULL DEFAULT true,
  tipo                  tipo_beneficiario NOT NULL,
  dueno_id              UUID REFERENCES dueno(id),
  empleado_id           UUID REFERENCES empleado(id),
  moto_id               UUID REFERENCES moto(id),             -- para fondo de mantenimiento
  operador_nombre       VARCHAR(120),
  valor                 monto_signo NOT NULL,
  delta_version_anterior monto_signo NOT NULL DEFAULT 0,
  estado_transferencia  estado_transferencia NOT NULL DEFAULT 'pendiente',
  referencia            VARCHAR(60),
  transferido_por       UUID REFERENCES usuario(id),
  transferido_en        TIMESTAMPTZ,
  comprobante_id        UUID REFERENCES archivo(id),
  motivo_retencion      VARCHAR(300),
  CONSTRAINT ck_benef_dueno     CHECK ((tipo = 'dueno') = (dueno_id IS NOT NULL)),
  CONSTRAINT ck_benef_empleado  CHECK ((tipo IN ('motorista','planillero','ahorro_motorista')) = (empleado_id IS NOT NULL)),
  CONSTRAINT ck_benef_fondo     CHECK ((tipo = 'fondo_mantenimiento') = (moto_id IS NOT NULL)),
  CONSTRAINT ck_benef_dron      CHECK ((tipo = 'operador_dron') = (operador_nombre IS NOT NULL)),
  CONSTRAINT ck_benef_transfer  CHECK (estado_transferencia <> 'transferido'
                                      OR (referencia IS NOT NULL AND transferido_en IS NOT NULL AND valor > 0)),
  CONSTRAINT ck_benef_retenido  CHECK (estado_transferencia <> 'retenido' OR motivo_retencion IS NOT NULL)
);

CREATE TABLE jornada_motorista (                               -- lista del día (RN-11), ahorro y firma (RN-24)
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id         UUID NOT NULL REFERENCES jornada(id),
  empleado_id        UUID NOT NULL REFERENCES empleado(id),
  en_turno           BOOLEAN NOT NULL DEFAULT true,            -- entra en el reparto de la bolsa
  ahorro_voluntario  monto NOT NULL DEFAULT 0 CHECK (ahorro_voluntario = round(ahorro_voluntario, 0)),
  firmado_en         TIMESTAMPTZ,
  firmado_por        UUID REFERENCES usuario(id),
  dispositivo_id     UUID REFERENCES dispositivo(id),
  hash_firma         CHAR(64) CHECK (hash_firma IS NULL OR hash_firma ~ '^[0-9a-f]{64}$'),
  actualizado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_jornada_motorista UNIQUE (jornada_id, empleado_id),
  CONSTRAINT ck_jm_firma CHECK ((firmado_en IS NULL) = (hash_firma IS NULL)
                            AND (firmado_en IS NULL) = (firmado_por IS NULL))
);
-- Invalidar la firma (RF-065) = poner en NULL firmado_en, firmado_por y hash_firma; la auditoría guarda la anterior.

CREATE TABLE jornada_reapertura (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id        UUID NOT NULL REFERENCES jornada(id),
  version_anterior  SMALLINT NOT NULL,
  motivo            TEXT NOT NULL CHECK (length(motivo) >= 30),
  autorizado_por    UUID NOT NULL REFERENCES usuario(id),
  reabierta_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Sincronización, sesiones y notificaciones
-- ---------------------------------------------------------------------
CREATE TABLE operacion_sync (
  id              UUID PRIMARY KEY,                           -- clave de idempotencia del dispositivo
  dispositivo_id  UUID NOT NULL REFERENCES dispositivo(id),
  usuario_id      UUID NOT NULL REFERENCES usuario(id),
  tipo            VARCHAR(40) NOT NULL,                       -- p. ej. 'servicio.crear', 'servicio.salida'
  entidad_id      UUID,
  creada_en_disp  TIMESTAMPTZ NOT NULL,                       -- hora del dispositivo (corregida)
  recibida_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  resultado       resultado_sync NOT NULL,
  detalle         JSONB
);

CREATE TABLE sesion (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id     UUID NOT NULL REFERENCES usuario(id),
  dispositivo_id UUID REFERENCES dispositivo(id),
  refresh_hash   CHAR(64) NOT NULL UNIQUE,
  creada_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_en      TIMESTAMPTZ NOT NULL,
  revocada_en    TIMESTAMPTZ,
  ip             INET,
  user_agent     TEXT,
  CONSTRAINT ck_sesion_expira CHECK (expira_en > creada_en)
);

CREATE TABLE notificacion (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  UUID REFERENCES usuario(id),
  rol_destino rol_usuario,
  tipo        VARCHAR(40)  NOT NULL,
  titulo      VARCHAR(120) NOT NULL,
  cuerpo      VARCHAR(500),
  enlace      VARCHAR(200),
  datos       JSONB,
  creada_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  leida_en    TIMESTAMPTZ,
  CONSTRAINT ck_notif_destino CHECK (num_nonnulls(usuario_id, rol_destino) >= 1)
);

-- ---------------------------------------------------------------------
-- Auditoría (solo inserción)
-- ---------------------------------------------------------------------
CREATE TABLE auditoria.registro (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ocurrido_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  tabla          VARCHAR(63) NOT NULL,
  registro_id    TEXT,
  accion         CHAR(1) NOT NULL CHECK (accion IN ('I','U','D')),
  usuario_id     UUID,
  dispositivo_id UUID,
  ip             INET,
  motivo         TEXT,
  antes          JSONB,
  despues        JSONB
);

CREATE TABLE auditoria.evento_seguridad (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ocurrido_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  tipo              VARCHAR(40) NOT NULL,   -- login_ok, login_fallido, bloqueo, acceso_denegado, exportacion, cambio_rol...
  usuario_id        UUID,
  usuario_intentado VARCHAR(60),
  ip                INET,
  user_agent        TEXT,
  detalle           JSONB
);
```

> Las tablas `contrato`, `contrato_persona` y `contrato_plantilla` y las columnas `medio_pago.recargo_pct`, `pago.recargo_pct`, `pago.recargo` y `cierre_caja.total_recargos` (v1.5) están definidas en `db/migraciones/20261222000100_contrato_recargo.sql`.

### 6.4 Triggers de auditoría, bloqueo e integridad

```sql
-- La API fija el contexto al inicio de cada transacción:
--   SELECT set_config('app.usuario_id', :usuario, true),
--          set_config('app.dispositivo_id', :dispositivo, true),
--          set_config('app.ip', :ip, true),
--          set_config('app.motivo', :motivo, true);

-- 1) Auditoría genérica ------------------------------------------------
CREATE OR REPLACE FUNCTION auditoria.fn_auditar() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = alquiler, auditoria, public AS $$
DECLARE
  v_antes   JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'password_hash' - 'pin_hash' END;
  v_despues JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'password_hash' - 'pin_hash' END;
BEGIN
  IF TG_OP = 'UPDATE' AND v_antes = v_despues THEN
    RETURN NULL;                                    -- sin cambios reales
  END IF;
  INSERT INTO auditoria.registro (tabla, registro_id, accion, usuario_id, dispositivo_id, ip, motivo, antes, despues)
  VALUES (TG_TABLE_NAME,
          COALESCE(v_despues->>'id', v_antes->>'id'),
          left(TG_OP, 1),
          nullif(current_setting('app.usuario_id', true), '')::uuid,
          nullif(current_setting('app.dispositivo_id', true), '')::uuid,
          nullif(current_setting('app.ip', true), '')::inet,
          nullif(current_setting('app.motivo', true), ''),
          v_antes, v_despues);
  RETURN NULL;
END $$;

-- 2) Bloqueo de jornada cerrada y prohibición de borrado ---------------
CREATE OR REPLACE FUNCTION alquiler.fn_bloquear_jornada_cerrada() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_estado alquiler.estado_jornada;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Borrado físico no permitido en %: use anulación', TG_TABLE_NAME
      USING ERRCODE = 'P0002';
  END IF;
  SELECT estado INTO v_estado FROM alquiler.jornada WHERE id = NEW.jornada_id;
  IF v_estado = 'cerrada' THEN
    RAISE EXCEPTION 'La jornada % está cerrada: use la reapertura auditada', NEW.jornada_id
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- 3) Liquidación definitiva inmutable (solo se registran transferencias)
CREATE OR REPLACE FUNCTION alquiler.fn_liquidacion_inmutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las liquidaciones no se borran' USING ERRCODE = 'P0002';
  END IF;
  IF TG_TABLE_NAME = 'liquidacion_moto' THEN
    IF (to_jsonb(NEW) - 'vigente') <> (to_jsonb(OLD) - 'vigente') THEN
      RAISE EXCEPTION 'La liquidación por moto es inmutable' USING ERRCODE = 'P0003';
    END IF;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['vigente','estado_transferencia','referencia','transferido_por',
                              'transferido_en','comprobante_id','motivo_retencion'])
       <> (to_jsonb(OLD) - ARRAY['vigente','estado_transferencia','referencia','transferido_por',
                                 'transferido_en','comprobante_id','motivo_retencion']) THEN
      RAISE EXCEPTION 'Solo se pueden registrar datos de transferencia' USING ERRCODE = 'P0003';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- 4) Gasto con moto cuando el tipo entra en la liquidación -------------
CREATE OR REPLACE FUNCTION alquiler.fn_validar_gasto() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.moto_id IS NULL AND EXISTS (
       SELECT 1 FROM alquiler.tipo_gasto t
       WHERE t.id = NEW.tipo_gasto_id AND t.columna_liquidacion IS NOT NULL) THEN
    RAISE EXCEPTION 'El tipo de gasto exige moto' USING ERRCODE = 'P0004';
  END IF;
  RETURN NEW;
END $$;

-- 5) Tanqueo dentro de la capacidad del tanque -------------------------
CREATE OR REPLACE FUNCTION alquiler.fn_validar_tanqueo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.galones > (SELECT capacidad_tanque_gal FROM alquiler.moto WHERE id = NEW.moto_id) THEN
    RAISE EXCEPTION 'Los galones superan la capacidad del tanque' USING ERRCODE = 'P0005';
  END IF;
  RETURN NEW;
END $$;

-- 6) Marca de actualización --------------------------------------------
CREATE OR REPLACE FUNCTION alquiler.fn_tocar_actualizado() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END $$;

-- Asignación de triggers -------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  -- Auditoría en todas las tablas de negocio
  FOREACH t IN ARRAY ARRAY['usuario','dueno','empleado','moto','medio_pago','tipo_gasto','tipo_novedad','motivo_cambio_moto','servicio_cambio_moto',
      'parametro','plan_tarifa','tramo_pago_planillera','jornada','jornada_moto','servicio','pago',
      'registro_dron','tanqueo','compra_gasolina','gasto','novedad','novedad_archivo','cierre_caja',
      'cierre_caja_medio','firma_jornada','liquidacion_moto','liquidacion_beneficiario','jornada_motorista',
      'jornada_reapertura']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_auditar AFTER INSERT OR UPDATE OR DELETE ON alquiler.%1$I
                    FOR EACH ROW EXECUTE FUNCTION auditoria.fn_auditar()', t);
  END LOOP;

  -- Bloqueo por jornada cerrada en tablas transaccionales
  FOREACH t IN ARRAY ARRAY['jornada_moto','servicio','pago','registro_dron','tanqueo','compra_gasolina',
      'gasto','novedad','cierre_caja','cierre_caja_medio','jornada_motorista','servicio_cambio_moto']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_bloqueo BEFORE INSERT OR UPDATE OR DELETE ON alquiler.%1$I
                    FOR EACH ROW EXECUTE FUNCTION alquiler.fn_bloquear_jornada_cerrada()', t);
  END LOOP;

  -- actualizado_en
  FOREACH t IN ARRAY ARRAY['usuario','dueno','empleado','moto','jornada','jornada_moto','servicio','cierre_caja',
      'jornada_motorista']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_actualizado BEFORE UPDATE ON alquiler.%1$I
                    FOR EACH ROW EXECUTE FUNCTION alquiler.fn_tocar_actualizado()', t);
  END LOOP;
END $$;

CREATE TRIGGER trg_liq_moto_inmutable BEFORE UPDATE OR DELETE ON alquiler.liquidacion_moto
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_liquidacion_inmutable();
CREATE TRIGGER trg_liq_benef_inmutable BEFORE UPDATE OR DELETE ON alquiler.liquidacion_beneficiario
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_liquidacion_inmutable();
CREATE TRIGGER trg_gasto_validar BEFORE INSERT OR UPDATE ON alquiler.gasto
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_validar_gasto();
CREATE TRIGGER trg_tanqueo_validar BEFORE INSERT OR UPDATE ON alquiler.tanqueo
  FOR EACH ROW EXECUTE FUNCTION alquiler.fn_validar_tanqueo();
```

**Orden de la aprobación del cierre** (una sola transacción `SERIALIZABLE`):
1. Verificar las precondiciones de RF-042.
2. Insertar `liquidacion_moto` y `liquidacion_beneficiario` con la versión N.
3. Pasar los servicios «finalizado» a «liquidado».
4. Insertar la firma «aprobacion».
5. Actualizar `jornada.estado = 'cerrada'`, `cerrada_en` y `version_liquidacion = N`.

Desde el paso 5, los triggers de bloqueo rechazan cualquier cambio.

**Reapertura** (una sola transacción; la jornada sale de «cerrada» primero para que los triggers de bloqueo permitan los pasos siguientes):
1. Insertar `jornada_reapertura`.
2. Actualizar `jornada.estado = 'en_cierre'` y `cerrada_en = NULL`.
3. Marcar `vigente = false` en las firmas y en las liquidaciones de la versión N.
4. Pasar los servicios «liquidado» a «finalizado» (RN-16).

### 6.5 Índices, vistas, permisos y datos iniciales

```sql
-- Índices para consultas frecuentes ------------------------------------
CREATE UNIQUE INDEX ux_servicio_moto_en_agua ON alquiler.servicio (moto_id) WHERE estado = 'en_agua';
CREATE INDEX ix_servicio_jornada_moto  ON alquiler.servicio (jornada_id, moto_id) WHERE estado <> 'anulado';
CREATE INDEX ix_servicio_jornada_estado ON alquiler.servicio (jornada_id, estado);
CREATE INDEX ix_servicio_motorista     ON alquiler.servicio (motorista_id, jornada_id);
CREATE INDEX ix_servicio_vendedor      ON alquiler.servicio (vendedor_id, jornada_id) WHERE vendedor_id IS NOT NULL;
CREATE UNIQUE INDEX ux_pago_referencia ON alquiler.pago (medio_pago_id, referencia)
  WHERE referencia IS NOT NULL AND NOT anulado;
CREATE INDEX ix_pago_jornada_medio     ON alquiler.pago (jornada_id, medio_pago_id) WHERE NOT anulado;
CREATE INDEX ix_pago_servicio          ON alquiler.pago (servicio_id) WHERE NOT anulado;
CREATE INDEX ix_tanqueo_jornada_moto   ON alquiler.tanqueo (jornada_id, moto_id) WHERE NOT anulado;
CREATE INDEX ix_gasto_jornada_moto     ON alquiler.gasto (jornada_id, moto_id) WHERE NOT anulado;
CREATE INDEX ix_novedad_jornada_estado ON alquiler.novedad (jornada_id, estado);
CREATE INDEX ix_moto_dueno             ON alquiler.moto (dueno_id);
CREATE UNIQUE INDEX ux_firma_vigente   ON alquiler.firma_jornada (jornada_id, version_liquidacion, etapa) WHERE vigente;
CREATE UNIQUE INDEX ux_liq_moto_vigente ON alquiler.liquidacion_moto (jornada_id, moto_id) WHERE vigente;
CREATE INDEX ix_benef_jornada          ON alquiler.liquidacion_beneficiario (jornada_id, version);
CREATE INDEX ix_benef_dueno            ON alquiler.liquidacion_beneficiario (dueno_id) WHERE dueno_id IS NOT NULL;
CREATE INDEX ix_benef_empleado         ON alquiler.liquidacion_beneficiario (empleado_id) WHERE empleado_id IS NOT NULL;
CREATE INDEX ix_benef_pendientes       ON alquiler.liquidacion_beneficiario (estado_transferencia) WHERE vigente;
CREATE INDEX ix_notif_usuario          ON alquiler.notificacion (usuario_id, leida_en);
CREATE INDEX ix_notif_rol              ON alquiler.notificacion (rol_destino, creada_en DESC);
CREATE INDEX ix_sync_dispositivo       ON alquiler.operacion_sync (dispositivo_id, recibida_en DESC);
CREATE INDEX ix_sesion_usuario         ON alquiler.sesion (usuario_id) WHERE revocada_en IS NULL;
CREATE INDEX ix_aud_tabla_registro     ON auditoria.registro (tabla, registro_id);
CREATE INDEX ix_aud_fecha              ON auditoria.registro USING brin (ocurrido_en);
CREATE INDEX ix_aud_usuario            ON auditoria.registro (usuario_id, ocurrido_en DESC);
CREATE INDEX ix_seg_fecha              ON auditoria.evento_seguridad USING brin (ocurrido_en);

-- Vistas de apoyo -------------------------------------------------------
CREATE VIEW alquiler.v_ventas_moto_jornada AS
SELECT s.jornada_id,
       s.moto_id,
       count(*)                                         AS servicios,
       sum(s.minutos_contratados + s.minutos_exceso)    AS minutos_facturados,
       sum(s.valor_total)                               AS valor_venta
FROM alquiler.servicio s
WHERE s.estado <> 'anulado'
GROUP BY s.jornada_id, s.moto_id;

CREATE VIEW alquiler.v_esperado_caja AS
WITH mov AS (
  SELECT jornada_id, medio_pago_id,  valor FROM alquiler.pago            WHERE NOT anulado
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.gasto           WHERE NOT anulado AND medio_pago_id IS NOT NULL
  UNION ALL
  SELECT jornada_id, medio_pago_id, -valor FROM alquiler.compra_gasolina WHERE NOT anulado AND medio_pago_id IS NOT NULL
)
SELECT jornada_id, medio_pago_id, sum(valor) AS valor_esperado
FROM mov
GROUP BY jornada_id, medio_pago_id;

-- Rubros acumulables (RF-035, RN-12): solo liquidaciones definitivas vigentes
-- P-K: el fondo es una bolsa común (un solo saldo); el aporte por moto es detalle.
CREATE VIEW alquiler.v_fondo_mantenimiento AS
SELECT coalesce(sum(b.valor), 0)::NUMERIC(14,2) AS saldo_acumulado, max(j.fecha) AS ultimo_aporte
FROM alquiler.liquidacion_beneficiario b
JOIN alquiler.jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'fondo_mantenimiento';

CREATE VIEW alquiler.v_fondo_mantenimiento_aportes AS
SELECT b.moto_id, sum(b.valor) AS aportado, max(j.fecha) AS ultimo_aporte
FROM alquiler.liquidacion_beneficiario b
JOIN alquiler.jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'fondo_mantenimiento'
GROUP BY b.moto_id;

-- P-L: ahorro retenido a cada motorista (las entregas de RF-066 se restan cuando existan)
CREATE VIEW alquiler.v_ahorro_motorista AS
SELECT b.empleado_id, sum(b.valor) AS retenido_acumulado, max(j.fecha) AS ultimo_aporte
FROM alquiler.liquidacion_beneficiario b
JOIN alquiler.jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'ahorro_motorista'
GROUP BY b.empleado_id;

CREATE VIEW alquiler.v_diferencia_gasolina AS
SELECT j.fecha, j.precio_real_galon, b.valor AS diferencia,
       sum(b.valor) OVER (ORDER BY j.fecha) AS acumulado
FROM alquiler.liquidacion_beneficiario b
JOIN alquiler.jornada j ON j.id = b.jornada_id
WHERE b.vigente AND b.tipo = 'diferencia_gasolina';

-- Roles de base de datos -------------------------------------------------
CREATE ROLE app_runtime  LOGIN;   -- contraseña desde el gestor de secretos
CREATE ROLE app_reportes LOGIN;   -- solo lectura para reportes
GRANT USAGE ON SCHEMA alquiler, auditoria TO app_runtime, app_reportes;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA alquiler TO app_runtime;
GRANT DELETE ON alquiler.sesion, alquiler.notificacion TO app_runtime;   -- limpieza técnica
GRANT USAGE ON ALL SEQUENCES IN SCHEMA alquiler TO app_runtime;
GRANT SELECT ON auditoria.registro TO app_runtime;                       -- inserta solo el trigger
GRANT SELECT, INSERT ON auditoria.evento_seguridad TO app_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA alquiler, auditoria TO app_reportes;
REVOKE UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA auditoria FROM PUBLIC, app_runtime, app_reportes;

-- Datos iniciales ---------------------------------------------------------
INSERT INTO alquiler.medio_pago (codigo, nombre, es_efectivo, requiere_referencia, requiere_soporte_cierre, orden) VALUES
  ('efectivo','Efectivo', true, false, false, 1),
  ('davivienda','Davivienda', false, true, false, 2),
  ('nequi','Nequi', false, true, false, 3),
  ('daviplata','Daviplata', false, true, false, 4),
  ('bancolombia','Bancolombia', false, true, false, 5),
  ('datafono','Datáfono', false, true, true, 6);

INSERT INTO alquiler.tipo_gasto (codigo, nombre, columna_liquidacion) VALUES
  ('almuerzo','Almuerzo','almuerzo'),
  ('otros_playa','Otros gastos de playa','otros_playa'),
  ('insumos','Insumos', NULL),
  ('otro_egreso','Otro egreso', NULL);

INSERT INTO alquiler.tipo_novedad (codigo, nombre, requiere_foto, permite_ajuste_valor) VALUES
  ('dano','Daño', true, true),
  ('incidente','Incidente', true, true),
  ('exceso','Exceso de tiempo', false, true),
  ('devolucion','Devolución al cliente', false, true),
  ('descuadre','Descuadre de caja', false, false),
  ('otro','Otro', false, false);

INSERT INTO alquiler.plan_tarifa (nombre, minutos, valor, vigente_desde) VALUES
  ('15 minutos', 15, 120000, DATE '2026-12-07'),
  ('60 minutos', 60, 400000, DATE '2026-12-07');

INSERT INTO alquiler.tramo_pago_planillera (minutos_desde, minutos_hasta, valor, vigente_desde) VALUES
  (1, 180, 35000, DATE '2026-12-07');

INSERT INTO alquiler.motivo_cambio_moto (codigo, nombre, a_mantenimiento) VALUES
  ('falla_mecanica', 'FALLA MECÁNICA', true),
  ('otra', 'OTRA', false);

INSERT INTO alquiler.parametro (clave, valor, vigente_desde) VALUES
  ('empresa.porcentaje', '20', DATE '2026-12-07'),
  ('motorista.porcentaje', '20', DATE '2026-12-07'),
  ('motorista.retiene_ahorro', 'true', DATE '2026-12-07'),
  ('motorista.reparto', '"partes_iguales"', DATE '2026-12-07'),
  ('mantenimiento.porcentaje', '10', DATE '2026-12-07'),
  ('tarifa.valor_minuto', '8000', DATE '2026-12-07'),
  ('tarifa.repite_bloque_60', 'true', DATE '2026-12-07'),
  ('exceso.tolerancia_minutos', '0', DATE '2026-12-07'),
  ('exceso.redondeo', '"arriba"', DATE '2026-12-07'),
  ('gasolina.precio_fijo_galon', '17500', DATE '2026-12-07'),
  ('dron.porcentaje_empresa', '20', DATE '2026-12-07'),
  ('dron.recaudo_en_caja', 'true', DATE '2026-12-07'),
  ('planillera.base', '"jornada"', DATE '2026-12-07'),
  ('planillera.redondeo_hora', '"media_hora"', DATE '2026-12-07'),
  ('planillera.reparto', '"iguales_por_moto"', DATE '2026-12-07'),
  ('planillera.reparto_multiplo', '5000', DATE '2026-12-07'),
  ('almuerzo.reparto', '"uno_por_moto"', DATE '2026-12-07'),
  ('planillera.valor_hora_adicional', '15000', DATE '2026-12-07'),
  ('liquidacion.base_negativa', '"cargo_dueno"', DATE '2026-12-07'),
  ('caja.tolerancia', '0', DATE '2026-12-07'),
  ('alerta.minutos_previos', '3', DATE '2026-12-07'),
  ('salida.permite_sin_pago', 'false', DATE '2026-12-07'),
  ('dueno.ve_preliminar', 'false', DATE '2026-12-07'),
  ('reapertura.dias_maximos', '30', DATE '2026-12-07'),
  ('clientes.meses_anonimizacion', '24', DATE '2026-12-07');
-- Las motos (ESCORPION II, MELISSA I, MISS NATALY II, DEREK, CELI) se cargan con sus dueños reales en la semana 1 (S-08).
```

### 6.6 Estrategia de copias de respaldo

| Elemento | Política |
|---|---|
| Copia lógica completa | `pg_dump` en formato personalizado (`-Fc`) todos los días a las 23:30 (hora de Colombia), después del cierre. Cifrada (AES-256) y enviada a un almacenamiento de objetos en otra región o con otro proveedor. |
| Archivo continuo de WAL | Habilitado (`archive_mode = on`) con envío del WAL a almacenamiento externo, para recuperación a un punto en el tiempo (PITR) con un RPO ≤ 15 minutos. |
| Retención | Diarias: 30 días. Semanales (domingo): 12 semanas. Mensuales (día 1): 12 meses. WAL: 14 días. |
| Archivos (fotos, soportes, PDF) | Versionado del *bucket* activado. Replicación diaria a una segunda ubicación. Retención de versiones borradas: 90 días. |
| Prueba de restauración | Mensual, en un ambiente aislado. Se verifica el conteo de registros y la identidad de liquidación (RN-09) de la última jornada. El resultado queda registrado. |
| Objetivos | RPO ≤ 15 min (con WAL) o ≤ 24 h (solo con la copia diaria). RTO ≤ 4 h. |
| Monitoreo | Alerta al administrador técnico si una copia falla o no se ejecuta en 26 horas. |
| Exportación del cliente | El administrador puede descargar en cualquier momento un Excel completo de un rango de jornadas (RF-050) como respaldo propio. |

---

## 7. Especificación de interfaz de usuario (UI/UX) y mapa de pantallas

### 7.1 Sistema de diseño

**Base técnica:**
- Tailwind CSS 3 con `@tailwindcss/forms`.
- Tipografía **Inter** (Google Fonts, pesos 300–800).
- `font-mono` con `tabular-nums` para cifras, montos, tiempos y contadores.
- Iconos **Material Symbols Outlined**, más SVG de trazo limpio (`stroke-width="2"`) cuando haga falta un icono propio.

**Tokens de color**

| Token | Valor | Uso |
|---|---|---|
| `fondo` | `#F8FAFC` (`bg-slate-50`) | Fondo de la aplicación |
| `superficie` | `#FFFFFF` + `shadow-sm` + borde `slate-200` / `slate-100` | Tarjetas, tablas, modales |
| `primario` (Ocean Blue) | `#0071BB`; *hover* `#005B96`; oscuro `#0369A1` | Acciones principales, ítem activo, serie principal |
| `cian` | `#00B7D9` | Degradados, bordes interactivos, segunda serie |
| `cielo` (Sky Soft) | `#9FD7E5` | Fondos suaves, selección (`bg-[#9FD7E5]/20`) |
| `exito` | `#69B75E` (puntos, barras, iconos); texto `emerald-700` `#047857`; fondo `emerald-50` | Disponible, caja cuadrada, en línea, transferido |
| `alerta` | `#FEC800` y Earth Gold `#A28034` (fondos, barras, iconos); texto `amber-700` `#B45309`; fondo `amber-50` | Por vencer, pendiente, advertencia |
| `peligro` | `#F7003C` (puntos, contador de la campana, barras); texto `rose-600` `#E11D48` o `rose-700`; fondo `rose-50` | Vencido, daño, anular, descuadre, error |
| `especial` | Rayado naranja `#F97316` / `#EA580C` | Leyendas y barras de retiros, novedades especiales, saldo retenido |
| `neutros` | `slate-900` (títulos), `slate-700` (texto), `slate-500` (secundario), `slate-400` (rótulos) | Texto |

**Contraste.** Los textos sobre blanco cumplen 4,5:1 o más. `#69B75E`, `#FEC800`, `#A28034` (en tamaños pequeños) y `#F7003C` no se usan como color de texto sobre blanco, sino en fondos, puntos, barras e iconos acompañados de texto en su tono oscuro (`emerald-700`, `amber-700`, `rose-600/700`). Nunca se comunica un estado solo con color: siempre hay icono y texto.

**Componentes**

| Componente | Especificación |
|---|---|
| Botón primario | `bg-gradient-to-r from-sky-600 to-cyan-600 text-white rounded-lg px-4 py-2 font-semibold`; *hover* con más saturación; foco `ring-2 ring-offset-2 ring-[#00B7D9]` |
| Botón secundario | `bg-white border border-slate-200 text-slate-700 rounded-lg`; *hover* `bg-slate-50` |
| Botón de peligro | `bg-rose-600 text-white rounded-lg`; solo para «Anular» y «Rechazar», siempre con confirmación |
| Tarjeta KPI | Tarjeta blanca; icono en contenedor `rounded-xl` con fondo pastel (`sky-50`, `emerald-50`, `amber-50`, `rose-50`); rótulo `text-xs text-slate-500`; cifra `text-2xl font-semibold font-mono tabular-nums` |
| Insignia de estado | *Pill* `rounded-full px-2.5 py-0.5 text-xs font-medium` con punto indicador de 6 px: Disponible (verde), En el agua (azul), Por vencer (ámbar), Vencido (carmesí con `animate-pulse`), Tanqueando (dorado), Mantenimiento (gris), Anulado (gris tachado), Con novedad (naranja) |
| Tabla | Cabecera `bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500`; filas `hover:bg-slate-50`; cifras alineadas a la derecha con `tabular-nums`; acciones compactas por fila (iconos con *tooltip*); paginación completa (primera, anterior, números, siguiente, última, tamaño de página) |
| Barra de filtros | Tarjeta blanca con campos en línea (fecha, moto, estado, medio, persona), botones «Aplicar» y «Limpiar», y filtros activos como *chips* |
| Modal de confirmación | Capa `bg-slate-900/40 backdrop-blur-sm`; tarjeta `rounded-2xl`; título, resumen de la acción y su efecto; campo de motivo cuando aplica; botones Cancelar / Confirmar |
| Toast | Esquina superior derecha en escritorio e inferior en móvil; 4 s; variantes de éxito, información, alerta y error con icono; las de error persisten hasta cerrarlas |
| Cronómetro | `font-mono tabular-nums`; en playa ≥ 28 px; barra de progreso de 6 px: azul hasta el aviso, ámbar en el aviso, carmesí al vencer |
| Indicador de conexión | *Pill* «En línea» (punto verde con `animate-ping`), «Sin conexión» (gris), «Sincronizando n» (azul con giro) |
| Estado vacío | Ilustración lineal, mensaje y acción principal |
| Cargando | *Skeletons* con las formas de tarjetas y filas |

### 7.2 Layout de escritorio (oficina)

- **Sidebar fijo de 260 px:**
  - **Encabezado de marca:** icono en un cuadrado `rounded-xl` con degradado de `#0071BB` a `#00B7D9`, nombre «Malibú Sky» y subtítulo «Gestión de alquileres».
  - **Navegación agrupada**, con títulos `text-[10px] font-bold uppercase tracking-wider text-slate-400`:
    - **PRINCIPAL**: Tablero, Operación en vivo.
    - **OPERACIÓN**: Servicios, Gasolina, Gastos y novedades, Dron.
    - **CAJA Y CIERRE**: Caja, Cierre del día, Liquidaciones.
    - **CATÁLOGOS**: Flota, Dueños, Personal.
    - **REPORTES**: Reportes, Jornadas.
    - **ADMINISTRACIÓN**: Tarifas y parámetros, Usuarios, Auditoría.
  - **Ítem activo:** `bg-[#9FD7E5]/20 text-[#0071BB] font-semibold border-r-2 border-[#0071BB]`.
  - **Pie:** versión del Sistema e indicador «Online».
  - Cada rol solo ve las entradas de la matriz 3.3.
- **Encabezado utilitario de `h-14`:**
  - *Breadcrumb* de la ubicación.
  - *Pill* de jornada en vivo («Jornada abierta · 7 dic», con punto pulsante `animate-ping`).
  - Campana de notificaciones con contador `#F7003C`.
  - Perfil con avatar circular en degradado (iniciales), nombre, rol y botón de cerrar sesión.
- **Área de contenido:**
  - Encabezado de sección (título, descripción breve, acciones primaria y secundaria).
  - Fila de KPIs (`grid grid-cols-2 sm:grid-cols-4 gap-4`).
  - Barra de filtros, tabla o contenido principal, paginación.

### 7.3 Adaptación móvil (playa)

- Misma paleta, tipografía y componentes.
- El sidebar se convierte en una **barra de navegación inferior** de 4 pestañas (Playa, Servicios, Registrar, Mi día) y un menú «Más» en hoja inferior.
- Encabezado compacto con el indicador de conexión, el número de pendientes y la campana.
- Prioridad visual: **tarjetas grandes por moto** a ancho completo, con:
  - Nombre.
  - Insignia de estado.
  - Cronómetro con el tiempo transcurrido y restante, y la barra de progreso.
  - Gasolina en porcentaje o galones del último tanqueo.
  - Motorista.
  - Botón de acción contextual («Marcar salida», «Marcar llegada», «Cobrar saldo»).
- **Botón flotante** `+ Nuevo alquiler` (degradado primario, 56 px, esquina inferior derecha, sobre la barra inferior).
- **Modo de alto contraste** (interruptor en «Más», recordado por dispositivo): fondo blanco puro, texto `slate-900`, bordes de 2 px, estados con fondos sólidos y texto blanco o negro con contraste ≥ 7:1.
- Formularios en **hojas inferiores** a pantalla completa, con teclado numérico para montos y galones, botones de 48 px de alto y confirmación con resumen.

### 7.4 Inventario de pantallas — Escritorio

| Id | Pantalla | Contenido |
|---|---|---|
| O-01 | Inicio de sesión | Usuario, contraseña, «Mostrar contraseña», mensajes genéricos, bloqueo temporal. Logo y fondo con degradado suave. |
| O-02 | Tablero | **KPIs**: Ventas del día, Servicios, Horas en el agua, Estado de caja (Cuadrada / Con diferencias / Sin arqueo). **Paneles**: ventas por moto (barras horizontales con montos a la derecha); medios de pago (barra apilada o dona con leyenda y porcentajes); motos en el agua (lista con cronómetros y alerta); alertas abiertas (novedades por resolver, tanqueos por aprobar, vencidos); actividad reciente (últimos 10 eventos). **Tiempo real**: todos los paneles. |
| O-03 | Operación en vivo | Cuadrícula de tarjetas por moto (igual a M-02); filtros por estado; acciones según el rol; banner si hay dispositivos sin sincronizar. |
| O-04 | Servicios | **Filtros**: fecha o rango, moto, estado, motorista, vendedor, medio de pago, «con novedad», «con saldo». **Columnas**: Hora, Moto, Cliente, Plan, Min. adicionales, Motorista, Vendedor, Salida, Llegada, Tiempo de uso, Exceso, Alquiler, Dron, Pagado, Saldo, Estado, Acciones (ver, cobrar, anular). Del día: tiempo total de uso de cada moto. **KPIs**: Servicios, Total vendido, Dron, Excesos cobrados, Saldos pendientes. Exportar a Excel. |
| O-05 | Detalle de servicio (panel lateral) | Datos del servicio, línea de tiempo de estados con usuario y hora, pagos (medio, valor, referencia, comprobante), novedades con fotos, auditoría del registro. Acciones: cobrar, registrar devolución (RF-074), corregir hora (JP/ADM), corregir la moto (JP/ADM, ya terminado, RF-075), cambiar plan o moto (antes de salir), anular (modal con motivo y autorización). |
| O-06 | Gasolina | **Pestañas** Tanqueos / Compras / Consumo por moto. **Tanqueos**: Hora, Moto, Galones, Precio fijo, Valor, Recibo, Registró, Aprobó, Estado, Acciones (aprobar, anular). **Consumo**: galones y valor a precio fijo por moto; campo «Precio real del galón hoy» con el valor sugerido (RF-025), editable por SEC y ADM con motivo; costo real y diferencia de gasolina del día y acumulada del mes. **KPIs**: Galones, Valor a precio fijo, Precio real, Diferencia de gasolina. |
| O-07 | Gastos y novedades | **Pestañas** Gastos / Novedades. **Gastos**: Hora, Tipo, Moto, Descripción, Valor, Medio, Soporte, Registró, Acciones. **Novedades**: Hora, Tipo, Moto, Servicio, Descripción, Ajuste, Fotos (miniaturas con visor), Estado, Reportó, Acciones («Resolver»: aprobar, rechazar, avisar, aprobar con las credenciales de otra persona o registrar la devolución). Filtro por estado; «Reportadas» por defecto. |
| O-08 | Dron | Registros del día: Operador, Descripción, Valor producido, % empresa, Empresa, Operador, Pagos. KPIs: Producido, Empresa. Formulario en modal. |
| O-09 | Caja | Tabla por medio de pago: Medio, Ingresos, Egresos, Esperado, Contado (editable), Diferencia (con color e icono), Soporte, Novedad. Totales al pie. Panel de control de RN-15. Acciones: Guardar arqueo, Registrar descuadre. Alerta si hay saldos de servicios pendientes. |
| O-10 | Cierre del día | Lista de verificación de RF-042 con un enlace a cada caso y regreso al cierre; estado de sincronización por dispositivo; resumen final (RN-15); cadena de firmas (tres pasos: firmante, fecha, hora y huella); botones «Iniciar cierre», «Firmar», «Devolver», «Aprobar y cerrar»; al cerrar, descarga del PDF del cierre. Modal de firma con contraseña y comentario. |
| O-11 | Liquidaciones | Selector de jornada y versión, con la marca «Preliminar» o «Definitiva vN». **Pestaña Por moto**: columnas de la planilla (Minutos, Venta, Empresa 20 %, Neto, Galones, Gasolina, Otros, Planillera, Almuerzo, Base, Motorista 20 %, Mantenimiento 10 %, Motorista neto, Dueño) con totales. **Pestaña Motoristas** (tabla de F-1): Funcionario, Motos, Comisión, Mantenimiento 10 %, Pago neto, Ahorro voluntario (editable por JP, SEC y ADM), Transferencia (pago neto − ahorro), Saldo de ahorro, Firma (firmado con fecha y hora, o «Pendiente»). **Pestaña Fondos**: saldo de la bolsa común del fondo de mantenimiento, con el aporte del día y el acumulado de cada moto como detalle; diferencia de gasolina del día y acumulada. **Pestaña Por beneficiario**: Tipo, Beneficiario, Valor, Delta vs. versión anterior, Cuenta (enmascarada), Estado de transferencia, Referencia, Acciones (registrar transferencia, retener). Exportar PDF y Excel; PDF por dueño. |
| O-12 | Flota | **KPIs**: motos activas, en el agua, en mantenimiento. Tabla: Código, Nombre, Dueño, Matrícula, Tanque (gal), Horómetro, % empresa propio, Estado, Acciones. Formulario en panel lateral. |
| O-13 | Dueños | Tabla: Nombre, Documento, Teléfono, Motos, Banco / cuenta (enmascarada), Usuario de consulta, Estado, Acciones. |
| O-14 | Personal | Tabla: Nombre, Documento, Cargo, Teléfono, Cuenta (enmascarada), Usuario, Estado, Acciones. |
| O-15 | Reportes | Tarjetas por reporte (RF-049, RF-050) con rango de fechas, filtros y botones PDF / Excel. Historial de exportaciones del usuario. |
| O-16 | Tarifas y parámetros | **Pestañas**: Planes de tarifa (tabla con vigencias), Porcentajes y reglas (parámetros con vigencia e historial), Pago de planillera (tramos), Catálogos (medios de pago, tipos de gasto, tipos de novedad y razones para cambiar la moto en el agua). Cada cambio pide la fecha de inicio de vigencia y confirmación. |
| O-17 | Usuarios | Tabla: Usuario, Nombre, Rol, Vínculo (empleado o dueño), Último acceso, Estado, Acciones (editar, restablecer contraseña, cerrar sesiones, inactivar o desbloquear). |
| O-18 | Auditoría | **Filtros**: rango, usuario, tabla, acción, identificador. **Columnas**: Fecha y hora, Usuario, Dispositivo, IP, Tabla, Registro, Acción, Motivo, Ver cambios (modal con la diferencia antes y después resaltada). Pestaña de eventos de seguridad. Exportar a Excel. |
| O-19 | Jornadas | Historial: Fecha, Estado, Servicios, Vendido, Caja, Versión, Cerrada por, Acciones (ver, PDF, reabrir con modal de motivo y contraseña). |
| O-20 | Empresa y marca | Nombre comercial, datos legales, contacto y logo. Edita ADM; consultan SEC y JP. |
| O-21 | Contrato | Texto del contrato (título, condiciones, declaración e instrucciones). Edita ADM; cada cambio es una versión nueva y lo firmado conserva la suya. |

### 7.5 Inventario de pantallas — Móvil (playa)

| Id | Pantalla | Contenido |
|---|---|---|
| M-01 | Ingreso / desbloqueo | Ingreso con usuario y contraseña; después, desbloqueo con PIN de 6 dígitos (teclado numérico grande) y «Cambiar de usuario». |
| M-02 | Playa hoy | Encabezado («Playa · Hoy», «2 en el agua · 1 disponible»), fila de espera con turnos y «Dar salida» (RF-070), botones «Motoristas» y «Horómetros», filtros rápidos por estado (*chips*), tarjetas por moto (7.3) con la hora de salida, el uso de hoy y las insignias de dron y menor, botón flotante «+ Nuevo alquiler». Si no hay jornada abierta, estado vacío con «Abrir jornada» (JP). Alertas: tarjeta ámbar «Faltan 3′», tarjeta carmesí «Vencido +2:15», vibración y sonido. |
| M-03 | Abrir jornada | Asistente de 3 pasos con barra de progreso: (1) motos disponibles con interruptores; (2) gasolina inicial con deslizador de 0–100 % y horómetro con foto por moto; (3) motoristas que trabajan hoy y planillera del día. Resumen y «Abrir jornada». |
| M-04 | Nuevo alquiler | Bloques como botones grandes («15 min · $120.000», «60 min · $400.000»), minutos adicionales con botones «+5» y «+15» y campo numérico, tiempo total y valor calculados en vivo (por ejemplo «90 min · $640.000»), sugerencia del bloque de 60 cuando aplica (RN-01), y contrato con acompañantes, dron y motorista del menor (RF-067); el cursor empieza en el nombre del cliente y, al agregar un acompañante, en el suyo. Botones «Dejar en la fila» y «Guardar y cobrar». |
| M-05 | Cobro | Total y saldo en grande; botones por medio de pago; casilla «Combinar formas de pago», con el valor de cada una, la suma y lo que falta; para efectivo, «Recibido» y «Cambio» calculados; para otros medios, referencia obligatoria y foto del comprobante; con exceso, «No cobrar el exceso» (RF-073); botón «Confirmar cobro», activo cuando la suma es igual al saldo. |
| M-06 | Moto en el agua / detalle de servicio | Cronómetro grande (transcurrido / contratado / restante), barra de progreso, datos del servicio, botones «Marcar llegada» y «Cambiar la moto» (RF-072, hasta la llegada). Al llegar: resumen de minutos, exceso y valor a cobrar, con acceso a M-05 y a «Reportar novedad». |
| M-07 | Tanqueo | Moto, galones (teclado decimal), precio fijo por galón ($17.500, solo lectura), valor calculado, foto del recibo, guardar. |
| M-08 | Gasto | Tipo (botones), moto (si aplica), valor, descripción, medio de pago si sale de la caja, foto del soporte. |
| M-09 | Novedad | Tipo, moto o servicio, descripción, ajuste propuesto (si aplica), cámara para hasta 5 fotos con vista previa y eliminación, enviar. |
| M-10 | Sincronización | Estado de conexión, lista de operaciones pendientes (tipo, hora, tamaño de fotos), operaciones en conflicto con acción para resolver, botón «Reintentar ahora». |
| M-11 | Mi día | Motorista: bolsa de comisiones del día, entre cuántos se reparte y su parte (preliminar o definitiva), alquileres que atendió, mantenimiento descontado (10 %) y pago neto, campo «Ahorro voluntario de hoy» (RF-064), botón «Firmar mi día» con PIN desde que inicia el cierre y estado de la firma (RF-065), estado de la transferencia. Planillera: minutos cobrados del día, pago total y lo que aporta cada moto. Vendedor: sus ventas del día. |
| M-12 | Más | «Por aprobar» (JP y ADM), «Ir a la oficina» (JP y ADM), alto contraste, silenciar o probar el sonido en este dispositivo, cambiar PIN, versión, cerrar sesión. |
| M-13 | Por aprobar | Novedades sin resolver de cualquier día, para JP y ADM; se abre desde M-02, M-12 y la campana (RF-029, RF-074). |

### 7.6 Pantallas del dueño

| Id | Pantalla | Contenido |
|---|---|---|
| D-01 | Mis motos | KPIs del mes: ventas de sus motos, ingreso del dueño, transferido, pendiente. Lista por día: Fecha, Moto, Servicios, Venta, Ingreso del dueño, Transferencia. Filtro por moto y por mes. |
| D-02 | Liquidación del día | Columnas de la planilla para cada moto (con el aporte del día de la moto al fondo de mantenimiento, que es una bolsa común de la flota), servicios del día, estado y referencia de la transferencia, botón «Descargar PDF». |

### 7.7 Alertas en tiempo real

| Evento | Quién lo ve | Presentación |
|---|---|---|
| Servicio por vencer | PLA, JP, MOT asignado, O-03 | Tarjeta ámbar, vibración, sonido de 3 s que se repite según `alerta.repetir_minutos` |
| Servicio vencido | PLA, JP, MOT asignado, ADM | Tarjeta carmesí con contador de exceso, sonido de 6 s con la misma repetición, notificación |
| Novedad reportada | JP, ADM | Toast y campana |
| Tanqueo por aprobar | JP | Campana |
| Descuadre registrado | ADM | Campana y alerta en el tablero |
| Firma pendiente | Firmante siguiente | Campana y *badge* en «Cierre del día» |
| Jornada cerrada | ADM, SEC, JP, dueños | Campana; los dueños la ven en D-01 |
| Dispositivo sin sincronizar más de 15 min con pendientes | JP, ADM | Banner en O-03 y O-10 |

---

## 8. Requerimientos no funcionales

| Id | Categoría | Requerimiento | Verificación |
|---|---|---|---|
| RNF-01 | Rendimiento | Tiempo de respuesta de la API (p95): ≤ 300 ms en lecturas y ≤ 500 ms en escrituras, con 20 usuarios concurrentes y 1 año de datos. | Prueba de carga (k6) |
| RNF-02 | Tiempo real | Un cambio de estado (venta, pago, salida, llegada) llega a todos los clientes conectados en ≤ 2 s (p95). | Prueba automatizada con dos navegadores |
| RNF-03 | Rendimiento móvil | Vista de playa: LCP ≤ 3 s en 4G simulada en un celular de gama media; arranque desde caché (PWA) ≤ 1,5 s; JavaScript inicial ≤ 250 KB comprimido. | Lighthouse en modo móvil |
| RNF-04 | Reportes | PDF del cierre ≤ 10 s; Excel de un mes ≤ 30 s; reportes de más de 30 s se generan en segundo plano y se notifican. | Prueba con datos de 12 meses |
| RNF-05 | Disponibilidad | 99,5 % mensual entre las 06:00 y las 20:00 (hora de Colombia). Mantenimientos programados fuera de ese horario y avisados con 24 h. | Monitoreo externo |
| RNF-06 | Concurrencia | Control optimista (`version`) en servicio y jornada: una actualización con versión vieja responde 409 y el cliente refresca. El índice único parcial evita dos servicios en el agua en la misma moto. La aprobación del cierre usa una transacción `SERIALIZABLE` con reintento. | Pruebas de concurrencia |
| RNF-07 | Escalabilidad | Sin rediseño para 30 motos, 60 usuarios, 400 servicios por día y 5 años de historia. | Prueba de volumen |
| RNF-08 | Usabilidad | Registrar un alquiler de un plan con cobro en efectivo toma ≤ 20 s y ≤ 6 toques para un usuario entrenado. Marcar salida o llegada: 1 toque y una confirmación. | Prueba con 3 usuarios reales |
| RNF-09 | Uso en exteriores | Modo de alto contraste con ≥ 7:1 en cifras y estados. Texto base ≥ 16 px; cronómetro ≥ 28 px; objetivos táctiles ≥ 48 × 48 px. Ningún estado solo por color. Pantalla activa (Wake Lock) mientras haya cronómetros visibles. Alertas también por vibración. | Revisión con checklist y prueba al sol |
| RNF-10 | Accesibilidad | WCAG 2.1 nivel AA en contraste (4,5:1), navegación por teclado en escritorio, foco visible, etiquetas en formularios, textos alternativos en iconos de acción. | axe-core y revisión manual |
| RNF-11 | Compatibilidad | Chrome y Edge (2 últimas versiones), Safari iOS 16+, Chrome Android 10+, Firefox (2 últimas versiones). | Matriz de pruebas |
| RNF-12 | Responsive | Puntos de quiebre: < 640 px (playa móvil), 640–1023 px (tableta: tarjetas en 2 columnas, sidebar colapsable), ≥ 1024 px (escritorio con sidebar fijo). Sin desplazamiento horizontal salvo en tablas anchas, con contenedor desplazable. | Pruebas visuales |
| RNF-13 | Autenticación | Contraseñas con Argon2id (m = 19 MiB, t = 2, p = 1 o superior). Token de acceso JWT de 15 min firmado con clave rotable. Token de renovación opaco y rotativo en *cookie* `HttpOnly; Secure; SameSite=Strict`, con detección de reutilización (si se reutiliza, se revoca toda la familia). Bloqueo tras 5 fallos. | Pruebas de seguridad |
| RNF-14 | Cifrado | TLS 1.2+ con HSTS. Disco del servidor y copias cifrados (AES-256). Números de cuenta enmascarados en la interfaz (solo los últimos 4 dígitos) salvo para ADM y SEC. Secretos en variables de entorno o gestor de secretos, nunca en el repositorio. | Revisión de configuración |
| RNF-15 | OWASP | Controles mínimos alineados con OWASP ASVS nivel 2 y el Top 10: validación de entradas con esquemas en la API; consultas parametrizadas; CSP restrictiva; cabeceras de seguridad; CORS limitado al dominio propio; límite de tasa (login 10/min por IP, API 300/min por usuario); validación de archivos por *magic bytes*, tamaño y tipo, con eliminación de metadatos EXIF; URLs firmadas de 10 min para archivos; autorización por recurso en cada endpoint (prevención de IDOR); escaneo de dependencias en cada construcción. | Análisis estático y prueba de penetración básica antes de producción |
| RNF-16 | Trazabilidad | Toda escritura de negocio queda en `auditoria.registro` con usuario, dispositivo, IP, fecha y valores. Los eventos de seguridad quedan en `auditoria.evento_seguridad`. Retención mínima de 5 años. | CP-15 |
| RNF-17 | Privacidad | Cumplimiento de la Ley 1581 de 2012 (protección de datos personales en Colombia): datos mínimos del cliente final (nombre y teléfono opcionales), aviso de privacidad en la venta cuando se pidan datos, acceso restringido por rol, eliminación o anonimización de datos de clientes finales a los 24 meses (parámetro `clientes.meses_anonimizacion`). | Revisión |
| RNF-18 | Mantenibilidad | TypeScript estricto en frontend y backend. Migraciones versionadas de la base de datos. Motor de liquidación como módulo puro, sin acceso a E/S, con 100 % de cobertura de ramas. Cobertura global ≥ 70 % en el backend. Linter y formateador obligatorios. | Pipeline de CI |
| RNF-19 | Observabilidad | Logs estructurados en JSON con identificador de petición (sin contraseñas ni tokens), endpoint de salud, métricas de latencia y errores, alertas por error de API > 2 % en 5 min, por caída o por copia fallida. | Revisión del tablero de monitoreo |
| RNF-20 | Localización | Interfaz en español (Colombia); moneda `$1.234.567`; fecha `dd/mm/aaaa`; hora de 24 h; zona `America/Bogota`. | Revisión |
| RNF-21 | Sin conexión | La vista de playa opera hasta 8 h sin conexión con las funciones de RF-062; la cola soporta ≥ 500 operaciones y ≥ 200 MB de fotos; al reconectar, sincroniza 100 operaciones en ≤ 60 s en 4G. | CP-12 |
| RNF-22 | Imágenes | El cliente comprime antes de subir: lado mayor de 1600 px, JPEG con calidad 0,8, objetivo ≤ 1 MB. Elimina EXIF (incluida la ubicación). Acepta originales de hasta 10 MB. | Prueba con fotos de 12 MP |
| RNF-23 | Hora y reloj | El servidor se sincroniza por NTP. El cliente mide el desfase con el servidor en cada conexión (marca de tiempo de la respuesta) y lo aplica. Sin conexión, usa el reloj del dispositivo corregido con el último desfase conocido. Las horas registradas sin conexión se marcan «hora del dispositivo». Si el desfase supera 2 min, la sincronización las marca para revisión del JP. | CP-13 |
| RNF-24 | Respaldo | Según la sección 6.6 (RPO ≤ 15 min, RTO ≤ 4 h, restauración probada cada mes). | Acta de prueba de restauración |
| RNF-25 | Portabilidad | Despliegue reproducible con contenedores (Docker Compose o equivalente) y variables de entorno documentadas. Sin dependencia de servicios propietarios de un único proveedor, salvo el almacenamiento S3-compatible, que es intercambiable. | Despliegue en un ambiente limpio |

---

## 9. Integraciones y flujos críticos

### 9.1 Manejo de archivos e imágenes

1. El cliente comprime la imagen (RNF-22), calcula su SHA-256 y solicita a la API una **URL de carga firmada** (`POST /archivos/solicitud` con tipo, MIME, tamaño y hash).
2. La API valida el rol, el tipo y el tamaño, crea el registro `archivo` en estado pendiente y devuelve una URL `PUT` válida 10 minutos hacia el *bucket* privado (`{anio}/{mes}/{jornada}/{tipo}/{uuid}.{ext}`).
3. El cliente sube el archivo y confirma (`POST /archivos/{id}/confirmar`). La API verifica la existencia, el tamaño, el hash y los *magic bytes*. Si algo no coincide, elimina el objeto y rechaza el archivo.
4. Para ver un archivo, la API entrega una URL `GET` firmada de 10 minutos, solo si el usuario tiene acceso al registro dueño del archivo.
5. Sin conexión, el archivo queda en IndexedDB vinculado a la operación de la cola, y se sube antes de enviar la operación que lo referencia.

### 9.2 Generación de PDF y Excel

- **PDF:**
  - Se genera en el servidor a partir de plantillas HTML con el sistema de diseño: tamaño carta, márgenes de 15 mm, Inter embebida y cifras en `tabular-nums`.
  - **Encabezado:** logo, «Malibú Sky», título, fecha de la jornada y versión.
  - **Pie:** página X de Y, fecha y hora de generación, usuario y huella SHA-256.
  - Los PDF del cierre y de los dueños se guardan en `archivo` y no se regeneran: la versión v2 produce archivos nuevos.
- **Excel (.xlsx):**
  - Se genera con ExcelJS: una hoja por sección y la cabecera congelada.
  - Montos con formato `"$"#,##0` y minutos y galones con formato numérico.
  - Totales con fórmulas `SUM` y valores calculados por el Sistema en una fila de control.
  - Nombre de archivo: `malibu-sky_{reporte}_{aaaa-mm-dd}[_v{n}].xlsx`.
- **Coherencia:** PDF, Excel y pantalla leen la misma consulta de liquidación; CP-14 verifica la igualdad de los totales.

### 9.3 Tiempo real

- **Canal:** WebSocket (Socket.IO) autenticado con el token de acceso. *Fallback* a *long polling*. Al reconectar, el cliente pide el estado completo de la jornada (`GET /jornadas/actual/estado`) para no depender de eventos perdidos.
- **Salas:**
  - `jornada:{id}`: todos los usuarios de playa y oficina.
  - `usuario:{id}`: notificaciones personales.
  - `rol:{rol}`.
  - Los dueños solo reciben eventos de sus motos.
- **Eventos:**

| Evento | Carga útil | Emisor |
|---|---|---|
| `jornada.estado` | id, estado, versión | Apertura, cierre, firmas, reapertura |
| `moto.estado` | moto_id, estado, gasolina, motorista | Cambios de `jornada_moto` |
| `servicio.creado` / `servicio.actualizado` | servicio resumido, versión | Venta, pago, salida, llegada, anulación |
| `cronometro.alerta` | servicio_id, tipo (por_vencer / vencido), minutos | Planificador (cada 15 s) |
| `caja.actualizada` | esperado por medio, totales | Pagos, gastos, compras, arqueo |
| `liquidacion.preliminar` | totales por moto | Cualquier cambio que afecte el cálculo (con *debounce* de 2 s) |
| `novedad.creada` / `novedad.resuelta` | novedad resumida | Novedades |
| `notificacion.nueva` | notificación | Centro de notificaciones |
| `dispositivo.estado` | dispositivo, pendientes, último latido | Latidos |

### 9.4 Resiliencia ante conectividad intermitente

1. **Service Worker** (Workbox): precarga del *shell* de la aplicación y de las fuentes; estrategia *network-first* con respaldo en caché para la configuración de la jornada (motos, planes, personal, parámetros).
2. **Cola de operaciones** en IndexedDB: cada operación lleva `id` (UUID), `tipo`, `carga`, `creada_en_disp`, `desfase_reloj`, `intentos` y archivos vinculados. Se envía en orden FIFO por entidad.
3. **Envío por lotes** (`POST /sync` con hasta 50 operaciones). El servidor procesa cada operación en su propia transacción y responde:
   - `aplicada`: el cliente la borra de la cola.
   - `duplicada`: ya existía con el mismo `id`; se borra.
   - `conflicto`: estado incompatible, por ejemplo la moto ya está en el agua o la jornada ya está en cierre; se conserva y se muestra en M-10 para resolverla.
   - `rechazada`: falla de validación; se conserva con el error.
4. **Reintentos** con espera exponencial (1, 2, 4, 8… hasta 60 s) y al detectar el evento `online`.
5. **Vista optimista:** la interfaz aplica la operación localmente al instante (con un icono de «pendiente») y la confirma o revierte según la respuesta.
6. **Reglas sin conexión:** RF-062. El cierre exige 0 pendientes o la confirmación explícita del JP (RF-042).

### 9.5 Notificaciones

- **Dentro de la aplicación**: campana y *toasts* (RF-052), y las alertas de 7.7.
- **Notificaciones push del navegador** (Web Push, opcional por usuario, prioridad Media): vencimientos y novedades para JP y PLA, aunque la aplicación esté en segundo plano.
- **Reporte a dueños**: enlace firmado al PDF para compartir manualmente por WhatsApp o correo desde O-11 (botón «Compartir», que abre `https://wa.me/57{telefono}?text=…` con el enlace). El envío automatizado por API queda fuera del alcance.

### 9.6 Flujos críticos (secuencias)

**Flujo A — Alquiler completo**

```
VEN/PLA (M-04) ──crear servicio(id UUID)──▶ API ──INSERT servicio 'vendido'──▶ BD ──evento servicio.creado──▶ todos
VEN/PLA (M-05) ──pago(s)──▶ API ──INSERT pago; saldo=0 → 'pagado'──▶ BD ──eventos servicio.actualizado, caja.actualizada
PLA/MOT (M-06) ──salida──▶ API ──UPDATE 'en_agua', salida_en; jornada_moto 'en_agua'──▶ BD ──evento moto.estado
Planificador ──(t = contratado − 3′)──▶ cronometro.alerta por_vencer ; (t = contratado) ──▶ vencido (cada 60 s)
PLA/MOT (M-06) ──llegada──▶ API ──calcula RN-02; UPDATE 'finalizado'; moto 'disponible'──▶ BD ──eventos
si exceso > 0 ──▶ cobro del saldo (M-05) ──▶ saldo = 0
```

**Flujo B — Cierre del día**

```
SEC (O-06) Precio real del galón del día (RF-025) ──▶ diferencia de gasolina
MOT (M-11) Ahorro voluntario + «Firmar mi día» con PIN (RF-064, RF-065)   (no bloquea)
SEC (O-10) Iniciar cierre ──▶ validaciones RF-042 ──▶ jornada 'en_cierre'
SEC (O-09) Arqueo por medio ──▶ diferencias ──▶ novedades de descuadre (si aplica)
JP  (O-10) Firma revisión  ──▶ 'revisada'    (hash del resumen de tiempos, tanqueos y novedades)
SEC (O-10) Firma conciliación ──▶ 'conciliada' (hash del resumen de caja)
ADM (O-10) Aprobar ──▶ transacción SERIALIZABLE: liquidación vN + beneficiarios + servicios 'liquidado'
                      + firma 'aprobacion' + jornada 'cerrada' ──▶ PDF del cierre + PDF por dueño ──▶ notificaciones
SEC (O-11) Transferencias del día ──▶ líneas 'transferido' con referencia
```

**Flujo C — Corrección después del cierre**

```
ADM (O-19) Reabrir (motivo ≥ 30, contraseña) ──▶ jornada 'en_cierre'; firmas y liquidación vN no vigentes; servicios 'finalizado'
Usuarios corrigen ──▶ Flujo B ──▶ liquidación vN+1 con delta por beneficiario ──▶ ajustes en la siguiente transferencia
```

### 9.7 Convenciones de la API

- REST con JSON bajo el prefijo `/api/v1`. Recursos en plural y en español (`/servicios`, `/jornadas/{id}/caja`).
- Errores con el formato `{ "codigo": "JORNADA_CERRADA", "mensaje": "...", "detalles": [...] }` y códigos HTTP 400, 401, 403, 404, 409 y 422.
- Paginación con `?pagina=1&tamano=25`; la respuesta trae `total`.
- La cabecera `Idempotency-Key` es obligatoria en las creaciones desde playa (igual al `id` de la operación).
- La API es la única que escribe en la base de datos. Los reportes de solo lectura pueden usar el rol `app_reportes`.

---

## 10. Estrategia de pruebas y criterios de aceptación global

### 10.1 Niveles de prueba

| Nivel | Alcance | Herramientas |
|---|---|---|
| Unitarias | Motor de tarifas (RN-01 a RN-04), motor de liquidación (RN-05 a RN-23), validaciones | Vitest / Jest, cobertura de ramas del 100 % en los motores |
| Base de datos | Restricciones `CHECK`, exclusiones, índices únicos, triggers de bloqueo y auditoría | Pruebas SQL contra un PostgreSQL efímero (contenedor) |
| Integración de API | Endpoints, permisos por rol, idempotencia, concurrencia | Supertest y base de datos de prueba |
| Extremo a extremo | Flujos A, B y C en escritorio y móvil, sin conexión | Playwright (Chromium y WebKit), emulación de red y de dispositivos |
| No funcionales | Carga, Lighthouse, accesibilidad, seguridad básica | k6, Lighthouse CI, axe-core, OWASP ZAP (*baseline*) |
| Aceptación del usuario | Jornada simulada completa con el personal del cliente | Guion de UAT con los casos de 10.2 |

### 10.2 Casos de prueba críticos

| Id | Caso | Datos / pasos | Resultado esperado |
|---|---|---|---|
| CP-01 | Liquidación del ejemplo del cliente (prueba unitaria del motor con G dado) | Servicio de 60 min ($400.000); G = $30.000; otros $10.000; almuerzo $15.000; 60 min facturados (planillera $35.000) | Empresa $80.000; neto $320.000; base $230.000; motorista $46.000; mantenimiento $4.600; motorista neto $41.400; dueño $184.000; identidad RN-09 verdadera |
| CP-02 | Liquidación de un día con tres servicios | Ejemplo 2 de la sección 5.8 (8 galones; precio real $16.500) | V $672.000; minutos 94; gasolina $140.000; planillera $35.000; base $337.600; motorista $67.520; mantenimiento $6.752; motorista neto $60.768; dueño $270.080; diferencia de gasolina $8.000 |
| CP-03 | Tramos de la planillera con la regla anterior (por moto, jornadas sin `planillera.base`) | Minutos 0, 1, 180, 181, 240, 241, 300, 301 | $0; $35.000; $35.000; $50.000; $50.000; $65.000; $65.000; $80.000 |
| CP-04 | Exceso y redondeo | Plan de 15 min; llegada a los 15:00, 15:01, 19:10 y 14:59 | Exceso 0, 1, 5 y 0 minutos → $0, $8.000, $40.000 y $0 |
| CP-05 | Base negativa (la asume el dueño) | Un servicio de 15 min (V $120.000); 5 galones (gasolina $87.500); otros $20.000; planillera $35.000; almuerzo $0 | Empresa $24.000; neto $96.000; base −$46.500; motorista $0; mantenimiento $0; dueño −$46.500 con línea «retenido»; identidad verdadera |
| CP-06 | Cuadre de caja exacto | Ejemplo 3 de la sección 5.8 | Esperado igual a contado en los 3 medios; caja «cuadrada»; se permite firmar |
| CP-07 | Descuadre | Efectivo contado $5.000 por debajo del esperado | El Sistema bloquea el envío a firma hasta crear la novedad de descuadre con responsable; con ella aprobada, «conciliada con novedades» |
| CP-08 | Pago mixto y referencia duplicada | $250.000 en efectivo + $150.000 por Nequi «M123»; luego otro pago Nequi «M123» | El primero deja el servicio «pagado»; el segundo es rechazado |
| CP-09 | Cronómetro y alertas | Servicio de 15 min; observar en los minutos 11:59, 12:00, 15:00 y 16:00 | Normal → ámbar con vibración → carmesí con notificación al JP → segundo sonido al minuto 16 |
| CP-10 | Doble venta concurrente | Dos usuarios venden y marcan salida de la misma moto a la vez | Solo una salida se aplica; la otra recibe 409 o «conflicto» |
| CP-11 | Bloqueo tras el cierre | Jornada cerrada; intentar UPDATE de un pago por API y por SQL con `app_runtime` | API 409 `JORNADA_CERRADA`; SQL lanza excepción P0001; nada cambia |
| CP-12 | Operación sin conexión | Celular en modo avión: 3 ventas con cobro, 2 salidas, 1 tanqueo, 1 novedad con 2 fotos; reconectar | Todas las operaciones se aplican una vez; fotos subidas; tiempos coherentes; un reenvío forzado del lote no duplica nada |
| CP-13 | Desfase de reloj | Reloj del dispositivo adelantado 5 min, sin conexión, marca salida | La hora se corrige con el último desfase conocido; si no había desfase previo, la operación se marca para revisión del JP |
| CP-14 | Coherencia de reportes | Jornada cerrada: comparar pantalla O-11, PDF del cierre, Excel y PDF del dueño | Totales idénticos, al peso |
| CP-15 | Auditoría | Editar un tanqueo, anular un servicio, cambiar un parámetro | Tres registros en la bitácora con usuario, IP, antes y después, y motivo cuando aplica; el rol de aplicación no puede borrarlos |
| CP-16 | Permisos por rol | Para cada rol, invocar cada endpoint de la matriz 3.3, incluidos los accesos «(p)» a recursos ajenos | Permitidos según la matriz; el resto devuelve 403 y queda en eventos de seguridad |
| CP-17 | Cadena de firmas | Firmar fuera de orden; misma persona en dos etapas; cambiar un gasto después de la firma del JP | Rechazado; rechazado (salvo la excepción marcada); la firma del JP se invalida |
| CP-18 | Reapertura | Reabrir, corregir un tanqueo de 6 a 5 galones (−$17.500 a precio fijo; precio real $16.500), volver a aprobar | Versión v2; v1 consultable; deltas por beneficiario: motorista neto +$3.150 (comisión +$3.500 menos fondo +$350), fondo +$350, dueño +$14.000, costos de operación −$16.500, diferencia de gasolina −$1.000 (suma $0); la firma del motorista queda invalidada |
| CP-19 | Vigencia de parámetros | Cambiar `empresa.porcentaje` a 25 % desde mañana; cerrar hoy; operar mañana | Hoy se liquida al 20 %, mañana al 25 % |
| CP-20 | Dron | Registro de $300.000 en efectivo | Empresa $60.000; operador $240.000; esperado de efectivo +$300.000; línea «operador_dron» de $240.000 |
| CP-21 | Seguridad de acceso | 6 intentos fallidos; reutilizar un token de renovación ya rotado | Bloqueo temporal; la reutilización revoca la familia de tokens y obliga a iniciar sesión |
| CP-22 | Uso en exteriores | Revisión de M-02, M-04, M-05 y M-06 en modo alto contraste con un medidor de contraste | Contraste ≥ 7:1 en cifras y estados; objetivos táctiles ≥ 48 px |
| CP-23 | Tarifa con minutos adicionales | Vender 15, 30, 60, 90 y 120 minutos; bloque de 15 con 40 adicionales; servicio de 15 min que regresa a los 60 | $120.000; $240.000; $400.000; $640.000; $800.000 (con `tarifa.repite_bloque_60 = false`, $880.000); sugerencia del bloque de 60 al pedir 55 min; $480.000 |
| CP-24 | Precio fijo y diferencia de gasolina | Tanqueos de 28 galones; compra de 30 galones por $495.000; confirmar el precio sugerido; luego corregirlo a $18.000 con motivo | Gasolina cargada a las motos $490.000; precio sugerido $16.500; diferencia $28.000 en la línea «diferencia_gasolina»; con $18.000, diferencia −$14.000; sin precio real, «Iniciar cierre» deshabilitado |
| CP-25 | Ahorro y firma del motorista | Motorista con comisión $67.520 (neto $60.768) registra ahorro $10.000 y firma con PIN; después se corrige un gasto de su moto | La línea del motorista baja a $50.768 y hay una línea «ahorro_motorista» de $10.000; «Ahorro empleados» $10.000; la firma se invalida y el cierre muestra la advertencia sin bloquearse |
| CP-26 | Contrato firmado | Vender con contrato, un acompañante menor y dron de $150.000; intentar vender sin firma | Contrato numerado y «en curso»; valor de la moto sin cambio; sin firma no hay venta |
| CP-27 | Ampliación y contrato cerrado | 15 minutos pagados, en el agua; ampliar 15; cobrar y registrar la llegada | 30 minutos, $240.000; contrato «cerrado» con tiempo total de 30 minutos |
| CP-28 | Recargo del datáfono | Pago mixto: $70.000 en efectivo y $50.000 con datáfono | Recargo de $4.000 solo en el datáfono; saldo $0; liquidación igual que sin recargo |
| CP-29 | Bolsa de comisiones | Ejemplo 2 con dos motoristas en la lista; uno atendió los tres servicios y el otro ninguno | Bolsa $67.520; cada uno: comisión $33.760, mantenimiento $3.376 y pago neto $30.384; dueño y empresa sin cambio |
| CP-30 | Salida por rotación | Marcar una salida sin motorista; corregirlo después; un motorista toma otro alquiler libre | La primera sale «por definir» y queda con el elegido, auditado; la segunda queda a nombre de quien la marcó; no se admite a nadie fuera de la lista |
| CP-31 | Fila de espera | Una moto en el agua y dos reservas sin pagar; registrar la llegada, cobrar y confirmar la primera; retirar la segunda | La llegada propone el turno 1 en la moto libre; el tiempo empieza al confirmar; la segunda sale de la fila con motivo y sin autorización |
| CP-32 | Dron con el alquiler | Bloque de 15 minutos con dron de $160.000, pagado en un solo cobro | Total $280.000; venta de la moto $120.000; dron $160.000: empresa $32.000 y operador $128.000 |
| CP-33 | Acompañantes y menores | Agregar un acompañante en el agua; intentarlo después de la llegada; alquiler con un menor | Se guarda una revisión nueva; después de la llegada se rechaza; queda el motorista que acompañó al menor |
| CP-34 | Alertas configurables | Bloque de 15 minutos, primera alerta a 3 minutos y repetición cada minuto | Suena a los 12:00, 13:00, 14:00, 15:00 (vencido) y 16:00 |
| CP-35 | Horómetro | Abrir con 811,9 y cerrar con 814,4; intentar cerrar el día sin la lectura final | Recorrido de 150 minutos; sin la lectura y su foto no se inicia el cierre |
| CP-36 | Almuerzos | 2 motoristas a $15.000 y una sola moto con servicios | La moto asume $30.000 antes del 20 %; las que no salieron, $0 |
| CP-37 | Planillera por el total del día, con la regla de la v1.8 (`proporcional`, sin `planillera.reparto`) | Minutos del día 0, 1, 180, 181, 200, 240, 270; reparto de 270 en 90, 90, 45 y 45 | $0; $35.000; $35.000; $35.250; $40.000; $50.000; $57.500; motos $19.167, $19.167, $9.583 y $9.583 |
| CP-38 | Cambio de moto en el agua | Cambiar a los 5 minutos por FALLA MECÁNICA; intentarlo sin razón, a una moto ocupada y después de la llegada | Venta completa en la moto que termina; uso separado; la que falló queda en mantenimiento; los tres intentos se rechazan |
| CP-39 | Exceso sin cobro | Exceso de 10 minutos; no cobrarlo sin nota, con nota, y volver a cobrarlo; repetir con el exceso ya pagado | Sin nota se rechaza; con nota el saldo es $0 y no entra en la liquidación; vuelve a $80.000; si estaba pagado queda la novedad de devolución |
| CP-40 | Formas de pago combinadas | Alquiler de $120.000 con $60.000 en efectivo y $50.000 por Nequi; luego $60.000 y $60.000 | Con $110.000 no se puede confirmar («Faltan $10.000»); con $120.000 queda pagado con dos pagos |
| CP-41 | Devolución al cliente | Pago de $200.000 y servicio que baja a $120.000; devolver como ADM, y como SEC sin y con autorización; aprobar la novedad sin devolver | El ADM la registra solo; SEC sin autorización recibe 403; el saldo queda en $0, el medio baja $80.000 y la novedad queda aprobada; sin devolver, la aprobación se rechaza |
| CP-42 | Novedad propia del administrador | Reportarla y tratar de aprobarla; avisar dos veces; aprobarla con las credenciales del jefe de playa en el mismo equipo | No la aprueba; el jefe recibe un aviso y el segundo se rechaza por reciente; queda aprobada a nombre del jefe |
| CP-43 | Planilla del 15 de diciembre | 270 minutos: 6, 6, 3 y 3 alquileres de 15 minutos; 13 galones; 3 motoristas; dron $210.000 | Planillera $57.500 (15.000, 15.000, 15.000 y 12.500); motoristas $279.600; dueños $1.118.400; mantenimiento $27.960; empresa $432.000; dron $42.000 |
| CP-44 | Planilla del 27 de diciembre | 225 minutos: 4, 5, 5 y 1 alquileres; 12 galones a $16.230; 3 motoristas; dron $110.000; ahorros $11.000 | Planillera $50.000 (15.000, 15.000, 10.000 y 10.000); motoristas $227.000; dueños $908.000; mantenimiento $22.700; empresa $360.000; diferencia de gasolina $15.240. En el papel, DEMATHIAS tiene $76.000 y $304.000 por un error de resta; lo correcto es $77.000 y $308.000 |
| CP-45 | Ajuste del reparto | Repartir de menos, a una moto que no salió y bien; luego vender otro alquiler que cambia el total | Los dos primeros se rechazan; el tercero rige con el mismo total; después el cierre pide revisarlo |
| CP-46 | Corregir la moto | Con el alquiler en el agua, sin motivo, a la misma moto y bien; con la jornada en cierre | Solo se acepta el que va bien: la venta y las novedades pasan a la moto correcta y la caja no cambia |

### 10.3 Criterios de salida a producción

1. Todos los RF de prioridad **Alta** implementados y con sus criterios de aceptación aprobados.
2. CP-01 a CP-25 superados, sin defectos abiertos de severidad crítica o alta. Los defectos medios tienen plan de corrección dentro de la garantía.
3. Cobertura de ramas del 100 % en los motores de tarifas y liquidación.
4. Prueba de carga RNF-01 y RNF-02 superada; Lighthouse móvil ≥ 85 en rendimiento y ≥ 95 en accesibilidad para M-02.
5. Escaneo OWASP ZAP *baseline* sin hallazgos altos. Dependencias sin vulnerabilidades críticas conocidas.
6. Copia de respaldo automática funcionando y **una restauración probada** con acta.
7. Datos maestros reales cargados y validados por el cliente: motos, dueños con cuentas, personal, usuarios, planes, tramos y parámetros.
8. **Jornada piloto en paralelo**: al menos 1 día de operación real registrando en papel y en el Sistema. La liquidación del Sistema coincide con la manual, salvo diferencias explicadas por errores de la planilla.
9. Capacitación entregada a los roles de oficina y playa, con una guía rápida de una página por rol.
10. Puntos P-I a P-L respondidos por el cliente (F-7, 7-dic-2026). Los detalles P-M y P-N, resueltos o aceptados por escrito.
11. Acta de aceptación firmada por el representante del cliente.

---

## Anexo A. Matriz de trazabilidad

| Módulo | Requerimientos | Reglas | Tablas principales | Pantallas | Pruebas |
|---|---|---|---|---|---|
| Flota y dueños | RF-001 a RF-005 | — | `dueno`, `moto`, `empleado` | O-12 a O-14, D-01 | CP-16 |
| Apertura de jornada | RF-006, RF-007, RF-071 | RN-11, RN-17, RN-21, RN-26, RN-27 | `jornada`, `jornada_moto`, `jornada_motorista`, `parametro` | M-03, M-02 | CP-19, CP-30 |
| Alquileres y cobros | RF-010 a RF-016, RF-067 a RF-070 | RN-01, RN-03, RN-04, RN-16, RN-18, RN-25 | `servicio`, `pago`, `plan_tarifa`, `contrato`, `contrato_persona`, `contrato_plantilla`, `contrato_revision` | M-04, M-05, M-06, O-04, O-05, O-21 | CP-08, CP-10, CP-23, CP-31 a CP-33, CP-26 a CP-28, CP-40 |
| Cronómetro | RF-017 a RF-022, RF-072, RF-073, RF-075 | RN-02 | `servicio`, `jornada_moto`, `servicio_cambio_moto`, `motivo_cambio_moto` | M-02, M-05, M-06, O-03, O-05 | CP-04, CP-09, CP-13, CP-38, CP-39, CP-46 |
| Gasolina | RF-023 a RF-025 | RN-08, RN-12 | `tanqueo`, `compra_gasolina`, `jornada` (precio real) | M-07, O-06 | CP-02, CP-24 |
| Gastos y novedades | RF-026, RF-028, RF-029, RF-074 | RN-04, RN-08 | `gasto`, `novedad`, `pago`, `archivo` | M-08, M-09, M-13, O-05, O-07 | CP-12, CP-15, CP-41, CP-42 |
| Dron | RF-030 | RN-10 | `registro_dron`, `pago` | O-08 | CP-20 |
| Liquidación | RF-032 a RF-038, RF-064 a RF-066, RF-076 | RN-05 a RN-11, RN-19 a RN-24, RN-28 | `jornada_moto`, `liquidacion_moto`, `liquidacion_beneficiario`, `jornada_motorista`, `jornada_reapertura`; vistas `v_fondo_mantenimiento`, `v_fondo_mantenimiento_aportes`, `v_ahorro_motorista`, `v_diferencia_gasolina` | O-11, O-19, M-11, D-02 | CP-01 a CP-05, CP-18, CP-25, CP-29, CP-37, CP-43 a CP-45 |
| Cierre de caja | RF-039 a RF-045 | RN-13 a RN-15, RN-17, RN-19 | `cierre_caja`, `cierre_caja_medio`, `firma_jornada` | O-09, O-10 | CP-06, CP-07, CP-11, CP-17 |
| Tablero y reportes | RF-046 a RF-052, RF-077 | RN-15 | vistas `v_ventas_moto_jornada`, `v_esperado_caja`; `notificacion` | O-02, O-03, O-15, D-01, D-02 | CP-14 |
| Configuración | RF-053 a RF-056 | RN-21 | `plan_tarifa`, `parametro`, `tramo_pago_planillera`, catálogos | O-16 | CP-19 |
| Usuarios y auditoría | RF-057 a RF-061 | — | `usuario`, `sesion`, `auditoria.*` | O-01, O-17, O-18, M-01 | CP-15, CP-16, CP-21 |
| Sincronización | RF-062, RF-063 | — | `dispositivo`, `operacion_sync` | M-10, O-10 | CP-12, CP-13 |

## Anexo B. Resumen de decisiones del cliente incorporadas (F-4, F-6, F-7, F-8, F-10 y F-11)

| Tema | Decisión | Fuente | Dónde se aplica |
|---|---|---|---|
| Base del motorista | 20 % sobre neto − gasolina − otros − planillera − almuerzo | F-4, R1 | RN-08 |
| Tarifa | Solo dos bloques fijos: 15 min ($120.000) y 60 min ($400.000). Todo otro minuto, contratado o de exceso, vale $8.000. El único descuento es el de 60 min; cada 60 minutos completos son otro bloque. 90 min = $640.000; 120 min = $800.000 | F-4, R2; F-6, A; F-7, P-I | RN-01, RN-02, RF-010, RF-053 |
| Dron | Operador particular; la empresa recibe el 20 % de lo cobrado. El dinero del dron entra a la caja de la empresa | F-4, R3; F-6, G | RN-10, RF-030 |
| Base de cálculo negativa | Si los costos superan el neto, la pérdida la asume el ingreso del dueño | F-6, H | RN-22 |
| Diferencia motocarro | No se contempla | F-4, R3 | 5.4 |
| Mantenimiento | 10 % sobre el monto del motorista, que lo asume el motorista: se descuenta de su 20 %. Se acumula día a día como rubro independiente, en una bolsa común de la flota, para pagar el mantenimiento de las motos. Si no alcanza para una reparación, la diferencia la asume el ingreso del dueño | F-4, R4; F-6, B (corregida); F-7, P-K | RN-08, RN-09, RF-035 |
| Ahorro de empleados | Aporte voluntario diario de cada motorista. La empresa lo retiene de la transferencia y lo guarda a su nombre; se entrega a solicitud, con un día de anticipación | F-4, R4; F-6, E; F-7, P-L | RN-23, RN-24, RF-064, RF-066 |
| Gasolina | Se descuenta antes de repartir. Se carga a la moto a precio fijo de $17.500 por galón todos los días | F-4, R5; F-6, D | RN-08, RF-023 |
| Diferencia gasolina | Precio fijo ($17.500) − precio real del día, por galón. Ingreso de la empresa que se acumula | F-6, D | RN-12, RF-025 |
| Control de tiempo y planillera | Lo hace la planillera. Se le paga por los minutos cobrados del día en todas las motos: $35.000 hasta tres horas y $15.000 por cada hora siguiente, contada por medias horas; las motos que trabajaron asumen partes iguales, en múltiplos de $5.000 | F-4, R6; F-11 y F-12 (reemplazan F-6, C y F-7, P-J) | RN-07, RN-28, RF-034, RF-055 |
| Tabla «Funcionario / Comisión / Ahorro / Firma» | Funcionario: motorista. Comisión: su 20 %. Ahorro: aporte voluntario diario. Firma: la de cada motorista. No hay comisión de vendedor | F-6, E | RN-11, RN-24, RF-064, RF-065 |
| Asignación de costos | Los costos se cargan de manera individual a cada moto | F-6, F | S-06, RN-08 |
| Periodicidad de pago | Diario, por transferencia, desde el 7-dic-2026 | F-4, R7 | RF-037 |
| Facturación electrónica | No se requiere al inicio | F-4, R8 | 1.2 (fuera del alcance) |
| Contrato | Se diligencia y firma al registrar el alquiler; anota el dron y su valor; el tiempo total se pone al devolver la moto | F-8 | RF-067, RF-068 |
| Pago con datáfono | Se cobra un 8 % adicional, que no se suma a los ingresos de los motoristas. Interpretación propia, por confirmar: tampoco a los de la empresa ni los dueños | F-8 | RF-069, RN-25 |
| Almuerzos | Automáticos: un valor fijo por motorista del día, uno completo a cada moto que trabajó, restado antes del 20 % | F-10; F-12 | RN-26, RN-28, RN-08 |
| Reservas | Fila de espera con los datos del contrato; se pagan al reservar o al salir | F-10 | RF-070 |
| Dron con el alquiler | Se cobra en el mismo total; 20 % empresa y 80 % operador | F-10 | RF-030, RN-10 |
| Menores de edad | No contratan: van como acompañantes de un adulto, y se anota el motorista que los acompañó | F-10 | RF-067 |
| Horómetro | Lectura y foto al abrir y al cerrar; la diferencia por 60 son los minutos | F-10 | RF-071, RN-27 |
| Formas de pago | Se pueden combinar varias en un alquiler; la suma debe ser igual al valor por cobrar | F-11 | RF-012 |
| Cambio de moto | Después de la salida y hasta la llegada, con razón de una lista configurable y anotación opcional. La venta va completa a la moto que termina | F-11 | RF-072 |
| Minutos adicionales | Se puede decidir no cobrarlos, por ajuste de hora o con una opción específica, siempre con nota | F-11 | RF-073, RF-022 |

