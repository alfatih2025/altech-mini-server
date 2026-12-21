'use strict';

const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

// Keep the API on loopback. Nginx proxies /api/ requests to this service.
const HOST = '127.0.0.1';
const PORT = 3000;
const DEVICE_MODEL = process.env.DEVICE_MODEL || 'Perangkat umum';

// ==================================
// CPU MONITORING
// ==================================

function getCpuUsage() {
    try {
        const output = execFileSync(
            'top',
            ['-b', '-n', '1'],
            {
                encoding: 'utf8',
                timeout: 3000,
                maxBuffer: 1024 * 1024,
                stdio: ['ignore', 'pipe', 'ignore']
            }
        );

        const cpuLine = output.split('\n').find(line =>
            /%cpu/i.test(line) && /%idle/i.test(line)
        );

        if (!cpuLine) return null;

        // Android/Termux commonly reports a combined line such as:
        // 800%cpu 0%user 0%nice 0%sys 800%idle
        const match = cpuLine.match(
            /([\d.]+)%cpu\s+([\d.]+)%user\s+([\d.]+)%nice\s+([\d.]+)%sys\s+([\d.]+)%idle/i
        );

        if (!match) return null;

        const total = Number(match[1]);
        const idle = Number(match[5]);

        if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(idle)) {
            return null;
        }

        const usage = ((total - idle) / total) * 100;
        return Number(Math.max(0, Math.min(100, usage)).toFixed(2));
    } catch {
        return null;
    }
}

function getCpuCores() {
    try {
        const output = execFileSync('nproc', [], {
            encoding: 'utf8',
            timeout: 1500,
            stdio: ['ignore', 'pipe', 'ignore']
        }).trim();

        const cores = Number.parseInt(output, 10);
        if (Number.isInteger(cores) && cores > 0) return cores;
    } catch {
        // Fall through to the Node.js fallback.
    }

    const nodeCores = os.cpus();
    return Array.isArray(nodeCores) && nodeCores.length > 0
        ? nodeCores.length
        : null;
}

// ==================================
// RAM MONITORING
// ==================================

function getMemory() {
    const data = fs.readFileSync('/proc/meminfo', 'utf8');
    const info = {};

    for (const line of data.split('\n')) {
        const match = line.match(/^(\w+):\s+(\d+)/);
        if (match) info[match[1]] = Number(match[2]);
    }

    const total = info.MemTotal || 0;
    const available = info.MemAvailable ||
        ((info.MemFree || 0) + (info.Buffers || 0) + (info.Cached || 0));
    const used = Math.max(0, total - available);

    return {
        totalMB: Math.round(total / 1024),
        usedMB: Math.round(used / 1024),
        availableMB: Math.round(available / 1024),
        usagePercent: total
            ? Number((used / total * 100).toFixed(2))
            : null
    };
}

// ==================================
// STORAGE MONITORING
// ==================================

function getStorage() {
    const stat = fs.statfsSync(process.env.HOME);
    const total = stat.blocks * stat.bsize;
    const free = stat.bfree * stat.bsize;
    const available = stat.bavail * stat.bsize;
    const used = Math.max(0, total - free);

    return {
        totalGB: Number((total / 1073741824).toFixed(2)),
        usedGB: Number((used / 1073741824).toFixed(2)),
        availableGB: Number((available / 1073741824).toFixed(2)),
        usagePercent: total
            ? Number((used / total * 100).toFixed(2))
            : null
    };
}

// ==================================
// SYSTEM UPTIME
// ==================================

