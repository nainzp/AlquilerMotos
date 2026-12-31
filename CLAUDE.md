# Sistema de gestión de alquiler de motos acuáticas

Propuesta y diseño de un sistema de información que reemplaza la **planilla diaria en papel** de un negocio de alquiler de motos acuáticas (playa, Colombia). Autor: Nain Zuñiga. Todo el material está en español y las cifras están en pesos colombianos (COP).

> Este contexto se reconstruyó el 2026-12-06 a partir de los archivos importados desde claude.ai (dos presentaciones y los PDF de `docs/`). **No** incluye el historial de la conversación original: si algo no está escrito aquí, preguntar al usuario en lugar de suponerlo.

## Estado

- Etapa: **construcción** (al 31-dic-2026). Monorepo pnpm con `apps/api` (NestJS + Kysely), `apps/web` (PWA React), `packages/dominio` (motor de liquidación), `packages/contratos` (esquemas Zod compartidos) y `db/` (migraciones y semillas de PostgreSQL 16). Hechas las fases 1 y 2 de `tasks.md` (T001 a T061), la fase 3, historia 1: catálogos, configuración con vigencia, usuarios, PIN de playa y auditoría (T062 a T083), y la fase 4, historia 2: apertura de jornada, ventas, cobros, salida y llegada con cronómetro y alertas, anulación, M-02 a M-06 y O-04/O-05 (T084 a T102). Los e2e de T087 son `e2e/flujo-a.spec.ts` y `e2e/alertas.spec.ts`. Hecha también la fase 5, historia 3: tanqueos a precio fijo con aprobación, compras de gasolina, precio real y diferencia, gastos, novedades con fotos y resolución, y dron, con M-07 a M-09 y O-06 a O-08 (T103 a T117). Decisiones de esa fase para revisar en la 6: el resumen de gasolina cuenta los tanqueos no anulados aunque estén por aprobar (el contrato del motor dice «aprobados y no anulados»); la moto queda «tanqueando» con `PATCH /tanqueos/motos/{moto_id}` mientras el formulario está abierto; `GET /jornadas/actual/estado` trae ahora los tipos de gasto y de novedad, y `POST /pagos` ya no acepta pagos del dron (van dentro de `POST /registros-dron`). Hecha también la fase 6, historia 4: liquidación preliminar en vivo (`GET /jornadas/{id}/liquidacion`, publicada por tiempo real con 2 s de espera), ahorro y firma del motorista con PIN, transferencias y retenciones, fondos, O-11 Liquidaciones y M-11 Mi día (T118 a T127). Decisiones de esa fase para revisar: la liquidación solo cuenta los tanqueos **aprobados** y no anulados (los pendientes salen en `tanqueos_pendientes` con una advertencia), mientras que el resumen de gasolina de la fase 5 sí los cuenta; mientras la oficina no fije el precio real del galón, la preliminar usa el sugerido por las compras y, sin compras, el precio fijo (diferencia 0), y lo dice en `precio_origen`; un ahorro que supere el pago neto no se retiene en el cálculo, se marca y bloquea guardar la definitiva; la firma guarda la huella de jornada, motorista, comisión y ahorro, y cualquier cambio que la altere la deja sin efecto y avisa al motorista; `DefinitivaService.guardar` (versiones con delta frente a la anterior) ya existe para la aprobación del cierre (T136). Hecha también la fase 7, historia 5: caja con arqueo por medio, descuadres con novedad, verificación previa, firmas del jefe de playa, la secretaria y el administrador con huella del resumen, aprobación con la liquidación definitiva y bloqueo, devolución, reapertura con versión nueva y deltas, PDF del cierre y de cada dueño, y O-09 Caja, O-10 Cierre del día y O-19 Jornadas (T128 a T143). Los e2e de T130 (`e2e/flujo-b.spec.ts`, `descuadre.spec.ts`, `flujo-c.spec.ts`) cierran o reabren la jornada de hoy, así que solo se corren en una base de pruebas (`E2E_CIERRE=1`). **Las trece e2e se corren con `pnpm e2e:local`** (o solo algunas: `pnpm e2e:local reloj`) (`e2e/correr.mjs`) y pasan en Chromium de escritorio desde el 16-dic-2026: levanta una base y un almacenamiento desechables (`infra/docker-compose.e2e.yml`), la API en el 3101 y la web compilada en el 5174, prepara la jornada y las corre en orden, sin tocar la base de desarrollo. Necesita Docker y `pnpm --filter @malibu/e2e exec playwright install chromium`; con `--conservar` deja el entorno en marcha. Decisiones de esa fase para revisar: el arqueo lo hace solo la secretaria (la matriz da A sobre M14 solo a SEC); se pueden registrar gastos durante el cierre (no con la jornada cerrada); los cambios de arqueo y de novedades de descuadre solo invalidan las firmas con la jornada «conciliada» (los demás cambios, desde «revisada»); la novedad de descuadre exige medio y responsable, la aprueba solo el administrador y no exige soporte (la semilla tiene `requiere_foto` en falso), y se registra en la jornada sin cerrar más reciente (con una apertura forzada y dos jornadas abiertas iría a la de hoy); el administrador firma una segunda etapa solo si no hay otro usuario activo del rol de esa etapa, y queda marcado como excepción; para corregir un tanqueo después de reabrir hay que devolver la jornada a operación; los PDF se imprimen con Chromium (`PDF_NAVEGADOR`, o Chrome o Edge instalados), se generan al pedirlos si el trabajo aún no terminó y no se regeneran; el PDF del dueño muestra el aporte del día de sus motos al fondo y el saldo de la bolsa común. Hecha también la fase 8, historia 6: operación sin conexión en playa (T144 a T154): `POST /sync` por lotes de 50 sin duplicar, latido y estado de los dispositivos, cola y fotos cifradas en el celular (`apps/web/src/offline/`), vista optimista con icono de pendiente, M-10 Sincronización, *service worker* con la aplicación completa y aviso de versión nueva, y en O-10 la confirmación del jefe de playa para cerrar con un dispositivo sin sincronizar. Las pantallas de playa registran siempre con `useOperacion` (nunca con `api.post` directo). Medido en las e2e: 100 operaciones con 10 fotos en 14 s con 4G simulado, y 500 operaciones con 200 MB de fotos en 45 s en el mismo equipo. Decisiones de esa fase para revisar: sin señal operan el jefe de playa, la planillera, los motoristas y los vendedores, mientras que el administrador y la oficina trabajan en línea y no dejan datos en sus equipos; sin señal no se puede abrir la jornada, corregir horas, firmar, cambiar el PIN ni cambiar de usuario; la sesión se recuerda sin señal hasta 12 horas, y la pantalla se desbloquea con el PIN del mismo usuario si lo confirmó antes en línea en ese celular (cinco errores lo anulan hasta que haya señal); si dos celulares venden la misma moto, vale la que llegue primero al servidor y la otra queda por resolver (cambiar de moto, reintentar o descartar); una venta en conflicto detiene su cobro y sus marcas, pero no lo demás; las operaciones hechas sin señal otro día, o ya en cierre, quedan en conflicto y no entran solas a la jornada de hoy; un celular con el reloj corrido más de 2 minutos marca la hora corregida, pero «en revisión»; descartar en el celular no deja rastro en el servidor si la operación nunca llegó; el jefe de playa confirma un dispositivo con motivo, y si después aumentan sus pendientes la confirmación deja de valer. El bloqueo por inactividad se guarda en el dispositivo (`apps/web/src/comun/sesion/bloqueo.ts`, corregido el 16-dic-2026): recargar, abrir `/admin` o cerrar la aplicación más de 5 minutos no lo quita, solo un PIN válido o la contraseña (`e2e/bloqueo.spec.ts`); la oficina no se bloquea por inactividad, y el administrador, que no tiene PIN, desbloquea la playa con su contraseña. Hecha también la fase 9, historia 7: tablero en vivo (O-02), operación en vivo en la oficina (O-03, con las tarjetas de M-02), reportes en PDF y Excel (O-15: resumen diario y nueve reportes por rango), enlace de 7 días para compartir el reporte de un dueño por WhatsApp, centro de notificaciones (campana en las tres experiencias), consulta del dueño (D-01 Mis motos y D-02 Liquidación del día) y avisos *push* a JP y PLA (T155 a T169). Los *push* quedan apagados hasta poner las claves VAPID en el `.env` (`pnpm --filter @malibu/api exec web-push generate-vapid-keys`; sin ellas la opción no aparece en M-12). `e2e/tablero.spec.ts` mide RF-046 y RF-047 (≤ 2 s) y `e2e/reportes.spec.ts` corre al final, con la jornada cerrada. Decisiones de esa fase para revisar: los indicadores del mes del dueño suman solo definitivas, y «Pendiente» incluye lo retenido; si la jornada se reabre, la línea de la versión nueva vuelve a «pendiente» por el valor completo, aunque la anterior se hubiera transferido; el mensaje de WhatsApp no lleva cifras y lo envía la persona, no el sistema; la campana muestra 30 días y un usuario nuevo no hereda los avisos anteriores de su rol; los *push* llegan por tiempos vencidos y novedades, y se retiran al cerrar la sesión en ese celular; un reporte por rango cubre máximo 366 días; el jefe de playa exporta el resumen diario, pero no los reportes por rango (matriz 3.3); en O-03 solo marca salida y llegada quien tiene C en M09 (el jefe de playa), y la oficina cobra en el panel del servicio. De la fase 10 (acabado y temas transversales) están hechas T170 a T175 (19-dic-2026): la matriz 3.3 comprobada rol por rol dentro de cada servicio (`permisos.test.ts`); `e2e/accesibilidad.spec.ts` (axe-core sin violaciones AA en todas las pantallas, contraste ≥ 7:1 en cifras y estados con alto contraste, objetivos ≥ 48 px); carga con k6 en Docker (`pnpm carga:local`, y `--volumen` siembra 30 motos, 60 usuarios y 5 años a 400 servicios por día con `carga/semillas-volumen.ts`), que pasa holgada en los dos casos (p95 de lecturas 26 y 43 ms, escrituras 29 y 30 ms, propagación 29 y 30 ms); Lighthouse de M-02 con `pnpm lighthouse:local` (rendimiento 0,86, accesibilidad 1,0) y presupuesto de JS de `/playa` con `pnpm --filter @malibu/web presupuesto` (204 KB con gzip, límite 250); métricas de Prometheus en `GET /metricas` (solo con `METRICAS_TOKEN` en el `.env`; sin él responde 404) y `docs/operacion/monitoreo.md`; y el trabajo diario que anonimiza nombre y teléfono del cliente a los 24 meses (parámetro `clientes.meses_anonimizacion`, migración `20261219000100`: la base de desarrollo necesita `pnpm db:migrar`), con aviso de privacidad en M-04. Hallazgos de esa parte: `GET /servicios` contaba e indicaba en memoria y, con la historia de 5 años, tumbaba la API; ahora suma en la base, y la exportación a Excel exige jornada o rango. La fuente de íconos se recorta a los que nombra el código (`pnpm --filter @malibu/web fuente-iconos`, 12 KB en lugar de 4 MB; `test/iconos.test.ts` avisa si falta uno). Lighthouse corre en un contenedor con la web servida dentro porque ESET descomprime en este equipo el tráfico HTTP del navegador. Decisiones para revisar: la anonimización también borra esos dos datos de la auditoría (excepción deliberada al historial inmutable); el aviso de privacidad tiene pendientes la razón social, el NIT y el contacto del responsable (pregunta C-2 de `docs/Despliegue y pendientes.md`, en `apps/web/src/playa/componentes/AvisoPrivacidad.tsx`) y su texto debe validarlo el cliente. Fuera de `tasks.md` (19-dic-2026, pedido del usuario): O-20 «Empresa y marca» en la oficina (`/admin/empresa`): nombre comercial, eslogan, razón social, NIT, dirección, teléfono, correo, contacto para datos personales y logo (PNG, JPEG o WebP, reducido en el navegador a 512 px y máximo 512 KB; SVG no). Lo edita el administrador (M01 A) y lo consultan SEC y JP (M01 L). Tabla `empresa` de una fila con versión y auditoría, y `empresa_logo` aparte (migración `20261219000400`, que copia y borra los parámetros `privacidad.*`). `GET /empresa` y `GET /empresa/logo` son públicos porque la pantalla de ingreso los muestra. Los usan la pantalla de ingreso, los encabezados de las tres experiencias, el título de la pestaña, el aviso de privacidad, los PDF y Excel nuevos y el mensaje de WhatsApp; el nombre y el ícono de la PWA instalada y los nombres de archivo `malibu-sky_…` siguen fijos. También fuera de `tasks.md` (22-dic-2026, pedido del cliente): **contrato firmado, ampliación de tiempo y recargo del datáfono** (migración `20261222000100`; SRS v1.5, RF-067 a RF-069 y RN-25). La venta tiene un segundo paso, el contrato (`apps/web/src/playa/componentes/FormularioContrato.tsx`): datos del cliente y hasta dos acompañantes, dron Sí/No con valor, texto, instrucciones y firma dibujada (trazos numéricos en un recuadro de 600 × 200, no imagen); se guarda en la misma transacción del servicio (tablas `contrato`, `contrato_persona`, `contrato_plantilla`, sin permiso de cambio para la API) y funciona sin señal. `POST /servicios/{id}/ampliacion` (y `servicio.ampliar` en la sincronización) suma minutos antes de la llegada; con la llegada, el contrato queda «cerrado» con el tiempo total. El PDF (`GET /servicios/{id}/contrato.pdf`) se imprime al pedirlo y no se guarda. El texto se edita en O-21 «Contrato» (`/admin/contrato`), por versiones. `medio_pago.recargo_pct` (8 en datáfono, editable en Catálogos): entra a la caja del medio, no abona al saldo ni entra en el reparto. En las pruebas de la API `cargarSemillas` apaga `contrato.obligatorio` salvo `{ contrato: true }`. Decisiones para revisar con el cliente: el 8 % tampoco se suma a la empresa ni a los dueños, y se aplica también al dron; el valor del dron en el contrato es solo una anotación (se cobra en su registro y el cierre advierte si falta); después de la llegada, más tiempo es otro alquiler con otro contrato; el menor de edad puede ir sin firma; la numeración empieza en 1; el contrato lo ven solo los roles que venden; quedan pendientes las preguntas C-9 a C-14 de `docs/Despliegue y pendientes.md`. `docs/Foto Contrato.jpeg` tiene datos de un cliente real y está en `.gitignore`. También fuera de `tasks.md` (22-dic-2026, observación del usuario en la playa): **motoristas por rotación y bolsa de comisiones** (migración `20261222000200`: la base de desarrollo necesita `pnpm db:migrar`; SRS v1.6). Las motos no tienen motorista fijo. La apertura marca quiénes trabajan hoy (`jornada_motorista.en_turno`, editable en «Motoristas» de M-02 y O-03 con `PUT /jornadas/{id}/motoristas`); la venta no pide motorista; la salida propone al que sigue (`rotacion` en `apps/web/src/playa/logica.ts`: libres primero, quien lleva más sin atender) y puede quedar por definir; un motorista de la lista toma un alquiler libre a su nombre; `PATCH /servicios/{id}/motorista` lo corrige (JP y ADM). El 20 % de todas las motos se junta y se divide en partes iguales (`motorista.reparto = partes_iguales`, `packages/dominio/src/reparto-motoristas.ts`); una jornada sin ese parámetro en su snapshot se liquida como antes. La firma del motorista se habilita al iniciar el cierre. `e2e/rotacion.spec.ts`. Decisiones para revisar con el cliente (C-15 y C-16): cuentan por igual todos los de la lista, aunque trabajen medio día; no se puede quitar a quien ya atendió; el motorista reporta novedades de cualquier moto del día; cambiar la lista y corregir el motorista exigen señal. También fuera de `tasks.md` (27-dic-2026, pedido del cliente): **nueve ajustes de la operación** (migración `20261227000100`: la base de desarrollo necesita `pnpm db:migrar`; SRS v1.7, RF-070, RF-071, RN-26 y RN-27). (1) Fila de espera: todo alquiler se registra sin moto (`servicio.moto_id` nulo) y queda con su turno en M-02 y O-03 (`apps/web/src/playa/fila.ts`, `FilaEspera.tsx`); al registrar una llegada se propone al primero para la moto libre, con aviso de que el tiempo empieza, y se cobra antes si debe; nada sale sin confirmar. Una reserva (`es_reserva`) sin pagos se retira con `POST /servicios/{id}/retirar`, sin autorización. (2) La moto se elige al marcar la salida; ya no se propone motorista (si la marca un motorista, queda a su nombre). (3) `PUT /servicios/{id}/contrato/acompanantes` cambia los acompañantes antes de la llegada: crea una revisión (`contrato_revision`) y conserva lo firmado; exige señal. (4) El dron del contrato crea su `registro_dron` unido al servicio y se cobra en un solo total: la API parte el pago en dos filas (`pago_principal_id`), primero el alquiler; no suma a la venta de la moto. (5) Un menor no contrata: va como acompañante, con `motorista_menor_id`. (6) Horas de salida y llegada y tiempo de uso por moto en M-02, Servicios, O-04, O-10 y el Excel. (7) `alerta.minutos_previos` y `alerta.repetir_minutos`; sonido de 3 s y 6 s generado en `apps/web/src/comun/sonido.ts`, con prueba en M-12. (8) Horómetro con foto al abrir y al cerrar (`jornada_moto.horometro_*`, `PUT /jornadas/{id}/motos/{moto_id}/horometro`), obligatorio con `horometro.obligatorio`: bloquea el inicio del cierre (`HOROMETRO_PENDIENTE`). (9) Almuerzo automático (`almuerzo.valor_motorista`, $15.000): valor × motoristas de la lista, en partes iguales entre las motos que trabajaron, antes del 20 % (`packages/dominio/src/almuerzos.ts`); ya no se registra como gasto. Los tres parámetros nuevos rigen desde la siguiente jornada; una jornada abierta antes termina con las reglas anteriores. `e2e/fila.spec.ts`. Decisiones para revisar con el cliente (C-17 a C-20): los $15.000 y el reparto por igual entre motos; el que no está listo conserva el turno; acompañar a un menor no se paga aparte; la diferencia entre el horómetro y lo cobrado solo se muestra. También fuera de `tasks.md` (30-dic-2026, pedido del cliente): **seis ajustes más** (migración `20261230000100`: la base de desarrollo necesita `pnpm db:migrar`; SRS v1.8, RF-072, RF-073 y RN-07). (1) Pago combinado (`apps/web/src/playa/componentes/CamposCobro.tsx`): una o varias formas de pago con su valor; la suma debe ser igual al saldo, se valida en la pantalla (la API recibe un `POST /pagos` por forma de pago) y ya no hay abonos parciales. (2) Los formularios no se cierran al tocar afuera ni al arrastrar, y la X, Escape y «Cancelar» preguntan antes de descartar cambios (`apps/web/src/comun/componentes/cierre.tsx`). (3) Cambio de moto en el agua: `POST /servicios/{id}/cambio-moto` (también sin señal, `servicio.cambiar_moto`), solo hasta la llegada, con razón del catálogo `motivo_cambio_moto` (O-16) y anotación opcional; la venta completa va a la moto que termina y el uso se separa por moto (`servicio_cambio_moto`, `minutosPorMoto`). (4) El cursor queda en el nombre del cliente y en el del acompañante agregado. (5) Exceso sin cobro: `PATCH /servicios/{id}/exceso` (JP y ADM, con señal, nota de 15 a 500 caracteres, reversible); los minutos pasan a `minutos_exonerados` y no cuentan para nada; si ya estaba pagado, queda una novedad de devolución. (6) Planillera por el total del día (`planillera.base = jornada`, `planillera.redondeo_hora = proporcional`), repartida entre las motos según sus minutos; rige desde el primer día sin jornada, y una jornada abierta antes termina con la regla anterior. `e2e/ajustes.spec.ts`. Decisiones para revisar con el cliente (C-21 y C-22): quién puede no cobrar el exceso; el tiempo no se detiene durante el cambio de moto. También fuera de `tasks.md` (31-dic-2026, pedido del usuario después de no poder cerrar un día de prueba): **devolución al cliente y aprobaciones más fáciles** (migración `20261231000100`: la base de desarrollo necesita `pnpm db:migrar`; SRS v1.9, RF-074 y RF-029). (1) `POST /servicios/{id}/devolucion` (`DevolucionesService`): la devolución es una fila de `pago` con valor negativo, nota y `autorizado_por`; deja el saldo en $0, descuenta la caja en el medio elegido y resuelve las novedades de devolución del servicio. El administrador la registra solo, sin segunda aprobación; los demás que cobran, con su contraseña. Aprobar una devolución sin registrar el dinero da 409. (2) En O-10, «Resolver» abre el servicio o la novedad exactos (`casos` en `PuntoVerificacion`, `?fecha=…&servicio=…` o `&novedad=…`) y al terminar vuelve al cierre (`volver=cierre`); el horómetro se anota ahí mismo. (3) `ResolverNovedad` (`apps/web/src/comun/resolucion/`) dice quién reportó y quién debe aprobar, envía un aviso (`POST /novedades/{id}/avisar`) o permite aprobar con el usuario y la contraseña del otro (`POST /novedades/{id}/autorizar`). (4) En la playa, «Por aprobar» (M-13) e «Ir a la oficina» en «Más»; en la oficina, «Ir a la playa». `e2e/devolucion.spec.ts`. Los usuarios nunca deben tener que escribir una dirección a mano. Decisiones para revisar con el cliente (C-23 y C-24): la devolución sin segunda aprobación; el recargo del datáfono no se devuelve. Los tanqueos siguen exigiendo que apruebe otra persona, sin aviso ni aprobación en el sitio. También fuera de `tasks.md` (31-dic-2026, pedido del usuario: la planilla de papel y el sistema deben coincidir): **las mismas cifras de la planilla** (migración `20261231000200`: la base de desarrollo necesita `pnpm db:migrar`; SRS v1.10, RF-075 a RF-077 y RN-28). (1) `PATCH /servicios/{id}/moto` corrige la moto de un alquiler ya terminado (JP y ADM, con la jornada abierta y motivo); mueve la venta y las novedades. (2) Planillera por medias horas hacia arriba después de 180 minutos (`planillera.redondeo_hora = media_hora`). (3) Reparto entre las motos que trabajaron, en el orden de la lista (`packages/dominio/src/reparto-costos.ts`): la planillera en partes iguales de a $5.000 (`planillera.reparto`, `planillera.reparto_multiplo`) y un almuerzo completo por moto (`almuerzo.reparto`); la oficina lo ajusta en O-11 con `PUT /jornadas/{id}/reparto-costos` sin cambiar el total (`jornada_moto.*_ajuste`), y si deja de cuadrar bloquea el cierre (`REPARTO_POR_REVISAR`). (4) El resumen diario empieza con los cuadros de la planilla (`apps/api/src/modulos/reportes/planilla.ts`). Las planillas del 15 y del 27 de diciembre son pruebas (`packages/dominio/test/planillas-reales.test.ts`); las fotos tienen nombres de empleados reales y no se suben. Rige desde el primer día sin jornada; una jornada abierta antes termina con las reglas anteriores. `e2e/planilla.spec.ts`. Decisiones para revisar con el cliente (C-25 a C-28): el reparto y la media hora se dedujeron de solo dos planillas, y las primeras motos de la lista asumen siempre un poco más. Siguiente: T176 a T179 (despliegue, copias, ZAP y guías). `pnpm verificar` corre lint, tipos y pruebas con cobertura (también como *hook* antes de cada commit).
- Repositorio remoto: `origin` = https://github.com/nainzp/AlquilerMotos.git, ramas `main` y `001-gestion-alquiler-motos`. Spec Kit 1.0.7 inicializado (`.specify/`, skills `/speckit-*` en `.claude/skills/`, que está en `.gitignore`).
- Plan vigente: **la propuesta comercial de 3 semanas** (ver "Alcance comercial").
- Cliente: **Malibú Sky** (alquiler de embarcaciones). Las diapositivas todavía dicen `[Nombre del cliente]`.
- Las ocho preguntas de validación ya tienen respuesta del cliente (`docs/Respuestas cuestionario Malibu Sky.pdf`, 6-dic-2026). De las dudas de interpretación, el cliente respondió A–H el 7-dic-2026 (y corrigió B ese mismo día) e I–L ese mismo día (`docs/Respuestas Preguntas Pendientes (P-I a P-L).pdf`). No quedan dudas de interpretación abiertas; queda un detalle por definir, listado al final.
- Falta registrar aquí la reunión con el cliente para recibir insumos (logos, formatos, datos reales de motos y dueños, que se cargan en la semana 1): si ya ocurrió, preguntar al usuario qué se acordó.

