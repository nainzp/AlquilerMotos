# Guía de pruebas manuales (entorno de desarrollo)

Paso a paso para probar el sistema completo con cada usuario, como si fuera un día de trabajo en la playa. Está pensada para hacerla en tu equipo con `pnpm dev` (web en http://localhost:5173 y API en el 3001) y la base de desarrollo.

> Las pruebas cambian la base de desarrollo: al final la jornada de hoy queda cerrada. Si quieres poder volver atrás, saca una copia antes de empezar (paso 0.4).

## 0. Antes de empezar

### 0.1 Qué debe estar corriendo

| Pieza | Cómo saber que está bien |
|---|---|
| Base de datos (Docker, puerto 5433) | `docker ps` muestra `malibu-sky-postgres-1` en «Up» |
| Almacenamiento de fotos y PDF (Docker, puerto 9000) | `docker ps` muestra `malibu-sky-seaweedfs-1` en «Up» |
| API (puerto 3001) | http://localhost:3001/api/v1/salud responde |
| Web (puerto 5173) | http://localhost:5173 muestra la pantalla de ingreso |
| Navegador para los PDF | Chrome o Edge instalados (ya lo están en este equipo) |

Si los contenedores están apagados (pasa al reiniciar el equipo):

```powershell
docker compose --env-file .env -f infra/docker-compose.yml up -d postgres seaweedfs
```

### 0.2 Usuarios de prueba

Las contraseñas están en `db/semillas/dev/credenciales.local.txt` (no está en git). No las copies en documentos ni chats.

| Usuario | Rol | Dónde trabaja | Qué prueba |
|---|---|---|---|
| `admin` | Administrador | Oficina y playa | Todo: configuración, usuarios, aprobar el cierre, anular, reabrir |
| `secretaria` | Secretaria / caja | Oficina | Cobros, caja, conciliación, transferencias, reportes |
| `jefe.playa` | Jefe de playa | Playa y oficina | Abrir el día, operar, aprobar tanqueos, firmar la revisión |
| `planillera` | Planillera | Playa | Salidas, llegadas, cronómetro, tanqueos, gastos |
| `motorista.uno` y `motorista.dos` | Motoristas | Playa | Ver sus servicios, ahorro y firma de su día |
| `vendedor` | Vendedor | Playa | Vender y cobrar sus ventas |
| `dueno.uno` | Dueño | Consulta | Ver sus motos (ESCORPION II y MELISSA I) y su liquidación |

Flota: ESCORPION II, MELISSA I (de `dueno.uno`), MISS NATALY II (Dueña Ficticia Dos), DEREK y CELI (Dueño Ficticio Tres).

### 0.3 Cómo tener varios usuarios abiertos a la vez

La sesión se guarda por navegador, así que **dos pestañas del mismo navegador son el mismo usuario**. Para tener varios a la vez usa ventanas separadas:

| Ventana | Usuario sugerido |
|---|---|
| Chrome normal | `admin` (oficina) |
| Chrome incógnito (Ctrl+Mayús+N) | `jefe.playa` (playa) |
| Edge normal | `secretaria` (oficina) |
| Edge InPrivate (Ctrl+Mayús+N) | `planillera`, `vendedor` o un motorista (playa) |

Para que la playa se vea como en un celular: F12 → botón de dispositivo (Ctrl+Mayús+M) → elige un teléfono, por ejemplo «iPhone 12 Pro».

### 0.4 Copia de la base antes de probar (opcional)

Crea la copia dentro del contenedor y luego la trae a la carpeta del proyecto (los archivos `*.dump` no deben ir a git):

```powershell
docker exec malibu-sky-postgres-1 sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/antes-pruebas.dump'
```

```powershell
docker cp malibu-sky-postgres-1:/tmp/antes-pruebas.dump .\antes-pruebas.dump
```

Para restaurarla, pídeselo a Claude o usa `pg_restore --clean` con ese archivo.

### 0.5 PIN de los usuarios de playa

Ningún usuario tiene PIN todavía. El PIN (6 dígitos, no vale 123456 ni 111111) sirve para desbloquear el celular, cambiar de usuario en un celular compartido y firmar. El administrador no tiene PIN: usa su contraseña.

Para cada usuario de playa (`jefe.playa`, `planillera`, `motorista.uno`, `motorista.dos`, `vendedor`):

1. Entra en http://localhost:5173 con su usuario y contraseña.
2. Abajo, toca **Más** → **Cambiar PIN**.
3. Escribe la contraseña, el PIN nuevo y la confirmación, y guarda.

Anota los PIN que pongas solo para ti.

---

## 1. Administrador: preparar el sistema (oficina)

Entra como `admin` en http://localhost:5173/admin.

**1.1 Empresa y marca** (Administración → Empresa y marca)
1. Cambia el nombre comercial (por ejemplo, «Malibú Sky Pruebas») y guarda.
2. Sube un logo (PNG, JPEG o WebP).
3. Comprueba: el menú de la izquierda y el título de la pestaña cambian al momento; al cerrar sesión, la pantalla de ingreso muestra el nombre y el logo nuevos.
4. Vuelve a dejar «Malibú Sky» si quieres.

**1.2 Configuración** (Administración → Configuración)
1. Revisa las tarifas (15 min = $120.000, 60 min = $400.000, minuto = $8.000) y los porcentajes (20 % empresa, 20 % motorista, 10 % mantenimiento).
2. Prueba a programar un cambio con fecha de mañana (por ejemplo, el minuto a $8.500). Comprueba que hoy sigue valiendo $8.000. Luego elimina o deja el cambio programado, como prefieras.

**1.3 Catálogos** (Flota, Dueños, Personal)
1. Abre cada moto y cada dueño: los datos se ven completos.
2. Crea una moto de prueba y desactívala después. Una moto inactiva no debe aparecer al abrir el día.

**1.4 Usuarios** (Administración → Usuarios)
1. Crea un usuario nuevo, por ejemplo un vendedor «vendedor.prueba».
2. Entra con él en otra ventana: el sistema le pide cambiar la contraseña antes de seguir.
3. Desactívalo al final.

**1.5 Contrato y recargo** (Administración → Contrato)
1. Lee el texto que firmará el cliente. El aviso amarillo dice que falta el valor de una multa: escríbelo y guarda. Rige para los contratos nuevos.
2. En **Tarifas y parámetros → Catálogos**, Datáfono trae un recargo del 8 %.

**1.6 Lo que el administrador no debe poder hacer**: nada en particular; es el único que ve **Usuarios** y **Auditoría**.

---

## 2. Jefe de playa: abrir el día (playa)

Entra como `jefe.playa` en la ventana de incógnito, con vista de celular. Entra directo a la playa.

1. Toca **Abrir jornada**.
2. Para cada moto escribe la gasolina inicial y el **horómetro** (por ejemplo `811,9`) y toma o elige la **foto** (cualquier imagen). Sin los dos no deja seguir.
3. Marca los motoristas que trabajan hoy (`motorista.uno` y `motorista.dos`) y elige la planillera (`planillera`).
4. Confirma. Comprueba que aparece **Playa hoy** con las cinco motos «Disponible».
5. En la oficina del `admin`, **Tablero** y **Operación en vivo** ya muestran la jornada abierta.

Sin jornada abierta no se puede vender: si otro usuario entra antes, ve «No hay jornada abierta hoy».

---

## 3. Operación del día (playa)

Usa este ejemplo para poder comprobar las cifras al final. **Haz solo una venta en ESCORPION II**, para que sus números coincidan con los del paso 6.

### 3.1 Venta y cobro con el vendedor

Entra como `vendedor` (Edge InPrivate, vista de celular).

1. **Nuevo alquiler** (no pide moto) → bloque **60 minutos**, sin minutos adicionales → **Continuar al contrato**. Llena los datos con información inventada, marca dron **No** e instrucciones **Sí**, y firma en el recuadro con el ratón (o el dedo). El aviso de privacidad muestra la razón social del paso 1.1.
2. Toca **Guardar y cobrar**. Si falta algo, el botón dice qué. El total es **$400.000**. Con **Dejar en la fila** queda como reserva, sin cobrar.
3. Marca **Combinar formas de pago**, elige Efectivo y Nequi, y escribe **$250.000 en efectivo**: Nequi toma los **$150.000** que faltan. Si la suma no da el total, el botón no se activa y dice cuánto falta. Al confirmar, el servicio pasa a «Pagado».
4. Comprueba en la oficina del `admin` (Operación en vivo) que la tarjeta cambia en unos dos segundos, sin recargar.

Haz una segunda venta de **15 minutos** ($120.000), con un acompañante menor de edad en el contrato (puede ir sin firma). En el cobro elige **Datáfono** para ver el recargo: el total pasa a **$129.600**. Cámbialo a efectivo y cobra $120.000.

El vendedor solo ve sus propias ventas (en **Mi día → Mis ventas**).

### 3.2 Salida, llegada y alertas con la planillera

Entra como `planillera`.

1. En **Playa hoy**, en la **Fila de espera**, toca **Dar salida** en la primera venta, elige **ESCORPION II** y confirma. Arranca el cronómetro.
2. Haz lo mismo con la segunda en **MELISSA I**. Como va un menor, pide el motorista que lo acompaña.
3. Para no esperar 15 minutos reales: entra como `jefe.playa`, abre el servicio de MELISSA I y usa **Corregir horas** para poner la salida 14 minutos antes. A los 3 minutos del final la tarjeta se pone ámbar (alerta), y al pasarse del tiempo, en rojo.
4. Marca la **llegada** de MELISSA I con unos minutos de exceso. El sistema cobra el exceso a $8.000 el minuto y deja un **saldo pendiente**. Cóbralo (efectivo) desde el detalle del servicio.
5. Marca la llegada de ESCORPION II sin exceso (corrige la hora de salida a 60 minutos antes si no quieres esperar).

**Reserva y turno** (como `jefe.playa`):

1. Con una moto en el agua, registra un alquiler y toca **Dejar en la fila**. Aparece con su turno y lo que debe.
2. Marca la llegada de la moto: el sistema propone el turno 1 en esa moto. Si debe, primero cobra; al confirmar, empieza a correr el tiempo.
3. Registra otra reserva, ábrela y usa **Retirar de la fila** con un motivo.
4. Abre un alquiler en el agua y toca **Cambiar acompañantes**. Después de la llegada, el botón ya no aparece.
5. En **Servicios** revisa la hora de salida y de llegada, el dron y el tiempo de uso de cada moto.
6. En **Más → Probar el sonido de la alerta**, con el volumen al máximo. Los minutos de la primera alerta y de la repetición se cambian en **Configuración** y rigen desde la siguiente jornada.

**Cambio de moto y exceso sin cobro** (como `jefe.playa`; hazlo con otra venta de 15 minutos, en una moto distinta de ESCORPION II):

1. Con el alquiler en el agua, ábrelo y toca **Cambiar la moto**. Elige la nueva y la razón (**FALLA MECÁNICA** propone dejar la que vuelve en mantenimiento); la anotación es opcional. El tiempo sigue corriendo.
2. Usa **Corregir horas** para atrasar la salida 25 minutos y marca la llegada: queda un exceso por cobrar.
3. Toca **No cobrar el exceso** y escribe la nota. El saldo queda en $0 y la nota se ve en el detalle. Ya no aparece **Cambiar la moto**.
4. Las razones se editan en la oficina, en **Configuración → Catálogos**.

**Más tiempo y contrato cerrado** (como `jefe.playa`, con una venta de 15 minutos en CELI cobrada con **Datáfono** y en el agua):

1. Abre el servicio y toca **Ampliar tiempo** → **+15 min**. Queda en 30 minutos, con saldo de $120.000. Cóbralo.
2. **Contrato (PDF)** muestra 15 minutos iniciales y el tiempo total en blanco.
3. Marca la llegada. Ahora **Contrato cerrado (PDF)** trae la hora de llegada y el tiempo total.
4. Al cerrar el día, Caja espera en Datáfono el valor más el 8 %. En Liquidaciones, la venta de CELI no incluye ese 8 %.

### 3.3 Tanqueo, gastos y novedades

Como `planillera`, toca **Registrar**:

1. **Tanqueo**: ESCORPION II, **2 galones**, con foto del recibo (cualquier imagen). Queda «por aprobar».
2. Los almuerzos ya no se anotan: se calculan solos ($15.000 por cada motorista del día, uno por cada moto que salió).
3. **Gasto**: ESCORPION II, «Otros gastos de playa», **$10.000**.
4. **Novedad**: MELISSA I, «Daño», con una o dos fotos y una descripción corta.

Como `jefe.playa`, en **Más → Ir a la oficina → Gasolina**: aprueba el tanqueo. Un tanqueo sin aprobar no entra en la liquidación (sale como advertencia).

### 3.4 Lo que ve cada motorista

Entra como `motorista.uno`:

1. **Mi día** muestra solo sus servicios y su pago del día (hazlo después de aprobar el tanqueo: si algo cambia su comisión después de firmar, la firma deja de valer y debe firmar otra vez).
2. Escribe un **ahorro voluntario** de **$10.000** y toca **Firmar mi día** con su PIN.
3. Comprueba que no puede ver los servicios de `motorista.dos` ni vender.

### 3.5 Celular compartido y bloqueo

En la ventana de la `planillera`:

1. Deja la pantalla quieta 5 minutos: se bloquea y pide el PIN. Recargar la página no lo quita.
2. En la pantalla de bloqueo toca **Cambiar de usuario** y entra con el usuario y PIN de `motorista.dos`. El celular queda con ese usuario (el cambio queda en la auditoría).

### 3.6 Sin señal (versión rápida)

En la ventana de un usuario de playa (por ejemplo `jefe.playa`):

1. F12 → pestaña **Network** → cambia «No throttling» por **Offline**.
2. Haz una venta y un gasto. Aparecen con un ícono de pendiente.
3. Abre **Más → Sincronización**: muestra las operaciones en cola.
4. Vuelve a poner «No throttling». En segundos se envían solas y desaparece el ícono.

No recargues la página mientras está sin señal: en modo desarrollo no hay *service worker* y la página no cargaría (ver la sección 8).

---

## 4. Oficina durante el día (secretaria y administrador)

Entra como `secretaria` (Edge normal).

1. **Servicios**: lista del día con filtros; abre uno y mira sus cobros.
2. **Gastos y novedades**: aparecen los de la planillera con sus fotos.
3. **Dron**: registra un servicio de dron de **$300.000 en efectivo**. A la empresa le toca $60.000 (20 %) y al operador $240.000.
4. **Liquidaciones**: la liquidación preliminar se actualiza sola mientras la playa trabaja.
5. Comprueba que la secretaria **no** ve **Usuarios** ni **Auditoría**, y que **Empresa y marca** se ve sin poder editar.

Como `admin`:

1. **Gasolina**: escribe el **precio real del galón hoy**, por ejemplo **$16.500**. La diferencia de gasolina es 2 × ($17.500 − $16.500) = **$2.000** para la empresa.
2. **Anular**: haz una venta de prueba en DEREK y anúlala con motivo desde su detalle. Solo el administrador puede anular.
3. **Notificaciones**: la campana de arriba muestra los avisos de tiempos vencidos y novedades.

---

## 5. Cierre del día

Antes de cerrar, todas las motos deben estar en tierra, los servicios cobrados y la fila vacía. En **Playa hoy → Horómetros**, el jefe de playa anota el horómetro final de cada moto con su foto; el recorrido sale en **Cierre del día**.

1. **Secretaria** → **Cierre del día** → **Iniciar cierre**. Revisa «Bloqueantes» y «Advertencias».
2. **Secretaria** → **Caja**: escribe lo contado por cada medio de pago (efectivo, Nequi…). Si coincide con lo cobrado, la diferencia es $0.
   - Prueba el descuadre: escribe $5.000 menos en efectivo. El sistema no deja seguir hasta registrar una **novedad de descuadre** con responsable, que aprueba el administrador. Después corrige el valor o deja la novedad.
3. **Jefe de playa** (**Más → Ir a la oficina → Cierre del día**) → **Firmar revisión**.
4. **Secretaria** → **Firmar conciliación**.
5. **Administrador** → **Aprobar y cerrar**. La jornada queda cerrada y bloqueada, y se generan los PDF.

Si alguien firma y después se cambia un dato del día, la firma deja de valer y hay que volver a firmar.

### 5.1 Devolver dinero al cliente y resolver novedades desde el cierre

1. **Preparar**: cobra un alquiler con **10 minutos adicionales** ($200.000). Como `admin`, en **Servicios → Ver → Cambiar plan o moto**, deja los minutos adicionales en 0. El cliente queda con $80.000 a favor. Dale salida y llegada.
2. Como `admin`, reporta también una novedad de tipo «Otro» desde la playa (**Ir a la playa**, abajo en el menú).
3. En **Cierre del día**, pulsa **Resolver** en el saldo: abre ese alquiler. Pulsa **Registrar devolución**, elige por dónde salió el dinero, escribe por qué y guarda. Vuelves al cierre y el bloqueo ya no está; en **Caja**, el medio descuenta los $80.000.
4. Pulsa **Resolver** en la otra novedad: dice que la reportaste tú y que debe aprobarla el jefe de playa. Prueba **Enviarle un aviso**.
5. Como `jefe.playa`, en el celular: el aviso amarillo de **Playa hoy**, la campana o **Más → Por aprobar** llevan a la novedad. **Más → Ir a la oficina** abre la oficina.
6. Vuelve a la pantalla del administrador, pulsa **Aprobar aquí con su contraseña** y escribe el usuario y la contraseña del jefe: queda aprobada a su nombre y tu sesión sigue abierta.
7. Repite la devolución como `secretaria`: pide el usuario y la contraseña del administrador.

### 5.2 Comparar con la planilla de papel

Necesita una jornada abierta **después** de instalar estos cambios: las que ya estaban abiertas terminan con las reglas anteriores.

1. **Preparar** el día de la planilla del 27 de diciembre: tres motoristas en la lista y alquileres de 15 minutos: 4 en una moto, 5 en otra, 5 en otra y 1 en otra. Tanquea 3, 4, 4 y 1 galones y fija el precio real del galón en $16.230.
2. **Corregir la moto**: da salida a uno de los alquileres en la moto equivocada. Cuando vuelva, abre el alquiler (en la playa o en **Servicios → Ver**), pulsa **Corregir la moto**, elige la correcta y escribe el motivo.
3. En **Liquidaciones**, la planillera debe sumar $50.000 (225 minutos), en partes de $15.000 y $10.000, y los almuerzos $45.000, uno por moto en las tres primeras de la lista.
4. **Ajustar el reparto**: cambia lo que asume una moto. Mientras la suma no sea igual al total, dice cuánto falta o sobra y no guarda. Prueba también **Usar lo propuesto**.
5. En **Reportes**, descarga el **resumen diario**: los primeros cuadros son los de la planilla, en el mismo orden. Compara renglón por renglón.

---

## 6. Después del cierre

### 6.1 Comprobar las cifras de ESCORPION II

En **Liquidaciones**, la línea de ESCORPION II debe dar (con una sola venta de 60 min, 2 galones y playa $10.000). La tabla supone que ese día hay **un motorista** en la lista y **solo salió ESCORPION II**. Con las demás ventas de esta guía cambian dos costos, y con ellos la base: el almuerzo ($15.000 por motorista, uno por moto en el orden de la lista) y la planillera ($35.000 por todo el día hasta 180 minutos, en partes iguales de a $5.000 entre las motos que salieron):

| Concepto | Valor |
|---|---|
| Valor de venta | $400.000 |
| Empresa 20 % | $80.000 |
| Neto | $320.000 |
| Gasolina (2 × $17.500) | $35.000 |
| Otros gastos de playa | $10.000 |
| Planillera (hasta 180 min en el día) | $35.000 |
| Almuerzo | $15.000 |
| Base de cálculo | $225.000 |
| Motorista 20 % | $45.000 |
| Mantenimiento 10 % (al fondo) | $4.500 |
| Pago neto del motorista | $40.500 |
| Ingreso del dueño | $180.000 |

La comisión de todas las motos se junta y se divide en partes iguales entre los motoristas de la lista. A cada uno se le descuenta su 10 % de mantenimiento y su ahorro.

### 6.2 Transferencias y PDF

1. **Secretaria** → **Liquidaciones**: marca como transferidos el pago de un dueño y el de un motorista.
2. Descarga el **PDF del cierre** y el **PDF de un dueño**. Llevan el nombre y el logo de la empresa.

### 6.3 Reportes y enlace para el dueño

1. **Reportes**: descarga el resumen diario en PDF y en Excel, y un reporte por rango (por ejemplo, el mes).
2. **Liquidaciones** → en la línea de un dueño, genera el **enlace de 7 días** de `Dueño Ficticio Uno` para WhatsApp. Ábrelo en otra ventana: se ve sin iniciar sesión. El sistema solo prepara el mensaje; quien lo envía es la persona.

### 6.4 Reabrir (corrección después del cierre)

1. **Administrador** → **Cierre del día** (de la fecha de hoy) → **Reabrir jornada**, con motivo y su contraseña.
2. Corrige algo (por ejemplo, el tanqueo de 2 a 1 galón; para eso devuelve la jornada a operación).
3. Vuelve a firmar (también el motorista, porque su firma quedó sin efecto) y aprobar. Queda la **versión 2** de la liquidación con las diferencias frente a la 1, y la 1 se sigue pudiendo consultar.

### 6.5 Auditoría

**Administrador** → **Auditoría**: aparecen los cambios del día (quién, qué y cuándo), incluidos el cambio de empresa, la anulación, la reapertura y el cambio de usuario en el celular.

---

## 7. Dueño: consulta

Entra como `dueno.uno`.

1. **Mis motos**: solo aparecen ESCORPION II y MELISSA I.
2. Abre la liquidación del día: coincide con la del paso 6.1.
3. Comprueba que no puede ver las motos de otros dueños ni entrar en `/admin` o `/playa` (lo devuelve a su pantalla).

---

## 8. Lo que no se ve en `pnpm dev` y cómo probarlo

En modo desarrollo el *service worker* está apagado a propósito. Por eso estas cuatro cosas no funcionan en http://localhost:5173 con `pnpm dev`:

- Recargar o abrir la aplicación **sin señal**.
- Los **avisos push** con la aplicación cerrada (las claves VAPID ya están en el `.env`, pero sin *service worker* la suscripción no termina).
- El aviso de **versión nueva** de la aplicación.
- **Instalar** la aplicación como PWA.

Para probarlas, sirve la web compilada en el mismo puerto 5173. Primero detén `pnpm dev` (Ctrl+C en su terminal). Luego, cada uno en su propia terminal:

```powershell
pnpm --filter @malibu/api dev
```

```powershell
pnpm --filter @malibu/web build
```

```powershell
pnpm --filter @malibu/web exec vite preview --port 5173 --strictPort
```

Tiene que ser el 5173 porque es el origen que la API acepta (`ORIGEN_APP`). Al terminar, detén los dos y vuelve a `pnpm dev`.

En esa versión:
1. **Sin señal completo**: entra como `planillera`, pon la red en **Offline**, recarga: la app abre igual. Vende, marca salidas, registra un tanqueo con foto. Vuelve la red y todo se sincroniza sin duplicar.
2. **Push**: como `jefe.playa` o `planillera`, **Más → Recibir avisos aunque la app esté cerrada** y acepta el permiso del navegador. Cierra la pestaña, deja vencer un tiempo (o corrige la hora) y debe llegar el aviso de Windows.
3. **Instalar**: en la barra de direcciones aparece el ícono de instalar.

### Probar en un celular de verdad

No funciona todavía con `http://` y la IP del equipo. El navegador exige HTTPS para el cifrado de la cola sin señal, el *service worker* y los avisos. Se prueba en el celular cuando esté publicado con HTTPS (T176, despliegue).

## 9. Pruebas automáticas que complementan esta guía

No tocan tu base de desarrollo: levantan su propio entorno desechable con Docker.

| Qué | Comando | Duración aproximada |
|---|---|---|
| Lint, tipos y las 780 pruebas | `pnpm verificar` | 3 a 5 min |
| Las 18 pruebas de punta a punta (flujos A, B y C, contrato, sin señal, bloqueo, reportes…) | `pnpm e2e:local` | 10 a 15 min |
| Carga con 20 usuarios (y con 5 años de datos) | `pnpm carga:local` y `pnpm carga:local --volumen` | 5 a 10 min cada una |
| Rendimiento de la pantalla de playa | `pnpm lighthouse:local` | 3 a 5 min |

Las métricas de Prometheus (`GET /api/v1/metricas`) solo responden si pones `METRICAS_TOKEN` en el `.env`.

## 10. Lista de chequeo rápida

- [ ] Empresa y marca: nombre, logo, título y pantalla de ingreso
- [ ] Configuración con vigencia
- [ ] Usuario nuevo con cambio de contraseña obligatorio
- [ ] PIN de los cinco usuarios de playa
- [ ] Abrir jornada
- [ ] Contrato: texto, firma, acompañante, PDF en curso y cerrado
- [ ] Ampliar tiempo y recargo del datáfono
- [ ] Venta con cobro mixto y tiempo real en la oficina
- [ ] Salida con elección de moto, alerta, exceso y saldo
- [ ] Reserva en la fila, turno al llegar una moto y retiro
- [ ] Cambiar acompañantes, menor con motorista y dron con el alquiler
- [ ] Horómetro con foto al abrir y al cerrar
- [ ] Tanqueo con foto y aprobación, gastos, novedad con fotos
- [ ] Mi día del motorista: ahorro y firma
- [ ] Bloqueo por inactividad y cambio de usuario
- [ ] Sin señal (rápido) y sincronización
- [ ] Dron, precio real de la gasolina y anulación
- [ ] Devolución al cliente, aviso y aprobación con la contraseña de otro (paso 5.1)
- [ ] Corregir la moto, ajustar el reparto y comparar con la planilla (paso 5.2)
- [ ] Cierre: arqueo, descuadre, tres firmas y aprobación
- [ ] Cifras de ESCORPION II (paso 6.1)
- [ ] Transferencias, PDF, reportes y enlace del dueño
- [ ] Reapertura con versión 2
- [ ] Auditoría
- [ ] Consulta del dueño
- [ ] Versión compilada: sin señal con recarga, push e instalación
