#!/usr/bin/env node
/**
 * Bebaskan port Vite + API + orphan tsx/vite sebelum `npm run dev:all`.
 * Cross-platform (Windows / Linux / macOS).
 *
 * Dipakai oleh script/dev-all.mjs; bisa juga: npm run dev:stop
 * Adaptasi dari sipuka — default port eProcurement: Vite 5173, API 3002.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
/** Path repo dinormalisasi untuk cocokkan CommandLine. */
const repoNeedle = repoRoot.replace(/\\/g, '/').toLowerCase();

/** Baca KEY=VALUE dari file .env (abaikan komentar / baris kosong). */
function parseEnvFile(filePath) {
    /** @type {Record<string, string>} */
    const out = {};
    if (!fs.existsSync(filePath)) return out;
    const text = fs.readFileSync(filePath, 'utf8');
    for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq <= 0) continue;
        const key = trimmed.slice(0, eq).trim();
        let val = trimmed.slice(eq + 1).trim();
        if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
        ) {
            val = val.slice(1, -1);
        }
        out[key] = val;
    }
    return out;
}

/** Port Vite + API dari .env root / apps/api/.env (default eProcurement). */
export function loadDevPorts() {
    const rootEnv = parseEnvFile(path.join(repoRoot, '.env'));
    const apiEnv = parseEnvFile(path.join(repoRoot, 'apps', 'api', '.env'));
    const viteRaw = Number(rootEnv.VITE_DEV_SERVER_PORT || 5173);
    const apiRaw = Number(
        rootEnv.FW_SERVER_PORT || apiEnv.FW_SERVER_PORT || 3002,
    );
    const vitePort =
        Number.isFinite(viteRaw) && viteRaw > 0 ? Math.trunc(viteRaw) : 5173;
    const apiPort =
        Number.isFinite(apiRaw) && apiRaw > 0 ? Math.trunc(apiRaw) : 3002;
    return { vitePort, apiPort };
}

/**
 * PID yang LISTEN di port (unik, > 0).
 * @param {number} port
 * @returns {number[]}
 */
function listListenPids(port) {
    if (process.platform === 'win32') {
        try {
            const out = execFileSync(
                'powershell.exe',
                [
                    '-NoProfile',
                    '-Command',
                    `(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)`,
                ],
                { encoding: 'utf8', windowsHide: true },
            );
            return [
                ...new Set(
                    out
                        .split(/\r?\n/)
                        .map((s) => Number(s.trim()))
                        .filter((n) => Number.isFinite(n) && n > 0),
                ),
            ];
        } catch {
            return listListenPidsNetstatWin(port);
        }
    }

    try {
        const out = execFileSync('lsof', [`-tiTCP:${port}`, '-sTCP:LISTEN'], {
            encoding: 'utf8',
        });
        return [
            ...new Set(
                out
                    .split(/\r?\n/)
                    .map((s) => Number(s.trim()))
                    .filter((n) => Number.isFinite(n) && n > 0),
            ),
        ];
    } catch {
        return listListenPidsSs(port);
    }
}

/** Fallback Windows: parse `netstat -ano`. */
function listListenPidsNetstatWin(port) {
    try {
        const out = execFileSync('netstat', ['-ano'], {
            encoding: 'utf8',
            windowsHide: true,
        });
        /** @type {Set<number>} */
        const pids = new Set();
        for (const line of out.split(/\r?\n/)) {
            if (!/LISTEN/i.test(line)) continue;
            const parts = line.trim().split(/\s+/);
            const local = parts[1] || '';
            if (!local.endsWith(`:${port}`) && !local.endsWith(`]:${port}`)) {
                continue;
            }
            const pid = Number(parts[parts.length - 1]);
            if (Number.isFinite(pid) && pid > 0) pids.add(pid);
        }
        return [...pids];
    } catch {
        return [];
    }
}

/** Fallback Unix: `ss -lptn 'sport = :PORT'`. */
function listListenPidsSs(port) {
    try {
        const out = execFileSync(
            'ss',
            ['-lptn', `sport = :${port}`],
            { encoding: 'utf8' },
        );
        /** @type {Set<number>} */
        const pids = new Set();
        for (const m of out.matchAll(/pid=(\d+)/g)) {
            const n = Number(m[1]);
            if (Number.isFinite(n) && n > 0) pids.add(n);
        }
        return [...pids];
    } catch {
        return [];
    }
}

/**
 * True jika CommandLine proses adalah orphan Vite/API repo ini.
 * @param {string} cmd
 */
function isRepoDevCommand(cmd) {
    const c = cmd.replace(/\\/g, '/').toLowerCase();
    if (!c.includes(repoNeedle)) return false;
    // Jangan sentuh skrip stop/all yang sedang jalan.
    if (c.includes('script/dev-free-ports.mjs')) return false;
    if (c.includes('script/dev-all.mjs')) return false;
    if (c.includes('tsx') && c.includes('src/index.ts')) return true;
    if (c.includes('vite') && !c.includes('vite.config')) return true;
    if (c.includes('concurrently') && c.includes('vite,api')) return true;
    if (c.includes('concurrently') && c.includes('api,vite')) return true;
    if (c.includes('fw-integra-server') && c.includes(' run ')) return true;
    if (c.includes('fw-integra-web') && c.includes(' run ')) return true;
    return false;
}