function formatUptime(seconds) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${days}d ${hours}h ${minutes}m`;
}

function getUptime() {
    const seconds = Math.floor(os.uptime());
    return {
        seconds,
        formatted: formatUptime(seconds)
    };
}

// ==================================
// SERVICE MONITORING
// ==================================

function checkProcess(name) {
    try {
        execFileSync('pgrep', ['-x', name], {
            stdio: 'ignore',
            timeout: 1500
        });
        return 'online';
    } catch {
        return 'offline';
    }
}

function checkHttpService(url) {
    try {
        const status = execFileSync(
            'curl',
            ['-sS', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '2', url],
            {
                encoding: 'utf8',
                timeout: 2500,
                stdio: ['ignore', 'pipe', 'ignore']
            }
        ).trim();

        return /^2\d\d$/.test(status) ? 'online' : 'offline';
    } catch {
        return 'offline';
    }
}

// ==================================
// NETWORK MONITORING
// ==================================

let previousNetworkStats = null;

function getNetwork() {
    try {
        // Get IPv4 addresses for all network interfaces.
        const ipOutput = execFileSync('ip', ['-o', '-4', 'addr', 'show'], {
            encoding: 'utf8',
            timeout: 1500
        });

        const addresses = {};
        for (const line of ipOutput.split('\n')) {
            const match = line.match(/^\d+:\s+([^ ]+)\s+inet\s+([^/]+)/);
            if (match) addresses[match[1]] = match[2];
        }

        // /proc/net/dev contains cumulative RX/TX byte counters.
        const networkData = fs.readFileSync('/proc/net/dev', 'utf8');
        const stats = {};

        for (const line of networkData.split('\n').slice(2)) {
            const parts = line.trim().split(/\s+/);
            if (parts.length < 10) continue;

            const name = parts[0].replace(':', '');
            if (!name || name === 'lo') continue;

            const rxBytes = Number(parts[1]);
            const txBytes = Number(parts[9]);
            if (!Number.isFinite(rxBytes) || !Number.isFinite(txBytes)) continue;

            stats[name] = { rxBytes, txBytes };
        }

        // Prefer Wi-Fi when it has an IPv4 address; otherwise use mobile data.
        const candidates = Object.keys(stats).filter(name =>
            addresses[name] && (stats[name].rxBytes > 0 || stats[name].txBytes > 0)
        );

        candidates.sort((a, b) => {
            const priority = name => {
                if (name === 'wlan0') return 0;
                if (name.startsWith('ccmni')) return 1;
                return 2;
            };
            return priority(a) - priority(b);
        });

        const selected = candidates[0];
        if (!selected) {
            previousNetworkStats = null;
            return {
                interface: null,
                ip: null,
                type: 'unknown',
                status: 'disconnected',
                rxBytes: 0,
                txBytes: 0,
                rxTotalMB: 0,
                txTotalMB: 0,
                rxSpeedKBps: 0,
                txSpeedKBps: 0
            };
        }

        const current = {
            ...stats[selected],
            timestamp: Date.now()
        };

        let rxSpeed = 0;
        let txSpeed = 0;

        if (previousNetworkStats && previousNetworkStats.interface === selected) {
            const elapsed = (current.timestamp - previousNetworkStats.timestamp) / 1000;
            if (elapsed > 0) {
                const rxDifference = current.rxBytes - previousNetworkStats.rxBytes;
                const txDifference = current.txBytes - previousNetworkStats.txBytes;
                if (rxDifference >= 0) rxSpeed = rxDifference / elapsed / 1024;
                if (txDifference >= 0) txSpeed = txDifference / elapsed / 1024;
            }
        }

        previousNetworkStats = { interface: selected, ...current };

        const type = selected === 'wlan0'
            ? 'Wi-Fi'
            : selected.startsWith('ccmni')
                ? 'Mobile Data'
                : 'Other';

        return {
            interface: selected,
            ip: addresses[selected],
            type,
            status: 'connected',
            rxBytes: current.rxBytes,
            txBytes: current.txBytes,
            rxTotalMB: Number((current.rxBytes / 1048576).toFixed(2)),
            txTotalMB: Number((current.txBytes / 1048576).toFixed(2)),
            rxSpeedKBps: Number(rxSpeed.toFixed(2)),
            txSpeedKBps: Number(txSpeed.toFixed(2))
        };
    } catch (error) {
        return {
            interface: null,
            ip: null,
            type: 'unknown',
            status: 'unknown',
            error: error.message
        };
    }
}

// ==================================
// API RESPONSE / ROUTES
// ==================================

function respond(res, data, status = 200) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });
    res.end(JSON.stringify(data, null, 2));
}

const server = http.createServer((req, res) => {
    const requestUrl = new URL(req.url, `http://${HOST}:${PORT}`);

    if (req.method !== 'GET') {
        return respond(res, { error: 'Method not allowed' }, 405);
    }

    if (requestUrl.pathname === '/api/health') {
        return respond(res, {
            status: 'online',
            service: 'ALTECH Monitoring API',
            timestamp: new Date().toISOString()
        });
    }

    if (requestUrl.pathname === '/api/metrics') {
        try {
            return respond(res, {
                server: 'ALTECH HOME SERVER',
                device: {
                    model: DEVICE_MODEL,
                    platform: os.platform(),
                    architecture: process.arch,
                    nodeVersion: process.version,
                    cpuCores: getCpuCores()
                },
                cpu: {
                    usagePercent: getCpuUsage()
                },
                memory: getMemory(),
                storage: getStorage(),
                uptime: getUptime(),
                network: getNetwork(),
                services: {
                    nginx: checkHttpService('http://127.0.0.1:8080/'),
                    ssh: checkProcess('sshd'),
                    node: 'online',
                    cloudflared: checkProcess('cloudflared')
                },
                timestamp: new Date().toISOString()
            });
        } catch (error) {
            return respond(res, {
                error: 'Failed to read system metrics',
                message: error.message
            }, 500);
        }
    }

    return respond(res, { error: 'Endpoint not found' }, 404);
});

server.listen(PORT, HOST, () => {
    console.log('================================');
    console.log('      ALTECH MONITORING API');
    console.log('================================');
    console.log('Status : ONLINE');
    console.log(`Host   : ${HOST}`);
    console.log(`Port   : ${PORT}`);
    console.log(`CPU    : ${getCpuCores() ?? 'unknown'} cores`);
    console.log(`API    : http://${HOST}:${PORT}/api/metrics`);
});

server.on('error', error => {
    console.error('Monitoring API failed:', error.message);
    process.exitCode = 1;
});
