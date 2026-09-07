#!/usr/bin/env node
/**
 * `npm run dev:all` — stop orphan/port lama, start API, tunggu /health, lalu Vite.
 * Tanpa concurrently: di Windows, `tsx watch` di bawah concurrently sering macet
 * tanpa log "listening" → Vite proxy ECONNREFUSED.
 * Adaptasi dari sipuka.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { loadDevPorts, stopDevServers } from './dev-free-ports.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

await stopDevServers();

const { apiPort, vitePort } = loadDevPorts();
const healthUrl = `http://127.0.0.1:${apiPort}/health`;
const maxWaitMs = Number(process.env.FW_DEV_API_WAIT_MS || 90_000);

console.log(
    `[dev:all] Start API :${apiPort}; Vite :${vitePort} setelah /health OK…`,
);

/** @type {import('node:child_process').ChildProcess[]} */
const children = [];
let shuttingDown = false;

/** Prefix baris stdout/stderr agar mirip concurrently. */
function pipePrefixed(child, name, colorCode) {
    const prefix = `\x1b[${colorCode}m[${name}]\x1b[0m `;
    for (const stream of [child.stdout, child.stderr]) {
        if (!stream) continue;
        let buf = '';
        stream.setEncoding('utf8');
        stream.on('data', (chunk) => {
            buf += chunk;
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() ?? '';
            for (const line of lines) {
                process.stdout.write(`${prefix}${line}\n`);
            }
        });
        stream.on('end', () => {
            if (buf.length > 0) {
                process.stdout.write(`${prefix}${buf}\n`);
                buf = '';
            }
        });
    }
}

/**
 * @param {string} npmScriptArgs contoh: `run server:dev`
 * @param {string} name
 * @param {string} colorCode
 */
function startNpm(npmScriptArgs, name, colorCode) {
    const child = spawn(`npm ${npmScriptArgs}`, {
        cwd: repoRoot,
        env: process.env,
        shell: true,
        stdio: ['inherit', 'pipe', 'pipe'],
        windowsHide: true,
    });
    pipePrefixed(child, name, colorCode);
    children.push(child);
    child.on('exit', (code, signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.error(
            `[dev:all] Proses [${name}] berhenti (code=${code ?? 'null'} signal=${signal ?? 'null'}) — menghentikan yang lain…`,
        );
        for (const c of children) {
            if (c === child || c.killed) continue;
            try {
                if (process.platform === 'win32' && c.pid) {
                    spawn('taskkill', ['/PID', String(c.pid), '/T', '/F'], {
                        stdio: 'ignore',
                        windowsHide: true,
                    });
                } else {
                    c.kill('SIGTERM');
                }
            } catch {
                // ignore
            }
        }
        process.exit(code ?? 1);
    });
    return child;
}

startNpm('run server:dev', 'api', '35');

console.log(`[dev:all] Menunggu API siap di ${healthUrl}…`);
const started = Date.now();
let ready = false;
while (Date.now() - started < maxWaitMs) {
    try {
        const res = await fetch(healthUrl, {
            signal: AbortSignal.timeout(2000),
        });
        if (res.ok) {
            ready = true;
            break;
        }
    } catch {
        // masih boot
    }
    await sleep(500);
}

if (!ready) {
    console.error(
        `[dev:all] Timeout ${maxWaitMs}ms — API belum merespons ${healthUrl}.`,
    );
    console.error(
        '[dev:all] Cek log [api] (DB, .env). Atau jalankan terpisah: npm run server:dev',
    );
    shuttingDown = true;
    for (const c of children) {
        try {
            if (process.platform === 'win32' && c.pid) {
                spawn('taskkill', ['/PID', String(c.pid), '/T', '/F'], {
                    stdio: 'ignore',
                    windowsHide: true,
                });
            } else {
                c.kill('SIGTERM');
            }
        } catch {
            // ignore
        }
    }
    process.exit(1);
}

console.log(
    `[dev:all] API siap (${Date.now() - started}ms). Menjalankan Vite…`,
);
startNpm('run dev', 'vite', '36');

const onSignal = (sig) => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const c of children) {
        try {
            if (process.platform === 'win32' && c.pid) {
                spawn('taskkill', ['/PID', String(c.pid), '/T', '/F'], {
                    stdio: 'ignore',
                    windowsHide: true,
                });
            } else {
                c.kill(sig);
            }
        } catch {
            // ignore
        }
    }
    process.exit(0);
};

process.on('SIGINT', () => onSignal('SIGINT'));
process.on('SIGTERM', () => onSignal('SIGTERM'));