## Estructura de la carpeta

| Ruta | Qué es |
|---|---|
| `docs/Propuesta Sistema de Alquiler Motos Acuaticas V1.pdf` | **Versión más reciente** de la propuesta comercial al cliente (12 láminas). Es la que manda sobre las otras si difieren. |
| `docs/SRS_Sistema_Alquiler_Motos_Acuaticas.md` | **Especificación de requerimientos (SRS) v1.10, 31-dic-2026.** Documento base para diseño y desarrollo: RF-001 a RF-077, reglas RN-01 a RN-28, DDL PostgreSQL, pantallas, RNF y pruebas CP-01 a CP-46. Incorpora las respuestas A–H y la corrección de B; en la v1.3 las decisiones D-2 (al reabrir, los servicios «liquidado» vuelven a «finalizado») y D-10 (la secretaria no anula cobros sin autorización del administrador), y en la v1.4 las respuestas P-I a P-L (RF-066, registro de entregas del ahorro, queda fuera del alcance y se cotiza aparte). Manda sobre las presentaciones. |
| `specs/001-gestion-alquiler-motos/` | **Plan de implementación de Spec Kit** (7-dic-2026), derivado del SRS: `spec.md`, `plan.md`, `research.md` (decisiones técnicas y vacíos D-1 a D-10 del SRS), `data-model.md`, `contracts/`, `quickstart.md` y `tasks.md` (fases 1 a 10; las tareas hechas van marcadas con `[X]`). |
| `docs/Respuestas cuestionario Malibu Sky.pdf` | Respuestas del cliente a las ocho preguntas (6-dic-2026). **Fuente de verdad de las reglas de cálculo**: manda sobre las presentaciones y la propuesta. |
| `docs/Respuestas Preguntas Pendientes (P-I a P-L).pdf` | Respuestas del cliente a las dudas I–L (7-dic-2026): bloques de 60 repetidos, planillera, fondo común y ahorro retenido. Misma jerarquía que el cuestionario. |
| `docs/FORMATO DE PLANILLAS DIARIAS 2026.pdf.pdf` | La planilla de papel actual: fuente de verdad de los campos que el sistema debe cubrir. |
| `docs/Propuesta para el cliente – Motos Acuáticas.pptx` | Versión PowerPoint de la propuesta al cliente. |
| `docs/Sistema de Gestión de Alquiler de Motos Acuáticas.pptx` | Versión PowerPoint de la propuesta técnica. |
| `acuaticas-propuesta-cliente/` | Presentación corta para el cliente (12 diapositivas HTML + `deck.json`), exportada de un artefacto Slides de claude.ai. |
| `acuaticas-sistema-gestion/` | Presentación técnica de diseño (17 diapositivas HTML + `deck.json`), exportada de un artefacto Slides de claude.ai. |

