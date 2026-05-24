'use strict';

const http = require('http');

// ---------------------------------------------------------------------------
// Konfiguration (alles über Environment-Variablen änderbar)
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT) || 3333;

// IPs der WLED-ESPs, kommagetrennt. Hier einfach anpassen bzw. in Coolify/Docker
// über die Env-Variable WLED_IPS setzen.
const WLED_IPS = (
  process.env.WLED_IPS || '192.168.188.50,192.168.188.59,192.168.188.54'
)
  .split(',')
  .map((ip) => ip.trim())
  .filter(Boolean);

// Farbe + Helligkeit für den /off-Befehl (das bläuliche Ambiente).
const COLOR = {
  R: process.env.WLED_R || '180',
  G: process.env.WLED_G || '190',
  B: process.env.WLED_B || '254',
  A: process.env.WLED_A || '255', // A = Helligkeit (0-255) in der WLED-API
};

// Timeout pro WLED-Request, damit ein offline ESP den Server nicht blockiert.
const REQUEST_TIMEOUT_MS = Number(process.env.WLED_TIMEOUT_MS) || 3000;

// ---------------------------------------------------------------------------
// Interner Zustand
// ---------------------------------------------------------------------------
//
// Hinweis zur WLED-API: T=1 schaltet EIN, T=0 schaltet AUS, T=2 toggelt.
// Laut deiner Vorgabe macht der /off-Endpoint also T=1 (+ Farbe) und der
// /on-Endpoint T=0. Wir tracken hier, welcher Endpoint zuletzt lief, damit
// /toggle ohne Rückfrage am Gerät einfach hin- und herschalten kann.
//
// lastAction: 'on' | 'off' | null (null = noch unbekannt -> einmal am Gerät nachfragen)
let lastAction = null;

// ---------------------------------------------------------------------------
// URL-Builder für die WLED-HTTP-API
// ---------------------------------------------------------------------------

function offUrls() {
  return WLED_IPS.map(
    (ip) =>
      `http://${ip}/win&T=1&R=${COLOR.R}&G=${COLOR.G}&B=${COLOR.B}&A=${COLOR.A}`
  );
}

function onUrls() {
  return WLED_IPS.map((ip) => `http://${ip}/win&T=0`);
}

// ---------------------------------------------------------------------------
// Requests an alle ESPs feuern (parallel; ein offline Gerät blockiert die
// anderen nicht – anders als das `&&` der Original-curl-Kette).
// ---------------------------------------------------------------------------

async function fireAll(urls) {
  const settled = await Promise.allSettled(
    urls.map(async (url) => {
      const res = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      return { url, status: res.status, ok: res.ok };
    })
  );

  return settled.map((r, i) =>
    r.status === 'fulfilled'
      ? r.value
      : { url: urls[i], ok: false, error: String(r.reason && r.reason.message ? r.reason.message : r.reason) }
  );
}

// Aktuellen Gerätestatus einmalig auslesen (für den ersten /toggle nach
// Serverstart, solange lastAction noch unbekannt ist).
// device.on === true  -> Licht physisch an  -> entspricht unserem /off-Befehl
// device.on === false -> Licht physisch aus -> entspricht unserem /on-Befehl
async function readDeviceState() {
  for (const ip of WLED_IPS) {
    try {
      const res = await fetch(`http://${ip}/json/state`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) continue;
      const data = await res.json();
      return data.on ? 'off' : 'on';
    } catch (_) {
      // nächstes Gerät probieren
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// HTTP-Server
// ---------------------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  const path = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';

  const sendJson = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body, null, 2));
  };

  if (req.method !== 'GET') {
    return sendJson(405, { error: 'Method not allowed', allowed: 'GET' });
  }

  try {
    if (path === '/off') {
      const results = await fireAll(offUrls());
      lastAction = 'off';
      return sendJson(200, { action: 'off', lastAction, results });
    }

    if (path === '/on') {
      const results = await fireAll(onUrls());
      lastAction = 'on';
      return sendJson(200, { action: 'on', lastAction, results });
    }

    if (path === '/toggle') {
      // Zustand noch unbekannt? Einmal am Gerät nachfragen.
      if (lastAction === null) {
        lastAction = (await readDeviceState()) || 'on';
      }
      const next = lastAction === 'off' ? 'on' : 'off';
      const results = await fireAll(next === 'off' ? offUrls() : onUrls());
      lastAction = next;
      return sendJson(200, { action: 'toggle', lastAction, results });
    }

    if (path === '/' || path === '/status' || path === '/health') {
      return sendJson(200, {
        status: 'ok',
        lastAction,
        devices: WLED_IPS,
        color: COLOR,
        endpoints: ['/on', '/off', '/toggle', '/status'],
      });
    }

    return sendJson(404, {
      error: 'Not found',
      endpoints: ['/on', '/off', '/toggle', '/status'],
    });
  } catch (err) {
    return sendJson(500, { error: String(err && err.message ? err.message : err) });
  }
});

server.listen(PORT, () => {
  console.log(`wled-control läuft auf http://0.0.0.0:${PORT}`);
  console.log(`WLED-Geräte: ${WLED_IPS.join(', ')}`);

  // Best-effort: beim Start einmal den realen Status holen.
  readDeviceState().then((state) => {
    if (state) {
      lastAction = state;
      console.log(`Initialer Status vom Gerät übernommen: lastAction=${state}`);
    }
  });
});
