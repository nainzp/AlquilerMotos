// Arranca la API y Caddy en un mismo contenedor (ambiente de pruebas en Render). Si cualquiera de
// los dos termina, se cierra el otro y el contenedor sale para que la plataforma lo reinicie.
import { spawn } from 'node:child_process';

const env = { ...process.env };
const puerto = env.PORT || '10000';

// Render informa la dirección pública en RENDER_EXTERNAL_URL.
env.ORIGEN_APP ||= env.RENDER_EXTERNAL_URL;
env.VAPID_CONTACTO ||= env.ORIGEN_APP;
env.S3_PUBLICO_ORIGEN ||= env.S3_ENDPOINT ? new URL(env.S3_ENDPOINT).origin : '';

const api = spawn(process.execPath, ['--max-old-space-size=256', 'dist/main.js'], {
  stdio: 'inherit',
  env: { ...env, PUERTO_API: '3000' },
});
const caddy = spawn(
  'caddy',
  ['run', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile'],
  {
    stdio: 'inherit',
    env: {
      ...env,
      DOMINIO_APP: `:${puerto}`,
      API_UPSTREAM: '127.0.0.1:3000',
      // El proxy de la plataforma llega por la red privada: se conserva la IP que él informa.
      PROXIES_CONFIABLES: env.PROXIES_CONFIABLES || 'private_ranges',
      XDG_DATA_HOME: '/tmp/caddy',
      XDG_CONFIG_HOME: '/tmp/caddy',
    },
  },
);

let cerrando = false;
function cerrar(codigo) {
  if (cerrando) return;
  cerrando = true;
  process.exitCode = codigo;
  api.kill('SIGTERM');
  caddy.kill('SIGTERM');
}

for (const hijo of [api, caddy]) {
  hijo.on('exit', (codigo) => cerrar(codigo ?? 1));
  hijo.on('error', (error) => {
    console.error(error);
    cerrar(1);
  });
}
process.on('SIGTERM', () => cerrar(0));
process.on('SIGINT', () => cerrar(0));
