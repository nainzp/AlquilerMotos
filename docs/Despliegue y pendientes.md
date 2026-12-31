# Despliegue y pendientes · Sistema de alquiler de motos acuáticas (Malibú Sky)

19-dic-2026. Lo que falta resolver y lo que se necesita para publicar la aplicación (fase 10). Los precios
se consultaron ese día en fuentes de terceros: confirmarlos en la página de cada proveedor antes de
contratar.

## 1. Preguntas pendientes

### Para el cliente

| # | Pregunta | Bloquea |
|---|---|---|
| C-1 | ¿Cuándo entrega los datos reales: logos, motos, dueños (con celular), personal y tarifas? | Carga inicial, guías y piloto |
| C-2 | Razón social, NIT y contacto para solicitudes de datos personales (aviso de privacidad de la Ley 1581 de 2012). | Aviso de privacidad (T175) |
| C-3 | Fecha del día piloto, con el sistema y la planilla de papel en paralelo, y la planilla de ese día para comparar. | Piloto (T181) |
| C-4 | Tres personas reales para la prueba de usabilidad (vender y cobrar en ≤ 20 s). | Piloto (T181) |
| C-5 | ¿A quién se avisa de los mantenimientos (24 h antes) y por qué medio? | Operación |
| C-6 | ¿Confirma que el ahorro del día no puede superar el pago neto del motorista? (interpretación propia). | No |
| C-7 | Si el fondo de mantenimiento no alcanza: ¿cuándo y cómo se descuenta al dueño de la moto reparada? | No (fuera del alcance) |
| C-8 | Revisar las decisiones de las fases 5 a 9 anotadas en `CLAUDE.md` (por ejemplo, los tanqueos sin aprobar cuentan en el resumen de gasolina, pero no en la liquidación). | No |
| C-9 | Contrato: valor de la multa por volcar la moto (en la foto está tachado) y si el texto lo revisó un abogado. El texto se cambia en Administración → Contrato. | Uso real del contrato |
| C-10 | Contrato: ¿el nombre es «Malibú Sky» o «Malibú Ski», y «Playa Blanca» es la sede o parte del nombre? El papel trae las dos formas. | Texto y logo |
| C-11 | Contrato: ¿la numeración empieza en 1 o sigue la del papel (va por el 2471)? | Uso real del contrato |
| C-12 | Datáfono: ¿el 8 % queda para pagar la comisión del banco? Hoy no entra en el reparto: ni empresa, ni dueño, ni motorista. ¿Se aplica también al dron? (hoy sí). | No |
| C-13 | La foto muestra la moto CHLOE, que no está en la flota de la planilla. ¿Se agrega y de quién es? | Carga inicial |
| C-14 | ¿Qué son «Acompañamiento» y «30 video», anotados a mano en el contrato? ¿Se cobran aparte? El sistema ya anota el motorista que acompaña a un menor (27-dic-2026), sin cobrarlo. | No |
| C-15 | Bolsa de comisiones: ¿quien trabaja medio día o llega tarde recibe la misma parte que los demás? Hoy sí: cuentan todos los de la lista del día. | No |
| C-16 | ¿Se puede sacar de la lista del día a un motorista que ya atendió un alquiler (por ejemplo, si se va)? Hoy no: sigue contando en el reparto. | No |
| C-17 | Almuerzos: ¿el valor por motorista es $15.000? ¿Cómo lo asumen las motos? (ver C-26) | Primera liquidación real |
| C-18 | Reservas: si el que sigue no está listo, ¿pierde el turno o lo conserva? Hoy lo conserva, y quien atiende puede dar la salida a otro. | No |
| C-19 | ¿El motorista que acompaña a un menor recibe algo adicional? Hoy no: solo queda anotado. | No |
| C-20 | Horómetro: si el recorrido no coincide con los minutos cobrados, ¿qué diferencia se acepta y qué se hace? Hoy solo se muestra. | No |
| C-21 | Exceso sin cobro: hoy lo deciden el jefe de playa y el administrador. ¿También la planillera o la secretaria? | No |
| C-22 | Cambio de moto: el tiempo contratado sigue corriendo mientras se hace el cambio. ¿Se le repone al cliente el tiempo perdido por la falla? Hoy se puede ampliar o no cobrar el exceso. | No |
| C-23 | Devoluciones al cliente: hoy el administrador las registra solo, sin segunda aprobación, y los demás necesitan su contraseña. ¿Está bien así, o por encima de cierto valor debe aprobar otra persona? | No |
| C-24 | Si el cliente pagó con datáfono y se le devuelve una parte, ¿se le devuelve también el 8 % de recargo de esa parte? Hoy no: se devuelve solo lo abonado al alquiler. | No |
| C-25 | Planillera: después de las tres primeras horas, ¿la media hora empezada se paga completa? Hoy sí: 225 minutos pagan $50.000, como en la planilla del 27 de diciembre. | Primera liquidación real |
| C-26 | Planillera y almuerzos: ¿se reparten entre las motos como en las dos planillas revisadas (partes de $5.000 y un almuerzo por moto, en el orden de la lista)? Con ese orden, las primeras motos asumen siempre un poco más. Hoy el sistema propone eso y la oficina lo puede cambiar antes del cierre. | Primera liquidación real |
| C-27 | En la planilla del 27 de diciembre, MISS NATALY II marcó 48 minutos en el horómetro y se cobraron 15. ¿Qué pasó con los otros 33? | No |
| C-28 | La moto de un alquiler terminado solo se corrige con la jornada abierta. Si el error se ve ya en el cierre, hay que devolver la jornada a operación. ¿Está bien así? | No |

