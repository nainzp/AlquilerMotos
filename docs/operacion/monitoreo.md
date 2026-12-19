# Monitoreo y alertas

Cómo se vigila el sistema en producción (RNF-05 y RNF-19, tarea T174). Lo que falta definir con el cliente
o en el despliegue está al final.

## Qué expone la API

| Fuente | Qué da | Acceso |
|---|---|---|
| `GET /api/v1/salud` | `{"estado":"ok","base":"ok"}` o 503 si la base no responde | Público, sin datos sensibles |
| `GET /api/v1/metricas` | Métricas de Prometheus: latencia por método, ruta y código (`malibu_http_peticiones_duracion_segundos`), errores 5xx (`malibu_http_peticiones_errores_total`) y las del proceso de Node (`malibu_process_*`, `malibu_nodejs_*`) | `Authorization: Bearer <METRICAS_TOKEN>`; sin la variable, 404 |
| Registros (logs) | JSON por línea con identificador de petición, sin contraseñas ni tokens (pino) | `docker compose logs api` en el servidor |

La ruta de las métricas es la plantilla (`/api/v1/servicios/:id`), nunca la URL real, así que no se crean
series por cada identificador. Las peticiones a rutas que no existen se agrupan en `ruta="sin_ruta"`.

`METRICAS_TOKEN` se genera en el servidor (por ejemplo `openssl rand -hex 32`), va en el `.env` y en la
configuración del recolector, y nunca en el repositorio.

## Recolector y alertas

Prometheus y Alertmanager corren en el mismo servidor, en contenedores con unos 200 MB de memoria entre los
dos, y leen la API por la red interna de Docker (no por Internet). Configuración mínima:

```yaml
# prometheus.yml
scrape_configs:
  - job_name: malibu-api
    scrape_interval: 30s
    metrics_path: /api/v1/metricas
    authorization: { credentials_file: /etc/prometheus/metricas_token }
    static_configs: [{ targets: ['api:3000'] }]
  - job_name: copias              # node_exporter con el colector de archivos de texto
    static_configs: [{ targets: ['node-exporter:9100'] }]
rule_files: [/etc/prometheus/alertas.yml]
```

```yaml
# alertas.yml (RNF-19)
groups:
  - name: malibu
    rules:
      - alert: ErroresApiAltos            # errores de API > 2 % en 5 minutos
        expr: |
          sum(rate(malibu_http_peticiones_errores_total[5m]))
            / sum(rate(malibu_http_peticiones_duracion_segundos_count[5m])) > 0.02
        for: 1m
      - alert: ApiCaida                   # caída: Prometheus no puede leer la API
        expr: up{job="malibu-api"} == 0
        for: 2m
      - alert: LatenciaAlta               # aviso temprano frente a RNF-01 (p95 de 500 ms)
        expr: |
          histogram_quantile(0.95, sum by (le) (rate(malibu_http_peticiones_duracion_segundos_bucket[10m]))) > 0.5
        for: 10m
      - alert: CopiaFallida               # SRS 6.6: copia fallida o sin ejecutar en 26 horas
        expr: time() - malibu_copia_ultima_exitosa_segundos > 26 * 3600
```

Alertmanager envía las alertas por correo al administrador técnico (pendiente D-5). Una alerta se repite cada
4 horas mientras siga activa, y avisa también cuando se resuelve.

**Copias.** El guion de copia del servidor (SRS 6.6: `pg_dump -Fc` a las 23:30, cifrado y enviado a otro
proveedor) escribe al terminar bien la hora en un archivo que lee node_exporter:

```sh
echo "malibu_copia_ultima_exitosa_segundos $(date +%s)" > /var/lib/node_exporter/copias.prom
```

Si la copia falla, el archivo no cambia y a las 26 horas salta `CopiaFallida`. El guion de copia se arma en el
despliegue.

## Monitor externo de disponibilidad (RNF-05)

La meta es 99,5 % mensual entre las 06:00 y las 20:00, hora de Colombia: unos 21 minutos de caída al mes como
máximo en ese horario. El monitor debe estar fuera del servidor, para que avise también si se cae el equipo
entero.

| Ajuste | Valor |
|---|---|
| Comprobación | `GET https://<dominio>/api/v1/salud`, esperar 200 y el texto `"estado":"ok"` |
| Frecuencia | Cada minuto |
| Horario | 06:00 a 20:00, zona `America/Bogota` (fuera de ese horario, en pausa o sin alertas) |
| Alerta | Después de 2 fallas seguidas, por correo y, si el servicio lo permite, por WhatsApp o SMS |
| Informe | Disponibilidad mensual dentro del horario, para comparar con el 99,5 % |

Varios servicios gratuitos revisan solo cada 5 minutos; para revisar cada minuto suele hacer falta un plan pago
(ver `docs/Despliegue y pendientes.md`).

## Mantenimientos programados

1. Se hacen fuera del horario de 06:00 a 20:00 (de preferencia después de las 21:00, tras el cierre del día).
2. Se avisan con 24 horas al administrador del negocio, que informa al equipo de playa y a la oficina: qué se
   hace, a qué hora y cuánto dura.
3. En el monitor externo se programa la ventana de mantenimiento, para que no cuente como caída ni mande
   alertas.
4. Antes de empezar se confirma que la copia del día terminó bien. Al terminar se revisa `GET /salud` y que la
   aplicación abra en un celular de playa.

Si hay que intervenir en horario de operación por una falla, la playa sigue trabajando sin conexión y
sincroniza al volver el servicio (historia 6).

## Pendiente

- Correo que recibe las alertas (D-5 en `docs/Despliegue y pendientes.md`).
- Servicio del monitor externo y si se paga el plan de revisión cada minuto.
- Guion de copia y node_exporter en el servidor (despliegue).
