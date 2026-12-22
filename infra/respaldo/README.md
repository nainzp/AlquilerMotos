# Respaldos y Recuperación ante Desastres · Malibú Sky (T177)

Scripts genéricos y parametrizados por variables de entorno para respaldar PostgreSQL sin depender de un proveedor específico de nube.

## Objetivos

- **RPO:** ≤ 24 horas con respaldo diario (`respaldar.sh`), o ≤ 5 minutos si se combina con archivado continuo WAL (WAL-G / pgBackRest).
- **RTO:** ≤ 60 minutos restaurando el último volcado cifrado con `restaurar.sh`.
- **Cifrado en tránsito y en reposo:** AES-256-CBC con derivación PBKDF2 (200.000 iteraciones) + verificación SHA-256.

## Programación diaria sugerida (`cron`)

Ejecutar a las **03:30 hora de Colombia (`America/Bogota`)**, después de la anonimización (02:15) y la limpieza técnica (03:00):

```cron
CRON_TZ=America/Bogota
30 3 * * * set -a; . /etc/malibu-sky/respaldo.env; set +a; /opt/malibu-sky/infra/respaldo/respaldar.sh >> /var/log/malibu-respaldo.log 2>&1
```

## Simulacro mensual de restauración

Una vez al mes, restaurar el último respaldo sobre una base efímera de pruebas y confirmar la salida de verificación RN-09:

```bash
RESPALDO_CLAVE_CIFRADO="..." \
DATABASE_URL_DESTINO="postgres://malibu:clave@127.0.0.1:5435/malibu_simulacro?sslmode=disable" \
  ./infra/respaldo/restaurar.sh /var/backups/malibu-sky/malibu-sky_YYYYMMDDTHHMMSSZ.dump.enc
```