Los HTML de `slides/` son solo el contenido; el visor de Slides no se copió, así que para verlos como presentación hay que abrirlos en claude.ai. El orden de las diapositivas está en `deck.json` (`order`). Las dos presentaciones usan una paleta marino/turquesa con acento coral.

**Las presentaciones y la propuesta V1 tienen un ejemplo de liquidación desactualizado**: aplican el 20 % del motorista sobre el neto antes de restar costos ($160.000 sobre $800.000). La regla del cliente lo aplica después de restar gasolina, gastos de playa, planillera y almuerzo (ver "Motor de liquidación"). Afecta `cuentas.html`, `liquidacion.html`, la lámina 7 del PDF V1 y los `.pptx`. No usar ese ejemplo como referencia.

## Qué hay que reemplazar: la planilla diaria

Una sola hoja mezcla tres procesos:

1. **Liquidación por moto**: minutos, valor venta, ingreso empresa (20 %), neto, galones, costo gasolina, otros gastos de playa, planillera, almuerzo, motorista (20 %), ingreso dueño.
2. **Control de tiempo**: por moto, salida, llegada, tiempo total; además la tabla funcionario, comisión, ahorro y firma, que es el **pago de los motoristas**: funcionario = motorista, comisión = su 20 %, ahorro = su aporte voluntario diario, firma = la de cada motorista (respuesta E). El control del tiempo lo lleva la **planillera**, con supervisión de los motoristas (no es el vendedor).
3. **Resumen y caja**: efectivo, almuerzo, Davivienda, Nequi, Daviplata, Bancolombia, datáfono; resumen final (ingreso dueño, ingreso empresa 20 %, diferencia gasolina, diferencia motocarro, dron, ahorro empleados, 10 % mantenimiento); novedades; firmas de jefe de playa, secretaria y administrador. **«Diferencia motocarro» no se contempla** en el sistema (respuesta del cliente).

