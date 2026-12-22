@echo off
rem Malibu Sky: arranca todo el entorno de desarrollo y abre la aplicacion en el navegador.
rem Doble clic para ejecutar. Para detener: cerrar esta ventana o Ctrl+C.
rem Primera vez: instala dependencias, crea el .env, migra la base y carga los datos de prueba.
setlocal EnableExtensions
chcp 65001 >nul
title Malibú Sky - entorno de desarrollo
cd /d "%~dp0"

set "COMPOSE=docker compose -f infra\docker-compose.yml"
set "PUERTO_API=3000"
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="PUERTO_API" if not "%%B"=="" set "PUERTO_API=%%B"
  )
)
set "URL_APP=http://localhost:5173/"
set "URL_SALUD=http://localhost:%PUERTO_API%/api/v1/salud"

echo.
echo  ==========================================
echo   Malibú Sky · Gestión de alquileres
echo  ==========================================
echo.

rem Si ya está corriendo, solo abre el navegador.
curl.exe -s -f -o nul "%URL_SALUD%" && curl.exe -s -f -o nul "%URL_APP%" && (
  echo  La aplicación ya está en marcha. Abriendo el navegador...
  start "" "%URL_APP%"
  goto :fin_rapido
)

rem 1. Requisitos
where node >nul 2>&1 || (echo  [X] Falta Node.js 22.12 o superior: https://nodejs.org & goto :error)
where pnpm >nul 2>&1 || (echo  [X] Falta pnpm. Ejecute en una terminal: corepack enable & goto :error)
where docker >nul 2>&1 || (echo  [X] Falta Docker Desktop: https://www.docker.com/products/docker-desktop & goto :error)

rem 2. Docker Desktop (lo abre si está cerrado y espera hasta 3 minutos)
docker info >nul 2>&1 && goto :docker_listo
echo  [1/6] Abriendo Docker Desktop...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
  start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
) else (
  echo  [X] No encontré Docker Desktop. Ábralo a mano y vuelva a ejecutar este archivo.
  goto :error
)
for /l %%i in (1,1,90) do (
  docker info >nul 2>&1 && goto :docker_listo
  timeout /t 2 /nobreak >nul
)
echo  [X] Docker no respondió a tiempo. Revise Docker Desktop y vuelva a intentarlo.
goto :error
:docker_listo
echo  [1/6] Docker listo.

rem 3. Configuración y dependencias
if not exist ".env" (
  echo  [2/6] No hay .env: se crea a partir de infra\.env.ejemplo con claves aleatorias de desarrollo.
  node -e "const fs=require('node:fs'),c=require('node:crypto'),r=()=>c.randomBytes(24).toString('hex'); let t=fs.readFileSync('infra/.env.ejemplo','utf8'); const p={prop:r(),run:r(),rep:r(),s3:r(),jwt:c.randomBytes(32).toString('hex')}; t=t.replaceAll('cambiar-clave-propietario',p.prop).replaceAll('cambiar-clave-runtime',p.run).replaceAll('cambiar-clave-reportes',p.rep).replaceAll('cambiar-clave-s3',p.s3).replaceAll('cambiar-por-una-clave-larga-y-aleatoria-de-32-bytes-o-mas',p.jwt); fs.writeFileSync('.env',t,{mode:0o600});" || goto :error
)
if not exist "node_modules" (
  echo  [2/6] Instalando dependencias ^(solo la primera vez^)...
  call pnpm install || goto :error
)
echo  [2/6] Configuración y dependencias listas.

rem 4. PostgreSQL y almacenamiento S3 (SeaweedFS), esperando a que estén sanos
echo  [3/6] Iniciando PostgreSQL y SeaweedFS...
%COMPOSE% up -d --wait postgres seaweedfs || goto :error

rem 5. Migraciones (no hacen nada si la base ya está al día) y datos iniciales solo si faltan
echo  [4/6] Aplicando migraciones...
call pnpm db:migrar || goto :error

set "HAY_CATALOGOS="
for /f %%n in ('%COMPOSE% exec -T postgres sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB -tAc 'SELECT 1 FROM alquiler.medio_pago LIMIT 1'"') do set "HAY_CATALOGOS=%%n"
if not defined HAY_CATALOGOS (
  echo  [5/6] Cargando catálogos iniciales...
  call pnpm db:semillas || goto :error
)
set "HAY_USUARIOS="
for /f %%n in ('%COMPOSE% exec -T postgres sh -c "psql -U $POSTGRES_USER -d $POSTGRES_DB -tAc 'SELECT 1 FROM alquiler.usuario LIMIT 1'"') do set "HAY_USUARIOS=%%n"
if not defined HAY_USUARIOS (
  echo  [5/6] Cargando datos de prueba ^(flota, personal y un usuario por rol^)...
  call pnpm --filter @malibu/db semillas:dev || goto :error
  echo.
  echo  Las contraseñas de los usuarios de prueba quedaron en:
  echo    db\semillas\dev\credenciales.local.txt
  echo.
)
echo  [5/6] Base de datos lista.

rem 6. API y PWA. Un proceso aparte espera a que ambas respondan y abre el navegador.
echo  [6/6] Iniciando la API y la aplicación web ^(la primera compilación tarda un poco^)...
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok = { param($u) try { (Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 } catch { $false } }; for ($i = 0; $i -lt 240; $i++) { if ((& $ok '%URL_SALUD%') -and (& $ok '%URL_APP%')) { Write-Host ''; Write-Host '  >> Aplicación lista en %URL_APP%  (Ctrl+C para detener)'; Write-Host ''; Start-Process '%URL_APP%'; exit }; Start-Sleep -Seconds 1 }; Write-Host '  [X] La aplicación no respondió en 4 minutos; revise los mensajes de arriba.'"

call pnpm dev
echo.
echo  La API y la aplicación web se detuvieron. PostgreSQL y SeaweedFS siguen activos en Docker;
echo  para apagarlos: docker compose -f infra\docker-compose.yml stop
goto :fin

:error
echo.
echo  No se pudo iniciar la aplicación. Revise el mensaje anterior.
:fin
echo.
pause
:fin_rapido
endlocal
