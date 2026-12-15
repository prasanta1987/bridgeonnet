import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CERT_DIR = path.resolve(process.cwd(), '.certs');
const KEY_PATH = path.join(CERT_DIR, 'dev-key.pem');
const CERT_PATH = path.join(CERT_DIR, 'dev-cert.pem');
const META_PATH = path.join(CERT_DIR, 'sans.txt');

function getLocalIPv4s() {
  const ips = new Set(['127.0.0.1']);
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const net of entries || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.add(net.address);
      }
    }
  }
  return Array.from(ips).sort();
}

export function ensureHttpsCert() {
  fs.mkdirSync(CERT_DIR, { recursive: true });
  const ips = getLocalIPv4s();
  const sanEntries = ['DNS:localhost', 'DNS:*.local', ...ips.map((ip) => `IP:${ip}`)];
  const sanKey = sanEntries.join(',');

  const hasCerts = fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH);
  const existingSan = fs.existsSync(META_PATH) ? fs.readFileSync(META_PATH, 'utf8').trim() : '';

  if (!hasCerts || existingSan !== sanKey) {
    const extConfigPath = path.join(CERT_DIR, 'openssl-san.cnf');
    const cnf = [
      '[req]',
      'default_bits = 2048',
      'prompt = no',
      'default_md = sha256',
      'x509_extensions = v3_req',
      'distinguished_name = dn',
      '',
      '[dn]',
      'CN = localhost',
      '',
      '[v3_req]',
      'subjectAltName = @alt_names',
      'basicConstraints = CA:FALSE',
      'keyUsage = digitalSignature, keyEncipherment',
      'extendedKeyUsage = serverAuth',
      '',
      '[alt_names]',
      'DNS.1 = localhost',
      'DNS.2 = *.local',
      ...ips.map((ip, idx) => `IP.${idx + 1} = ${ip}`)
    ].join('\n');

    fs.writeFileSync(extConfigPath, cnf);
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '365',
        '-keyout',
        KEY_PATH,
        '-out',
        CERT_PATH,
        '-config',
        extConfigPath
      ],
      { stdio: 'ignore' }
    );
    fs.writeFileSync(META_PATH, sanKey);
  }

  return {
    key: fs.readFileSync(KEY_PATH),
    cert: fs.readFileSync(CERT_PATH)
  };
}
