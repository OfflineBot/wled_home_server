# wled-control

Kleiner HTTP-Server (Node, keine Dependencies), der mehrere WLED-ESPs über drei
GET-Endpoints steuert. Läuft standardmäßig auf `localhost:3333` und ist für den
Deploy via Docker / Coolify vorbereitet.

## Endpoints

| Endpoint  | Wirkung                                                                 |
|-----------|-------------------------------------------------------------------------|
| `GET /off`    | Schaltet alle ESPs auf `T=1` mit der konfigurierten Farbe (bläulich) |
| `GET /on`     | Schaltet alle ESPs auf `T=0`                                         |
| `GET /toggle` | Wechselt zwischen `/off` und `/on` (interner Zustand)               |
| `GET /status` | Aktueller interner Zustand + konfigurierte Geräte/Farbe             |

> **Hinweis zur WLED-API:** `T=1` schaltet *ein*, `T=0` schaltet *aus*.
> Die Endpoint-Namen `/off` und `/on` folgen exakt deiner Vorgabe – `/off`
> setzt also bewusst `T=1` (+ Farbe). Falls du das umdrehen willst, einfach
> `offUrls()` / `onUrls()` in `server.js` tauschen.

`/toggle` merkt sich intern den letzten Zustand. Direkt nach dem Start fragt der
Server einmal `http://<ip>/json/state` ab, um den realen Gerätezustand zu
übernehmen; danach läuft das Toggle rein über den internen Zähler.

## Konfiguration (Environment-Variablen)

| Variable          | Default                                          | Bedeutung                          |
|-------------------|--------------------------------------------------|------------------------------------|
| `PORT`            | `3333`                                           | Server-Port                        |
| `WLED_IPS`        | `192.168.188.50,192.168.188.59,192.168.188.54`   | ESP-IPs, kommagetrennt             |
| `WLED_R`          | `180`                                            | Rot-Wert für `/off`                |
| `WLED_G`          | `190`                                            | Grün-Wert für `/off`               |
| `WLED_B`          | `254`                                            | Blau-Wert für `/off`               |
| `WLED_A`          | `255`                                            | Helligkeit (0-255) für `/off`      |
| `WLED_TIMEOUT_MS` | `3000`                                           | Timeout pro WLED-Request in ms     |

Die ESP-Adressen änderst du also einfach über `WLED_IPS` (in Coolify als
Env-Variable, lokal in `docker-compose.yml` oder `.env`).

## Lokal starten

```bash
# Direkt mit Node (>=18, wegen fetch)
node server.js

# oder per Docker Compose
docker compose up --build
```

Dann z.B.:

```bash
curl http://localhost:3333/off
curl http://localhost:3333/on
curl http://localhost:3333/toggle
curl http://localhost:3333/status
```

## Deploy auf Coolify

1. Repo zu Coolify hinzufügen (oder das `docker-compose.yml` nutzen).
2. Den Port `3333` exposen.
3. `WLED_IPS` (und optional die Farbwerte) als Environment-Variablen setzen.

> **Wichtig – Netzwerk:** Die ESPs hängen in deinem lokalen Netz
> (`192.168.188.x`). Der Server, auf dem der Container läuft, muss diese IPs
> erreichen können. Liegt deine Coolify-Instanz nicht im selben LAN/VPN, kommt
> der Container nicht an die WLEDs ran. In dem Fall brauchst du z.B. ein VPN
> (Tailscale/WireGuard) zwischen Server und Heimnetz.