Flota de la planilla: **ESCORPION II, MELISSA I, MISS NATALY II, DEREK, CELI**. La planilla escribe algunos nombres de forma distinta ("MIS NATALY" / "MISS NATALY II", "DEREK I" / "DEREK"): el sistema debe tener un **catálogo único de motos y dueños**.

## Roles (siete, más el dueño como consulta)

Administrador, Secretaria/Caja, Jefe de playa, Motorista, Planillero(a), Vendedor y Dueño de moto. El cliente aclaró que el «funcionario» de la planilla es el **motorista** y que la «comisión» es el 20 % del motorista: **no hay comisión de vendedor**. El rol de vendedor queda en el sistema como perfil opcional para registrar ventas, sin pago en la liquidación. Además existe un **operador del dron**, particular y externo, del que la empresa recibe el 20 %. Grupos de uso en la propuesta al cliente: administración (módulo web), equipo de playa (app móvil) y dueños (reporte diario).

Regla de oro: **quien opera registra, quien supervisa aprueba, y nadie edita un registro cerrado sin dejar rastro**. Cada usuario ve solo lo suyo. La matriz de permisos por módulo que rige es la del SRS (sección 3.3, v1.3). Es **fija por rol**: no se configura por usuario ni desde la aplicación, y cambiarla exige una versión nueva del sistema (SRS 3.4-6; principio VI de la constitución). La de la presentación técnica (`acuaticas-sistema-gestion/slides/permisos.html`) es solo material de diseño y la presentaba como configurable por el administrador; eso ya no aplica.

