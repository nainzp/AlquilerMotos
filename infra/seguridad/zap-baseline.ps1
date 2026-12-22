# T178 · Escaneo pasivo de seguridad DAST con OWASP ZAP Baseline sobre entorno local o staging.
# Uso:
#   .\infra\seguridad\zap-baseline.ps1 -Objetivo "http://host.docker.internal:8080"
param(
  [string]$Objetivo = "http://host.docker.internal:8080",
  [string]$Salida = (Join-Path $PSScriptRoot "..\..\e2e\.tmp\zap")
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $Salida | Out-Null
$SalidaAbs = (Resolve-Path $Salida).Path

Write-Host "Ejecutando OWASP ZAP Baseline contra $Objetivo ..."
docker run --rm `
  -v "${SalidaAbs}:/zap/wrk:rw" `
  ghcr.io/zaproxy/zaproxy:stable `
  zap-baseline.py `
  -t $Objetivo `
  -r "zap-reporte.html" `
  -w "zap-reporte.md" `
  -I

Write-Host "Reportes guardados en $SalidaAbs (zap-reporte.html y zap-reporte.md)."
