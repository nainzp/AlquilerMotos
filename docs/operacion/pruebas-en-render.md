# Ambiente de pruebas en Render, Neon y R2

Solo para probar y mostrar, **con datos ficticios**. No sirve para la operación diaria: el plan gratuito se
duerme tras 15 minutos sin tráfico, no garantiza disponibilidad y no tiene las copias del SRS 6.6.
Producción se despliega con `infra/docker-compose.prod.yml`.

## 1. Neon y R2

- Neon: base nueva y vacía, PostgreSQL 16 o superior, región del este de EE. UU. Copie la conexión
  **directa** del propietario («Connection pooling» desactivado).
- R2: *bucket* privado y un token «Object Read & Write» limitado a ese *bucket*.

## 2. Datos de conexión

Cree `.env.produccion` en la raíz (git lo ignora):

```
DATABASE_URL_MIGRACIONES=cadena directa de Neon
S3_ENDPOINT=https://<id-de-cuenta>.r2.cloudflarestorage.com
S3_BUCKET=malibu-pruebas
S3_ACCESO=
S3_SECRETO=
```

## 3. Preparar la base

```powershell
pnpm --filter @malibu/db preparar:pruebas
```

Genera las claves que faltan, aplica las migraciones y carga los datos ficticios. Deja:

- `.env.render`: variables para Render.
- `.env.credenciales-pruebas`: usuarios de prueba y sus contraseñas (`admin` es el administrador).

Repetirlo cambia las contraseñas de los usuarios.

## 4. Render

1. **New → Blueprint** y elija el repositorio. Render lee `render.yaml`.
2. Cargue los valores de `.env.render` en las variables del servicio.
3. Despliegue (**Manual Deploy**; el despliegue automático está apagado).

La región de `render.yaml` es `ohio` (la de la base de Neon, `us-east-2`); si la base cambia de región,
ajústela antes de crear el servicio.

## 5. CORS de R2

En el *bucket*, **Settings → CORS policy**, con la dirección real del servicio:

```json
[
  {
    "AllowedOrigins": ["https://malibu-pruebas.onrender.com"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

## 6. Comprobar

- `https://<servicio>.onrender.com/api/v1/salud` responde bien.
- Ingresar como `admin`.
- Registrar una novedad con foto (prueba R2 y CORS).
- Abrir el PDF de un contrato (prueba Chromium con 512 MB de memoria).

No configure un monitor que mantenga despierto el servicio: la base de Neon tampoco se suspendería y se
gastarían las horas de cómputo del mes antes de terminarlo.