## Flujo de un día (9 pasos)

- **Apertura**: 1) el jefe de playa abre el día (flota, gasolina inicial, horómetro con foto y qué motoristas trabajan; ninguno tiene moto fija).
- **Operación** (pasos 2 a 6, se repiten por servicio): 2) vender (queda en la fila de espera, sin moto), 3) cobrar (uno o varios medios que sumen el total, al vender o al salir), 4) salida (se elige la moto y arranca el cronómetro), 5) llegada (tiempo real y novedad; propone el turno que sigue), 6) tanquear (galones y costo).
- **Cierre** (con el horómetro final de cada moto): 7) caja concilia cada medio de pago, 8) liquidación automática a dueños y personal, 9) firmas digitales del jefe de playa y del administrador.

Estados de un servicio: Vendido → Pagado → En el agua → Finalizado → Liquidado. Desvíos: **Anulado** (solo con autorización del administrador y motivo) y **Con novedad** (exceso de tiempo, daño o incidente, ajusta el valor con soporte). Un servicio liquidado queda **bloqueado** y solo se corrige con un ajuste auditado.

## Motor de liquidación (corazón del sistema)

Reglas confirmadas por el cliente (`docs/Respuestas cuestionario Malibu Sky.pdf` y respuestas A–F del 7-dic-2026).

**Tarifas (dos bloques fijos; respuesta A)**