### Para el desarrollador

| # | Decisión | Bloquea |
|---|---|---|
| D-1 | Proveedor y plan del servidor (sección 3; se recomienda Hostinger KVM 2), y a nombre de quién queda la cuenta (la propuesta incluye un año de hosting). | Publicación (T176) |
| D-2 | Dominio y quién administra su DNS. | Publicación (T176) |
| D-3 | Proveedor de almacenamiento externo para archivos y copias. | Copias (T177) |
| D-4 | Quién custodia la clave de cifrado de las copias (si se pierde, no se pueden restaurar). | Copias (T177) |
| D-5 | Correo que recibe las alertas de caída, errores y copias fallidas. | Monitoreo (T174) |
| D-6 | ¿Ambiente de pruebas publicado (por ejemplo `pruebas.dominio`) aparte de producción? | Seguridad y validación (T178, T180) |
| D-7 | ¿Integración continua en GitHub Actions con `pnpm verificar` en cada cambio? | No |

## 2. Especificaciones del servidor

### Servidor de producción

| Recurso | Mínimo | Recomendado | Por qué |
|---|---|---|---|
| CPU | 2 vCPU | 2 vCPU | API, PostgreSQL y Chromium para los PDF |
| RAM | 2 GB + 2 GB de *swap* | **4 GB** | PostgreSQL ≈ 1 GB, API ≈ 0,5 GB, Chromium ≈ 0,5 GB al imprimir |
| Disco | 40 GB SSD | 80 GB SSD, cifrado | Base de datos (≤ 5 GB en 5 años, RNF-07), imágenes de contenedores, registros |
| Arquitectura | x86-64 | x86-64 | ARM (arm64) debería funcionar, pero no está probado |
| Sistema | Ubuntu 24.04 LTS | Ubuntu 24.04 LTS | Con Docker Engine y Docker Compose |
| Red | IPv4 pública | IPv4 pública | Puertos 80 y 443 abiertos; 22 (SSH) solo con llave |
| Ubicación | Cualquiera | Este de EE. UU. | Menor latencia desde Colombia |
| Hora | NTP activo | `chrony` | Las horas de salida y llegada dependen del reloj del servidor (RNF-23) |

Corre en contenedores (RNF-25): Caddy (HTTPS automático, HSTS y cabeceras de seguridad), la API (Node 22 con
Chromium), la web compilada y PostgreSQL 16. La cola de trabajos vive dentro de PostgreSQL. Disponibilidad
exigida: 99,5 % entre las 06:00 y las 20:00 (RNF-05).

### Servicios externos

| Servicio | Requisito | Tamaño estimado |
|---|---|---|
| Dominio | Registros DNS tipo A hacia el servidor (producción y, si se usa, pruebas) | 1 dominio |
| Almacenamiento S3-compatible para archivos | *Bucket* privado con versionado y CORS limitado al dominio | 5 a 10 GB el primer año (fotos ≤ 1 MB, RNF-22) |
| Almacenamiento S3-compatible para copias | Otro proveedor u otra región (SRS 6.6) | < 10 GB con las retenciones del SRS |
| Monitor externo | Revisar `GET /salud` cada minuto de 06:00 a 20:00 | Varios planes gratuitos revisan solo cada 5 min |
| Correo | Para alertas, el certificado HTTPS y el contacto de los avisos *push* | 1 buzón |

### Copias de respaldo (SRS 6.6)

Copia completa diaria a las 23:30 (hora de Colombia), cifrada con AES-256, y registro continuo de cambios
(WAL), para no perder más de 15 minutos de datos ni tardar más de 4 horas en restaurar. Retención: 30 copias
diarias, 12 semanales, 12 mensuales y 14 días de WAL. Prueba de restauración mensual, con acta. Alerta si en
26 horas no hay copia.

### Variables y secretos