/** PID ancestor (self → parent → …) agar tidak bunuh tree saat ini. */
function ancestorPidSet() {
    /** @type {Set<number>} */
    const skip = new Set([process.pid]);
    if (process.ppid) skip.add(process.ppid);
    if (process.platform !== 'win32') return skip;
    try {
        let pid = process.pid;
        for (let i = 0; i < 8; i += 1) {
            const out = execFileSync(
                'powershell.exe',
                [
                    '-NoProfile',
                    '-Command',
                    `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" | Select-Object -ExpandProperty ParentProcessId)`,
                ],
                { encoding: 'utf8', windowsHide: true },
            );
            const parent = Number(out.trim());
            if (!Number.isFinite(parent) || parent <= 0 || skip.has(parent)) break;
            skip.add(parent);
            pid = parent;
        }
    } catch {
        // cukup self/ppid
    }
    return skip;
}

/**
 * Orphan Vite/tsx yang macet tanpa LISTEN (ECONNREFUSED meski "tsx watch" hidup).
 * @returns {number[]}
 */
function listOrphanDevPids() {
    const skip = ancestorPidSet();
    /** @type {number[]} */
    const found = [];
    if (process.platform === 'win32') {
        try {
            const out = execFileSync(
                'powershell.exe',
                [
                    '-NoProfile',
                    '-Command',
                    'Get-CimInstance Win32_Process | Where-Object { $_.CommandLine } | ForEach-Object { "{0}`t{1}" -f $_.ProcessId, $_.CommandLine }',
                ],
                { encoding: 'utf8', windowsHide: true, maxBuffer: 20 * 1024 * 1024 },
            );
            for (const line of out.split(/\r?\n/)) {
                const tab = line.indexOf('\t');
                if (tab <= 0) continue;
                const pid = Number(line.slice(0, tab));
                const cmd = line.slice(tab + 1);
                if (!Number.isFinite(pid) || pid <= 0 || skip.has(pid)) continue;
                if (isRepoDevCommand(cmd)) found.push(pid);
            }
        } catch {
            return [];
        }
        return [...new Set(found)];
    }

    try {
        const out = execFileSync('ps', ['-eo', 'pid=,args='], {
            encoding: 'utf8',
            maxBuffer: 20 * 1024 * 1024,
        });
        for (const line of out.split(/\n/)) {
            const m = line.trim().match(/^(\d+)\s+(.*)$/);
            if (!m) continue;
            const pid = Number(m[1]);
            const cmd = m[2] || '';
            if (!Number.isFinite(pid) || skip.has(pid)) continue;
            if (isRepoDevCommand(cmd)) found.push(pid);
        }
    } catch {
        return [];
    }
    return [...new Set(found)];
}

/**
 * Hentikan PID (tree di Windows) — lewati proses skrip ini / ancestor.
 * @param {number[]} pids
 * @returns {number[]}
 */
function killPids(pids) {
    /** @type {number[]} */
    const killed = [];
    const self = ancestorPidSet();
    for (const pid of pids) {
        if (self.has(pid)) continue;
        try {
            if (process.platform === 'win32') {
                execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
                    stdio: 'ignore',
                    windowsHide: true,
                });
            } else {
                try {
                    process.kill(pid, 'SIGTERM');
                } catch {
                    process.kill(pid, 'SIGKILL');
                }
            }
            killed.push(pid);
        } catch {
            // sudah mati / tidak berhak
        }
    }
    return killed;
}

/**
 * Bebaskan daftar port; kembalikan ringkasan untuk log.
 * @param {number[]} ports
 */
export function freePorts(ports) {
    /** @type {{ port: number, pids: number[] }[]} */
    const summary = [];
    const uniquePorts = [...new Set(ports.filter((p) => p > 0))];
    for (const port of uniquePorts) {
        const pids = listListenPids(port);
        if (pids.length === 0) continue;
        const killed = killPids(pids);
        if (killed.length > 0) summary.push({ port, pids: killed });
    }
    return summary;
}

/**
 * Hentikan orphan Vite/API repo ini (termasuk yang macet tanpa bind port).
 * @returns {number[]}
 */
export function killOrphanDevProcesses() {
    return killPids(listOrphanDevPids());
}

/**
 * Port yang dibebaskan: API + Vite + beberapa fallback Vite ("trying another one").
 * @param {{ vitePort: number, apiPort: number }} ports
 * @param {number} [viteFallbackCount]
 */
export function portsToFree(ports, viteFallbackCount = 5) {
    const list = [ports.apiPort];
    for (let i = 0; i < viteFallbackCount; i += 1) {
        list.push(ports.vitePort + i);
    }
    return list;
}

/** Stop penuh: port + orphan cmdline. */
export async function stopDevServers() {
    const ports = loadDevPorts();
    const targets = portsToFree(ports);
    console.log(
        `[dev-stop] Bebaskan port Vite ${ports.vitePort}(+fallback) & API ${ports.apiPort}…`,
    );
    const summary = freePorts(targets);
    if (summary.length === 0) {
        console.log('[dev-stop] Tidak ada proses LISTEN di port target.');
    } else {
        for (const row of summary) {
            console.log(
                `[dev-stop] Port ${row.port}: hentikan PID ${row.pids.join(', ')}`,
            );
        }
    }
    const orphans = killOrphanDevProcesses();
    if (orphans.length > 0) {
        console.log(
            `[dev-stop] Orphan Vite/API: hentikan PID ${orphans.join(', ')}`,
        );
    } else {
        console.log('[dev-stop] Tidak ada orphan Vite/API (cmdline).');
    }
    if (summary.length > 0 || orphans.length > 0) {
        await sleep(500);
    }
    return { ports, summary, orphans };
}

/** Entry CLI. */
async function main() {
    await stopDevServers();
}

const isDirect =
    Boolean(process.argv[1]) &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirect) {
    await main();
}