| Concepto | Tarifa |
|---|---|
| Bloque de 15 minutos | $120.000 (equivale a 15 × $8.000) |
| Bloque de 60 minutos | $400.000 (el único descuento; cada 60 minutos completos contratados son otro bloque, respuesta I) |
| Todo otro minuto, contratado al vender, sumado después o de exceso al regresar | $8.000 |

Ejemplos: 30 min = $240.000; 90 min = bloque de 60 + 30 min × $8.000 = $640.000; 120 min = dos bloques de 60 = $800.000; 150 min = $800.000 + 30 × $8.000 = $1.040.000. En el sistema, un servicio es un bloque más «minutos adicionales» contratados, más el exceso.

**Fórmulas por moto** (los costos se cargan a cada moto, respuesta F)

```
Ingreso empresa      = Valor de venta × 20 %
Neto valor de venta  = Valor de venta − Ingreso empresa
Gasolina             = Galones tanqueados × $17.500 (precio fijo)
Base de cálculo      = Neto − Gasolina − Otros gastos de playa − Planillera − Almuerzo
Motorista (comisión) = Base de cálculo × 20 %
Mantenimiento 10 %   = Motorista × 10 %                (lo asume el motorista)
Pago neto motorista  = Motorista − Mantenimiento
Ingreso dueño        = Base de cálculo − Motorista

Por motorista en el día (fondo común, 22-dic-2026, y respuesta L):
Bolsa de comisiones  = Σ Motorista de todas las motos
Su parte             = Bolsa ÷ motoristas de la lista del día   (partes iguales; igual el mantenimiento)
Transferencia        = Su pago neto − Ahorro voluntario          (el ahorro lo guarda la empresa)
```

**Rotación y fondo común de los motoristas** (respuestas del 22-dic-2026): las motos no se asignan a un motorista; se turnan según quién esté libre. La comisión va a un fondo común y **ganan lo mismo todos**, también quien solo entrega la moto. Normalmente, después de entregar una moto, el siguiente turno lo atiende otro. El almuerzo se sigue cargando como antes (desde el 27-dic-2026 es automático, ver «Otros conceptos»). Ejemplo: $300.000 entre 4 = $75.000, menos $7.500 de mantenimiento = $67.500. En el sistema se llama «bolsa de comisiones» para no confundirla con el fondo de mantenimiento.

La gasolina se descuenta **antes** de repartir: reduce a la vez el ingreso del dueño y la base del motorista. El **fondo de mantenimiento** se descuenta del pago del motorista y se acumula día a día como rubro independiente para pagar el mantenimiento de las motos (respuesta B, corregida). Es una **bolsa común de la flota**: lo que aporta cada moto queda solo como detalle (respuesta K). Si el fondo no alcanza para una reparación, la diferencia la asume el **ingreso del dueño** de la moto. Si los costos superan el neto (base negativa), la pérdida la asume el **ingreso del dueño** y el motorista recibe $0 (respuesta H).

**Ejemplo del cliente** (una salida de 60 minutos, costos supuestos):

```
Valor de venta (60 min)          400.000
- Empresa 20 %                   -80.000   -> neto 320.000
- Gasolina 30.000 + playa 10.000
  + planillera 35.000 + almuerzo 15.000   -90.000   -> base 230.000
- Motorista 20 % de la base      -46.000
= Ingreso dueño                  184.000

  Motorista: 46.000 − mantenimiento 10 % (4.600, al fondo) = recibe 41.400
```

**Diferencia de gasolina** (respuesta D): la gasolina se cobra a las motos a $17.500 el galón todos los días, pero el precio real cambia. `Diferencia = galones × ($17.500 − precio real del día)`. Es un **ingreso de la empresa** que se acumula.

**Pago a la planillera** (por el **total de minutos cobrados del día**, sumando todas las motos; pedido del 30-dic-2026, reemplaza las respuestas C y J):

| Duración | Pago |
|---|---|
| 1 a 180 minutos | $35.000 |
| Cada hora siguiente | +$15.000, contada por medias horas: $7.500 cada una, completa o empezada (31-dic-2026) |

Ejemplos: 270 minutos = $35.000 + 3 × $7.500 = $57.500; 225 minutos = $35.000 + 2 × $7.500 = $50.000. Las motos que trabajaron asumen ese pago en partes iguales de a $5.000, y lo que sobra va a las primeras de la lista ($50.000 entre 4 = 15.000, 15.000, 10.000 y 10.000). La oficina puede ajustar el reparto antes del cierre. Este reparto se dedujo de dos planillas y falta confirmarlo con el cliente. Un exceso que se decidió no cobrar no cuenta.

**Otros conceptos**
- **Dron**: lo opera un particular; a la empresa le corresponde el **20 % de lo cobrado** a los clientes por ese servicio. Es un ingreso de la empresa, aparte de las motos.
- **Ahorro de empleados**: es un **aporte voluntario diario** de cada motorista. La empresa lo **retiene**: lo descuenta de la transferencia del motorista y lo guarda a su nombre (respuesta L). Se le entrega cuando lo solicite, con al menos un día de anticipación. El sistema lo anota en la tabla de motoristas (con la firma de cada uno), lo suma en el resumen final y lleva el saldo de cada motorista. Ejemplo: neto $41.400 y ahorro $10.000 → se le transfieren $31.400.
- **Recargo del datáfono** (22-dic-2026): al valor pagado con datáfono se le suma el 8 %. No se suma a los ingresos de los motoristas; en el sistema queda fuera de todo el reparto y solo entra a la caja.
- **Almuerzos** (respuesta del 27-dic-2026): automáticos. Un valor fijo configurable (por ejemplo $15.000) por cada motorista de la lista del día, uno completo a cada moto que trabajó, en el orden de la lista (31-dic-2026, por confirmar), y se resta antes del 20 %.
- **Dron con el alquiler** (27-dic-2026): se cobra junto con el alquiler, en un solo total, y se reparte 20 % empresa y 80 % operador.
- **Reservas** (27-dic-2026): se pagan al reservar o al salir, decide quien atiende. Sin pagar, se retiran de la fila sin autorización del administrador.
- **Menores de edad** (27-dic-2026): no contratan. Contrata y firma un adulto; el menor va como acompañante y se anota qué motorista lo acompañó.
- **Cambio de moto en el agua** (30-dic-2026): se permite hasta la llegada, con una razón de la lista (FALLA MECÁNICA, OTRA). La venta completa es de la moto que termina.
- **Exceso sin cobro** (30-dic-2026): los minutos adicionales no siempre se cobran; se puede decidir no hacerlo, siempre con una nota.
- **Diferencia motocarro**: no se contempla.
- **Pagos**: diarios, por transferencia a dueños y motoristas, desde el lunes 7-dic-2026.
- **Facturación electrónica DIAN**: no se requiere al inicio.

