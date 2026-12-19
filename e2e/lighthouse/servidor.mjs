// T173 · Servidor de la web compilada dentro del contenedor de Lighthouse (pnpm lighthouse:local), con
// compresión gzip como el proxy de producción. Se sirve en el mismo contenedor porque en Windows la
// protección web del antivirus descomprime el tráfico HTTP que llega al navegador, también el que viene de
// Docker, y Lighthouse mediría los archivos sin comprimir. /api y /socket.io van a la API del entorno.
// Uso: node servidor.mjs <carpeta de la web> <puerto> <host de la API> <puerto de la API>
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';

const [raiz, puerto, hostApi, puertoApi] = process.argv.slice(2);
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const esApi = (url) => url.startsWith('/api/') || url.startsWith('/socket.io/');

const servidor = http.createServer((req, res) => {
  if (esApi(req.url)) {
    const ida = http.request(
      { host: hostApi, port: puertoApi, path: req.url, method: req.method, headers: req.headers },
      (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      },
    );
    ida.on('error', () => res.writeHead(502).end());
    req.pipe(ida);
    return;
  }
  const pedido = path
    .normalize(decodeURIComponent(req.url.split('?')[0]))
    .replace(/^(\.\.[/\\])+/, '');
  let archivo = path.join(raiz, pedido);
  // Aplicación de una sola página: lo que no es un archivo abre index.html.
  if (!fs.existsSync(archivo) || fs.statSync(archivo).isDirectory())
    archivo = path.join(raiz, 'index.html');
  const tipo = TIPOS[path.extname(archivo)] ?? 'application/octet-stream';
  const cabeceras = {
    'Content-Type': tipo,
    'Cache-Control': archivo.includes(`${path.sep}assets${path.sep}`)
      ? 'public, max-age=31536000, immutable'
      : 'no-cache',
  };
  let cuerpo = fs.readFileSync(archivo);
  if (
    /text|javascript|json|svg/.test(tipo) &&
    /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')
  ) {
    cuerpo = zlib.gzipSync(cuerpo);
    cabeceras['Content-Encoding'] = 'gzip';
    cabeceras.Vary = 'Accept-Encoding';
  }
  res.writeHead(200, { ...cabeceras, 'Content-Length': cuerpo.length });
  res.end(cuerpo);
});

// WebSocket de Socket.IO: se reenvía la petición de cambio de protocolo tal cual y se unen los dos sockets.
servidor.on('upgrade', (req, socket, inicio) => {
  const api = net.connect(Number(puertoApi), hostApi, () => {
    const cabeceras = Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`);
    api.write(`${req.method} ${req.url} HTTP/1.1\r\n${cabeceras.join('\r\n')}\r\n\r\n`);
    api.write(inicio);
    api.pipe(socket).pipe(api);
  });
  api.on('error', () => socket.destroy());
  socket.on('error', () => api.destroy());
});

servidor.listen(Number(puerto), () => console.log(`Web en http://localhost:${puerto}`));