Se generan en el servidor y nunca se suben al repositorio: claves de la base de datos (`POSTGRES_PASSWORD`,
`CLAVE_APP_RUNTIME`, `CLAVE_APP_REPORTES`), `JWT_CLAVE` y `JWT_KID`, credenciales S3 (`S3_ENDPOINT`,
`S3_BUCKET`, `S3_ACCESO`, `S3_SECRETO`), `ORIGEN_APP` (el dominio con `https://`), claves VAPID nuevas y
`VAPID_CONTACTO`, y la clave de cifrado de las copias.

## 3. Opciones de servidor

### Gratuitas

Sirven para el ambiente de pruebas, no para producción: tienen límites que cambian sin aviso y no garantizan
la disponibilidad.

| Opción | Qué incluye | Limitaciones |
|---|---|---|
| Oracle Cloud Always Free | Hasta 2 OCPU ARM y 12 GB de RAM (antes 4 y 24; los redujo en junio de 2026) | Arquitectura ARM, poca capacidad disponible para crear instancias y registro difícil |
| Google Cloud Free Tier | 1 VM e2-micro sin fecha de fin, en regiones de EE. UU. | 1 GB de RAM: no alcanza para esta aplicación |
| AWS Free plan | Hasta USD 200 en créditos durante 6 meses | La cuenta se cierra a los 6 meses o al gastar los créditos |
| Cloudflare R2 / Backblaze B2 | 10 GB gratis de almacenamiento S3-compatible | Suficiente para el primer año de archivos o de copias |

### Pagas (2 vCPU y 4 GB de RAM o más)

| Proveedor | Plan | Precio aprox. al mes | Ubicación | Comentario |
|---|---|---|---|---|
| **Hostinger** | **KVM 2 (2 vCPU, 8 GB, 100 GB)** | **COP 28.900** pagando 24 meses (COP 693.600); renueva a COP 50.900 | EE. UU. (Boston) | **Recomendado.** Docker, cortafuegos y protección DDoS; copias semanales propias; dominio gratis el primer año |
| Hetzner | CX23 (40 GB) | € 5,5 a € 6 | Europa | El más barato; más latencia desde Colombia y a veces sin cupo |
| DigitalOcean | Basic 4 GB (80 GB) | USD 24 | Nueva York y otras | Simple; las copias de la máquina suman 30 % |
| AWS Lightsail | General Purpose 4 GB (80 GB) | USD 24 | EE. UU. Este | Mismo precio; transferencia extra a USD 0,09 por GB |

Almacenamiento pago, si se pasan los 10 GB gratis: Backblaze B2, unos USD 7 por TB al mes; Cloudflare R2,
unos USD 15 por TB al mes, sin costo de descarga.

**Recomendación:** producción en **Hostinger KVM 2** (≈ COP 347.000 al año con el plan de 24 meses), con
archivos en Cloudflare R2 y copias en Backblaze B2. Le sobra memoria para un ambiente de pruebas en el
mismo servidor; si no, pruebas en Oracle Cloud Always Free. El hosting de un año va incluido en el precio de
la propuesta (COP 1.850.000), así que el plan elegido cambia el margen del proyecto.

Antes de contratar Hostinger:

- El precio promocional exige pagar 24 meses por adelantado; preguntar el precio con un plazo de 12 meses.
- Preguntar a su soporte si el disco va cifrado (RNF-14).
- Sus copias semanales no cumplen el SRS 6.6: las copias diarias y el WAL van igual a un almacenamiento
  externo.
- No incluye almacenamiento S3 para las fotos: sigue haciendo falta R2 o B2.
- No usar el KVM 1: tiene 1 solo vCPU y los PDF y los ingresos se pondrían lentos en plena operación.

## Fuentes

- Hostinger: [planes VPS en Colombia](https://www.hostinger.com/co/vps-servidor-web), consultado el
  19-dic-2026
- Oracle: [InfoQ](https://www.infoq.com/news/2026/07/oracle-cloud-free-tier-limits/),
  [documentación de Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)
- Google Cloud: [primeros pasos con Compute Engine gratis](https://cloud.google.com/free/docs/compute-getting-started)
- Hetzner: [vpsfor.dev](https://vpsfor.dev/posts/hetzner-cx22-pricing-2026/),
  [eucloudcost.com](https://www.eucloudcost.com/providers/hetzner/)
- DigitalOcean: [infratally.com](https://infratally.com/articles/digitalocean-droplet-pricing-guide-2026/)
- AWS Lightsail: [stackrates.ai](https://stackrates.ai/hosting/aws-lightsail/)
- Almacenamiento: [tuskbackup.com](https://tuskbackup.com/blog/backblaze-b2-vs-wasabi-vs-cloudflare-r2),
  [shattered.io](https://shattered.io/backblaze-pricing-b2-vs-wasabi-r2-s3-gcs-2026/)