Todos los porcentajes, tarifas y pagos son **parámetros** para poder cambiar reglas sin reprogramar.

**Cierre de caja**: se compara lo recaudado por medio de pago contra lo vendido. Diferencia $0 → pasa a firma; si no, novedad obligatoria con soporte y responsable. Al aprobar, el día queda bloqueado, se genera el PDF del cierre y cada dueño recibe su liquidación.

## Módulos

MVP (8): Flota y dueños, Tarifas y reglas, Ventas, Control de tiempo, Combustible, Caja y pagos, Gastos y novedades, Liquidaciones. Fase 2: Mantenimiento (horas de uso y fondo del 10 %) y Reportes y tablero. Transversal: usuarios, roles, auditoría de cambios y copias de seguridad.

Funciones clave de la app de playa: cronómetro por moto con alerta, tanqueo con galones y foto del recibo, novedades con foto, **funcionamiento sin señal con sincronización posterior**.

## Modelo de datos (12 entidades)

Dueño, Moto, Tanqueo, Mantenimiento, Empleado, Servicio, Jornada, Gasto/Novedad, Liquidación, Pago, Cierre de caja, Parámetros. El **Servicio** es la transacción central (pertenece a una moto, una jornada y un empleado; recibe uno o varios pagos). La **Jornada** agrupa lo del día y tiene un único cierre de caja. Toda entidad guarda quién la creó y cuándo.

## Arquitectura sugerida

**Decisión (SRS v1.0, 7-dic-2026): una sola aplicación web responsive instalable (PWA)** con dos experiencias: playa (móvil, *mobile-first*, sin conexión) y oficina (escritorio), más una consulta de solo lectura para dueños. La «app móvil» y el «módulo web» de la propuesta comercial son esas dos vistas; el alcance comercial no cambia.

Stack de referencia del SRS: React 18 + TypeScript + Vite, Tailwind CSS 3 (`@tailwindcss/forms`), PWA con Workbox e IndexedDB; Node.js 22 + NestJS + Socket.IO; PostgreSQL 16+; PDF en servidor y Excel con ExcelJS; archivos en almacenamiento S3-compatible privado.

Sistema de diseño (SRS, sección 7): Inter + `font-mono tabular-nums` para cifras, Material Symbols Outlined, fondo `#F8FAFC`, primario `#0071BB`, cian `#00B7D9`, cielo `#9FD7E5`, éxito `#69B75E`, alerta `#FEC800` / `#A28034`, peligro `#F7003C`. Los colores de estado no se usan como texto sobre blanco (se usan `emerald-700`, `amber-700`, `rose-600/700`). Reemplaza la paleta marino/turquesa de las presentaciones.

## Alcance comercial (propuesta al cliente, V1)

- Valor total: **$1.850.000 COP** (app móvil + módulo web). Pago: anticipo **$850.000** al iniciar y saldo **$1.000.000** al entregar.
- Incluye: hosting por un año, capacitación al equipo, soporte y garantía por **dos meses** (corrección de errores y mejoras). **No** incluye nuevas funcionalidades (se cotizan aparte).
- Cronograma de **3 semanas**: S1 diseño y configuración (pantallas revisadas, motos, dueños, tarifas y usuarios cargados); S2 app móvil (alquileres, cobros, cronómetro, gasolina, novedades); S3 módulo web, cierre y cuentas por moto, publicación y capacitación. Entrega parcial o informe de avance cada semana.
- Siguientes pasos: aprobación de la propuesta, pago del anticipo, inicio del desarrollo.

**Decisión del usuario (2026-12-06): rige la propuesta de 3 semanas.** Alcance, precio y plazo son los de la propuesta comercial V1.

La propuesta técnica (`acuaticas-sistema-gestion`) plantea una hoja de ruta más amplia, de 22 semanas en 4 fases (Validación, MVP, Control, Crecimiento). Se usa **solo como material de diseño** (flujo, roles, permisos, reglas de liquidación, modelo de datos, arquitectura), no como plan ni como alcance. Lo que quedó fuera del alcance de las 3 semanas, salvo nueva cotización:
- Mantenimiento por horas de uso y fondo del 10 % como módulo, portal para dueños, pagos al personal, reportes históricos y tablero avanzado (fase 2).
- Registro de solicitudes y entregas del ahorro retenido (RF-066 del SRS). **Decisión del usuario (2026-12-07): se cotiza aparte.** El sistema retiene el ahorro y muestra el saldo acumulado de cada motorista; las entregas se llevan por fuera y ese saldo no las descuenta.
- Reservas en línea, pagos con QR o pasarela, facturación electrónica e integración contable (fase 3). La facturación electrónica ante la DIAN se descartó para el inicio (pregunta 8).

En la entrega, los dueños reciben su reporte diario y existen reportes en PDF y Excel (resumen diario), como dice la propuesta comercial. Ante la duda de si algo entra, aplicar la regla de la propuesta: nuevas funcionalidades se cotizan aparte.

## Preguntas de validación con el negocio

### Respondidas por el cliente (Malibú Sky, 6-dic-2026)

Detalle completo en `docs/Respuestas cuestionario Malibu Sky.pdf` y en "Motor de liquidación".

| # | Pregunta | Respuesta |
|---|---|---|
| 1 | ¿El 20 % del motorista es sobre la venta o sobre el neto? | Sobre la **base de cálculo**: neto menos gasolina, otros gastos de playa, planillera y almuerzo. |
| 2 | ¿Tarifa por minuto, por bloques o por paquete? | **Por bloques**: 15 min $120.000, 60 min $400.000; minuto adicional $8.000. Reemplaza la respuesta anterior («por minuto o fracción»). |
| 3 | ¿Qué son «Dron» y «Diferencia motocarro»? | Dron: operador particular; la empresa recibe el 20 % de lo cobrado. Diferencia motocarro: no se contempla. |
| 4 | ¿A quién se descuentan el 10 % de mantenimiento y el ahorro? | El 10 % se calcula sobre el monto del motorista y se le descuenta a él (respuesta B, corregida). El ahorro es voluntario. Después (respuesta L) el cliente decidió que la empresa lo retiene de la transferencia y lo guarda. |
| 5 | ¿Quién asume la gasolina? | Se descuenta antes de repartir: la asumen el dueño y el motorista, en proporción a su parte. |
| 6 | ¿El «funcionario» es el vendedor? ¿Su comisión? | No. El tiempo lo controla la planillera, con pago fijo por duración (tabla en "Motor de liquidación"). |
| 7 | ¿Pago diario o semanal? | **Diario**, por transferencia, desde el 7-dic-2026. |
| 8 | ¿Facturación electrónica DIAN desde el inicio? | **No.** |

