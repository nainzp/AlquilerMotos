# Constitución del Sistema de Gestión de Alquiler de Motos Acuáticas (Malibú Sky)

## Principios fundamentales

### I. Reglas del cliente, nunca inventadas

Las reglas de negocio (tarifas, porcentajes, repartos, pagos, estados) MUST venir del cliente.
Cuando dos fuentes difieren, rige este orden: respuestas del cliente
(`docs/Respuestas cuestionario Malibu Sky.pdf` y respuestas A–H), el SRS vigente
(`docs/SRS_Sistema_Alquiler_Motos_Acuaticas.md`), la propuesta comercial V1, la planilla en
papel y, al final, las presentaciones. Si falta un dato, MUST quedar marcado como pendiente con
el cliente y con un comportamiento por defecto parametrizable; nadie (persona ni agente) lo
completa por suposición. Un vacío técnico del SRS se resuelve en `research.md`; si toca una
regla o una transición de estado, MUST confirmarlo el responsable del proyecto y anotarse en el
SRS antes de darlo por cerrado.

*Razón*: el sistema reparte dinero entre dueños, motoristas, planillera y empresa; una regla
supuesta produce pagos equivocados.

### II. Reglas como parámetros versionados

Todo porcentaje, tarifa, tramo, tolerancia o precio fijo MUST ser un parámetro con fecha de
vigencia, nunca un valor escrito en el código. Cada jornada MUST congelar al abrirse una copia de
los parámetros vigentes y liquidarse siempre con esa copia. Un cambio de configuración MUST
entrar en vigor desde la fecha siguiente a la última jornada abierta.

*Razón*: el cliente cambia precios y reglas; hacerlo no debe exigir reprogramar ni alterar días
ya operados.

### III. Exactitud monetaria e identidad de cuadre

Los cálculos de dinero MUST usar aritmética decimal exacta (`NUMERIC` en la base y una
biblioteca decimal en la aplicación); la coma flotante está prohibida. El redondeo MUST ser al
peso entero, con las mitades alejándose de cero, en el orden de las fórmulas, y el ingreso del
dueño MUST obtenerse por diferencia. Por cada moto MUST cumplirse la identidad
`venta = empresa + gasolina + otros + planillera + almuerzo + motorista + dueño`, verificada en
el código y en la base (`CHECK`). La pantalla, el PDF y el Excel de una jornada MUST mostrar los
mismos totales, al peso.

*Razón*: una diferencia de un peso entre reportes basta para que el cliente deje de confiar en
la liquidación.

### IV. Motor de cálculo puro y probado (NO NEGOCIABLE)

El motor de tarifas y liquidación MUST ser un módulo sin entrada ni salida (sin base de datos,
red ni reloj del sistema) y MUST ser la única implementación de esas reglas, compartida por la
API y la aplicación de playa. MUST tener 100 % de cobertura de ramas, y los ejemplos del cliente
y los casos de prueba del SRS MUST estar entre sus pruebas. Un cambio de regla MUST empezar por
la prueba que lo describe.

*Razón*: es el corazón del negocio y lo que reemplaza las cuentas a mano; su error se multiplica
en cada jornada.

### V. Trazabilidad e inmutabilidad

Quien opera registra y quien supervisa aprueba: nadie aprueba lo que registró, salvo la excepción
del administrador único, que queda marcada. Ningún registro de negocio MUST borrarse físicamente:
se anula con motivo, usuario y fecha. Toda creación, modificación, anulación y aprobación MUST
quedar en una bitácora de solo inserción, escrita por la base de datos. Una jornada cerrada MUST
ser inmutable también por SQL (triggers), y solo se corrige con una reapertura auditada que
genera una versión nueva de la liquidación y conserva la anterior.

*Razón*: el sistema reemplaza firmas en papel; su valor depende de poder demostrar quién hizo
qué y cuándo.

### VI. Autorización en el servidor y mínimo privilegio

Toda autorización MUST validarse en la API; la interfaz solo oculta. Los permisos MUST asignarse
por rol según la matriz del SRS, definida en código y probada endpoint por endpoint; cambiarla
exige una versión nueva del sistema. El acceso a lo propio (dueños, motoristas, vendedores) MUST
aplicarse con filtros obligatorios en las consultas, y todo acceso denegado MUST registrarse.
Los datos personales MUST limitarse a lo necesario (Ley 1581 de 2012) y los números de cuenta
MUST mostrarse enmascarados salvo a administración y caja. Ningún secreto MUST guardarse en el
repositorio.

*Razón*: hay dinero y datos bancarios de terceros; un dueño no puede ver las motos de otro.

### VII. Playa primero: sin señal y a pleno sol

La vista de playa MUST seguir operando sin conexión (vender, cobrar, marcar salida y llegada,
tanquear, registrar gastos y novedades con foto) y sincronizar después sin duplicar nada: cada
operación lleva un identificador generado en el dispositivo y el servidor la aplica de forma
idempotente. Las acciones que comprometen el cierre (abrir jornada, firmar, anular, configurar)
MUST exigir conexión. La interfaz de playa MUST ser legible al sol: alto contraste disponible,
objetivos táctiles de 48 px o más y ningún estado comunicado solo con color.

