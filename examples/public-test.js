'use strict';

// Optional smoke-test origin for a Cloudflare Quick Tunnel.
// This is separate from the ALTECH dashboard and does not expose /api/metrics.
const http = require('node:http');

const server = http.createServer((req, res) => {
    res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
    });

    res.end(
        'ALTECH HOME SERVER\n' +
        'Cloudflare Tunnel Test: SUCCESS\n' +
        'Origin: OPPO CPH2015\n'
    );
});

server.listen(8081, '127.0.0.1', () => {
    console.log('ALTECH public test server running on port 8081');
});
