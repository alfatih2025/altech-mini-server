# ALTECH HOME SERVER

A lightweight personal home-server and monitoring dashboard running on an Android phone through Termux.

## Project overview

ALTECH HOME SERVER turns an Android device (tested on OPPO CPH2015) into a small local server using Node.js and Nginx. The monitoring API gathers device metrics and the web dashboard visualizes them.

### Features

- CPU utilization and CPU core count.
- RAM usage and available memory.
- Storage usage.
- System uptime.
- Active network interface, IPv4 address, RX/TX totals, and estimated transfer speed.
- Basic status checks for Nginx, SSH, Node.js, and Cloudflare Tunnel.
- Responsive dashboard with CPU, RAM, storage, and network charts.
- Three-second dashboard refresh interval with the latest 40 readings kept in browser memory.

## Repository structure

```text
.
├── server.js
├── dashboard.html
├── package.json
├── .gitignore
├── nginx/
│   └── altech-api-location.conf
└── examples/
    └── public-test.js
```

## Architecture

```text
Browser
  |
  v
Nginx :8080
  |                  |
  | /                | /api/*
  v                  v
dashboard.html    Node.js API :3000
                     |
                     v
             Android /proc + system tools
```

The Node.js API binds to `127.0.0.1:3000`. Nginx serves the dashboard on port `8080` and proxies requests under `/api/` to the local API.

## Requirements

Install the following packages in Termux:

```bash
pkg update && pkg upgrade
pkg install nodejs-lts nginx curl iproute2 procps
```

Check the tools:

```bash
node --version
npm --version
nginx -v
curl --version
```

## Run the API

From the project directory:

```bash
node --check server.js
npm start
```

The API listens on `http://127.0.0.1:3000`.

Test its endpoints from another Termux session:

```bash
curl -s http://127.0.0.1:3000/api/health
curl -s http://127.0.0.1:3000/api/metrics
```

Available endpoints:

- `GET /api/health` — basic service health.
- `GET /api/metrics` — device, CPU, memory, storage, uptime, network, and service metrics.

## Configure Nginx

The file `nginx/altech-api-location.conf` is a reference snippet. Add its `location /api/` block inside the existing Nginx `server { ... }` block that serves port `8080`. Do not replace the complete Nginx configuration with this snippet.

The Nginx document root must point to the directory containing `dashboard.html`. After configuring Nginx, validate and reload:

```bash
nginx -t
nginx -s reload
```

Open the dashboard locally:

```text
http://127.0.0.1:8080/dashboard.html
```

Chart.js is loaded from jsDelivr, so the browser needs internet access to render the charts.

## Optional Cloudflare Tunnel smoke test

`examples/public-test.js` is a separate plain-text test origin on `127.0.0.1:8081`. It is not the monitoring dashboard and does not expose the metrics endpoint.

Use a Cloudflare Quick Tunnel only for this harmless test origin when needed. Quick Tunnel addresses are temporary and change when the tunnel is restarted.

## Security notes

- Keep the Node.js API bound to loopback (`127.0.0.1`).
- Do not expose port `3000` or the dashboard publicly until access control and authentication have been designed and tested.
- The metrics endpoint can reveal device details and local network information.
- Never commit passwords, API keys, access tokens, private keys, or populated `.env` files.
- Keep the GitHub repository private if the code or configuration later contains personal or sensitive information.

## Platform limitations

This is an Android-hosted server, not a full Linux VPS. Android power management may stop background processes; performance and availability depend on battery, temperature, memory pressure, and network connectivity. Network speed is calculated from counter differences and may show zero on the first sample or after an interface changes.

## License

No license has been added yet. All rights remain with the project owner unless a license is added separately.