*Razón*: la playa tiene señal intermitente y se trabaja con el celular a pleno sol; si la
aplicación falla ahí, el equipo vuelve al papel.

### VIII. Alcance comercial y simplicidad

El alcance, el precio y el plazo son los de la propuesta comercial V1 (3 semanas). Toda
funcionalidad nueva MUST cotizarse aparte; ante la duda de si algo entra, no entra. Cuando el
plazo no alcance, se ordena por la prioridad del SRS y el usuario decide con el cliente qué pasa
a la garantía; el equipo no recorta por su cuenta. La arquitectura MUST ser la más simple que
cumpla los requerimientos (una API, una PWA, una base de datos); cada pieza adicional MUST
justificarse en la sección de seguimiento de complejidad del plan.

*Razón*: es un proyecto de precio fijo y plazo corto; la complejidad no pedida consume el plazo
y la garantía.

## Restricciones del proyecto

- **Idioma**: interfaz, reportes, documentación, mensajes de error y nombres del dominio en
  español de Colombia. Montos en COP con el formato `$1.250.000`; fechas `dd/mm/aaaa`; hora de
  24 h; zona `America/Bogota`.
- **Plataforma**: una sola aplicación web responsive instalable (PWA) con experiencias de playa,
  oficina y dueño, servida por una única API. No hay aplicaciones nativas.
- **Stack de referencia** (SRS 2.2): TypeScript estricto; React 18 + Vite + Tailwind CSS 3;
  Node.js 22 LTS + NestJS + Socket.IO; PostgreSQL 16 o superior; almacenamiento S3-compatible
  privado. Cambiar una pieza del stack exige registrar la decisión en `research.md`.
- **Sistema de diseño**: el de la sección 7 del SRS (Inter, cifras con `tabular-nums`,
  Material Symbols, primario `#0071BB`), que reemplaza la paleta de las presentaciones.
- **Fuera del alcance** salvo nueva cotización: módulo de mantenimiento por horas, reservas en
  línea, pagos con QR o pasarela, dispersión bancaria automática, facturación electrónica DIAN,
  integración contable, envío automatizado por WhatsApp y aplicaciones nativas.
- **Datos de ejemplo**: las cifras de pantallas y presentaciones son ilustrativas; los datos
  reales de motos, dueños y personal los entrega el cliente.

## Flujo de trabajo y compuertas de calidad

- **Flujo de Spec Kit**: especificación → plan (`research.md`, modelo de datos, contratos y
  guía de validación) → tareas → implementación. Cada plan MUST incluir la verificación de esta
  constitución antes y después del diseño.
- **Pendientes del cliente**: al resolver uno, MUST actualizarse en el mismo cambio `CLAUDE.md`,
  la sección 2.8 del SRS, las reglas afectadas y, si aplica, el modelo de datos y las pruebas.
- **Compuerta de cambio**: ningún cambio se integra sin pasar lint, verificación de tipos,
  pruebas unitarias (motor con 100 % de ramas), pruebas de base de datos e integración de la API.
- **Compuerta de entrega semanal**: flujos extremo a extremo de playa y oficina, incluido el modo
  sin conexión, y verificación de rendimiento y accesibilidad de la vista de playa.
- **Compuerta de producción**: los criterios de salida del SRS (sección 10.3), entre ellos los
  casos CP-01 a CP-25, una restauración de copia probada y una jornada piloto en paralelo con la
  planilla de papel cuya liquidación coincida con la manual.
- **Revisiones**: cada revisión de código MUST verificar los principios III, IV, V y VI cuando el
  cambio toque dinero, permisos o registros de una jornada.

## Gobierno

Esta constitución prevalece sobre cualquier otra práctica del proyecto. `CLAUDE.md` es la guía
de contexto diaria y MUST ser coherente con ella; si difieren, rige esta constitución y se
corrige `CLAUDE.md`.

- **Enmiendas**: se proponen por escrito con su motivo y su impacto, las aprueba el responsable
  del proyecto y se registran con el informe de impacto al inicio de este archivo. Una enmienda
  que cambie una regla de negocio MUST tener primero la confirmación del cliente (principio I).
- **Versionado** (semántico): MAJOR cuando se elimina o redefine un principio de forma
  incompatible; MINOR cuando se agrega un principio o sección o se amplía una guía de forma
  material; PATCH para aclaraciones y redacción.
- **Cumplimiento**: cada plan verifica la constitución en sus dos momentos (antes y después del
  diseño); toda desviación MUST justificarse en el seguimiento de complejidad o rechazarse. Las
  tareas y revisiones citan el principio que aplican cuando una decisión depende de él.

**Versión**: 1.0.0 | **Ratificada**: 2026-12-07 | **Última enmienda**: 2026-12-07