### Dudas de interpretación

Las respuestas al cuestionario dejaron estos puntos abiertos. El cliente respondió A–H e I–L el 7-dic-2026. Mientras un punto no se aclare, mantener el cálculo parametrizable y no inventar la regla. Dejar la respuesta debajo de cada punto cuando se tenga.

**A. ¿Hay otros bloques de tarifa además de 15 y 60 minutos (por ejemplo 30 o 45)?** ¿Cómo se cobra un servicio de 90 minutos: 60 + 15 + 15, o 60 + 30 minutos adicionales a $8.000?
- Respuesta (7-dic-2026): no. Solo se ofrecen los dos bloques fijos; después, cada minuto vale $8.000. El único descuento es el de 60 minutos a $400.000; todo otro minuto vale $8.000. (90 min = 400.000 + 30 × 8.000 = $640.000.)

**B. ¿El 10 % de mantenimiento se le descuenta al motorista de su pago?** Es decir, en el ejemplo, ¿el motorista recibe $46.000 o $41.400? ¿A quién va ese 10 %?
- Respuesta (7-dic-2026, corregida): el 10 % lo asumen los motoristas: se les descuenta del pago total del motorista (20 %). Se acumula día a día como un rubro independiente, para pagar después el mantenimiento de las motos. (El motorista recibe $41.400; el dueño, $184.000.) Una primera respuesta lo descontaba al ingreso del dueño; quedó sin efecto.

**C. ¿El pago de la planillera es por servicio o por moto en el día?** La tabla va de 1 a 240 minutos, lo que sugiere el tiempo total de la moto en la jornada, pero el ejemplo lo aplica a una sola salida de 60 minutos. ¿Cómo se cuenta una hora siguiente incompleta?
- Respuesta (7-dic-2026): se le paga por moto al final de la jornada. (La hora incompleta no se respondió: pasa a J.)
- **Reemplazada (30-dic-2026):** se le paga por el total de minutos del día, sumando todas las motos, y cada moto asume su parte según sus minutos.

**D. ¿Qué es la «Diferencia gasolina» del resumen final y cómo se calcula?** La respuesta 5 explica quién asume la gasolina, pero no la diferencia (¿compra frente a consumo?).
- Respuesta (7-dic-2026): el galón se factura a las motos a $17.500 todos los días, de manera fija («Costo gasolina»). Como el precio real cambia cada día, al final se resta el valor real pagado: diferencia = precio fijo ($17.500) − precio real del día. Es un ingreso de la empresa y se va acumulando.

**E. ¿Existe el rol de vendedor y cobra comisión?** ¿Qué es entonces la tabla «Funcionario / Comisión / Ahorro / Firma» de la planilla: el pago de cada motorista?
- Respuesta (7-dic-2026): funcionario = los motoristas; comisión = el pago del motorista (20 %); ahorro = el aporte voluntario diario; firma = la de cada motorista.

**F. ¿Los costos (gasolina, playa, planillera, almuerzo) se asignan por salida o por moto en el día?** El ejemplo es por salida, pero la planilla liquida por moto en el día.
- Respuesta (7-dic-2026): los costos se cargan de manera individual a cada moto.

**G. ¿El dinero del dron entra a la caja de la empresa o lo cobra el operador directamente?**
- Respuesta (7-dic-2026): sí, entra a la caja.

**H. Si los costos superan el neto (base de cálculo negativa), ¿quién asume la pérdida?**
- Respuesta (7-dic-2026): la asume el ingreso del dueño.

Dudas que dejaron abiertas las respuestas A–H (respondidas el 7-dic-2026):

**I. Un servicio de 120 minutos o más, ¿se cobra como el bloque de 60 más minutos a $8.000 ($880.000) o como dos bloques de 60 ($800.000)?**
- Respuesta (7-dic-2026): opción B. Cada 60 minutos completos se cobran como otro bloque de $400.000 y los minutos que sobran, a $8.000 (120 min = $800.000). El exceso al regresar sigue a $8.000 el minuto. Parámetro `tarifa.repite_bloque_60 = true`.

**J. Planillera: ¿cómo se cuenta una hora siguiente incompleta (por ejemplo, 250 minutos)? ¿Se cuentan los minutos cobrados o los minutos reales en el agua?**
- Respuesta (7-dic-2026): la hora incompleta cuenta como completa (250 min = $65.000) y se cuentan los minutos cobrados, es decir, contratados más exceso cobrado. Coincide con lo que ya estaba programado.
- **Reemplazada en parte (30-dic-2026):** la hora incompleta se paga por la fracción (270 min del día = $57.500). Se siguen contando los minutos cobrados.

**K. El fondo de mantenimiento, ¿se lleva por moto (cada moto usa lo que se descontó a sus motoristas) o es una bolsa común de la flota?**
- Respuesta (7-dic-2026): bolsa común para todas las motos. Si el fondo no alcanza para reparar una moto, la diferencia la asume el ingreso del dueño.

**L. El ahorro voluntario, ¿lo recibe la empresa (se descuenta de la transferencia del motorista y lo guarda) o solo se anota lo que cada motorista consigna por su cuenta?**
- Respuesta (7-dic-2026): la empresa lo retiene: lo descuenta de la transferencia y lo guarda a nombre del motorista. Se entrega en cualquier momento, cuando el motorista lo solicite, con mínimo un día de anticipación. Parámetro `motorista.retiene_ahorro = true`.

En el SRS estos puntos son P-A a P-L (sección 2.8).

Detalles que siguen abiertos:

- **Cobro al dueño del faltante del fondo** (respuesta K): cuándo y cómo se le descuenta (en su liquidación del día de la reparación u otro modo) y si «el dueño» es siempre el de la moto reparada. Los usos del fondo son del módulo de mantenimiento, fuera del alcance de las 3 semanas, así que no bloquea la construcción.

Interpretación propia, a confirmar con el cliente: el ahorro del día no puede superar el pago neto del motorista, porque se descuenta de su transferencia.

Al resolver un punto: anotar la respuesta y actualizar "Motor de liquidación", la sección 2.8 y las reglas RN del SRS, y el modelo de datos si cambia alguna regla.

## Convenciones de trabajo

- Responder y documentar en español.
- Las cifras de las pantallas de ejemplo (ventas del día, etc.) son ilustrativas, no datos reales.
- No inventar reglas de negocio: cuando falte un dato, marcarlo como pendiente de confirmar con el cliente.
