// Small shared helpers. No dependencies.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const IS_WIN = process.platform === 'win32';

/** Where projects, your own styles and settings live. */
export function home() {
  return process.env.HASAMI_HOME || path.join(os.homedir(), 'Hasami');
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function readJson(file, fallback = undefined) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Cannot read ${file}: ${err.message}`);
  }
}

/** Atomic: written beside the target and renamed. `mode` applies from the first byte (for secrets). */
export function writeJson(file, data, mode) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}

export function readText(file, fallback = '') {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return fallback;
  }
}

export function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

export function copyDir(src, dst) {
  fs.cpSync(src, dst, { recursive: true });
}

export function slug(text, fallback = 'untitled') {
  const s = String(text || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48)
    .replace(/^-|-$/g, '');
  return s || fallback;
}

/** A file name that is safe to store: no folders, no odd characters. */
export function safeName(name) {
  const base = path
    .basename(String(name || 'file'))
    .replace(/[^\w.\- ]+/g, '_')
    .replace(/^\.+/, '');
  return base.slice(0, 120) || 'file';
}

/** True when `child` is inside `parent` (after resolving both). */
export function inside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function round(n, places = 3) {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

export function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function fmtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}

let whichCache = new Map();
/** Find a program on PATH. Returns its path or null. */
export function which(cmd) {
  if (whichCache.has(cmd)) return whichCache.get(cmd);
  const exts = IS_WIN ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  let found = null;
  outer: for (const dir of dirs) {
    for (const ext of exts) {
      for (const candidate of new Set([cmd + ext, cmd + ext.toLowerCase()])) {
        const full = path.join(dir, candidate);
        try {
          if (fs.statSync(full).isFile()) {
            found = full;
            break outer;
          }
        } catch {
          /* keep looking */
        }
      }
    }
  }
  whichCache.set(cmd, found);
  return found;
}
export function clearWhichCache() {
  whichCache = new Map();
}

function needsShell(file) {
  return IS_WIN && /\.(cmd|bat)$/i.test(file);
}

function winQuote(arg) {
  // cmd.exe quoting for .cmd shims. Arguments we pass are flags and paths we built ourselves.
  if (/^[\w.\-/\\:=@]+$/.test(arg)) return arg;
  return `"${String(arg).replace(/"/g, '""')}"`;
}

/**
 * Run a program and collect its output.
 * opts: cwd, input (string for stdin), timeout (ms), env, onStdout(chunk), onStderr(chunk), signal
 */
export function run(file, args = [], opts = {}) {
  return new Promise((resolve, reject) => {
    const shell = needsShell(file);
    const child = opts.shell
      ? spawn(file, { cwd: opts.cwd, env: opts.env || process.env, shell: true, windowsHide: true })
      : shell
        ? spawn([winQuote(file), ...args.map(winQuote)].join(' '), {
            cwd: opts.cwd,
            env: opts.env || process.env,
            shell: true,
            windowsHide: true,
          })
        : spawn(file, args, { cwd: opts.cwd, env: opts.env || process.env, windowsHide: true });
    let out = '';
    let err = '';
    let timer = null;
    let killed = false;
    const kill = () => {
      // Never signal a PID after its process is gone: Windows reuses PIDs.
      if (child.exitCode !== null || child.signalCode !== null) return;
      killed = true;
      if (IS_WIN && child.pid) {
        // A plain kill leaves grandchildren (ffmpeg under a .cmd shim) running on Windows.
        spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true });
      } else {
        child.kill('SIGKILL');
      }
    };
    if (opts.timeout) timer = setTimeout(kill, opts.timeout);
    const forget = () => opts.signal?.removeEventListener('abort', kill);
    if (opts.signal?.aborted) queueMicrotask(kill);
    else opts.signal?.addEventListener('abort', kill, { once: true });
    child.stdout.on('data', (d) => {
      const s = d.toString();
      out += s;
      opts.onStdout?.(s);
    });
    child.stderr.on('data', (d) => {
      const s = d.toString();
      err += s;
      if (err.length > 400000) err = err.slice(-200000);
      opts.onStderr?.(s);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      forget();
      reject(new Error(`Could not start ${path.basename(file)}: ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      forget();
      resolve({ code: killed ? -1 : code, out, err, killed });
    });
    if (opts.input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(opts.input);
    } else {
      child.stdin.end();
    }
  });
}

/** Run and throw a readable error when the program fails. */
export async function runOk(file, args, opts = {}) {
  const res = await run(file, args, opts);
  if (res.code !== 0) {
    const tail = (res.err || res.out).trim().split('\n').slice(-12).join('\n');
    throw new Error(
      `${path.basename(file)} failed${res.killed ? ' (stopped: time limit)' : ` (exit ${res.code})`}\n${tail}`
    );
  }
  return res;
}

export function nowIso() {
  return new Date().toISOString();
}

/** One signal that fires on the person's Stop or after `ms`, whichever comes first. For every fetch. */
export function deadline(signal, ms) {
  const limit = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, limit]) : limit;
}

/** Pull the first JSON object out of a model's reply (it may be wrapped in prose or a code fence). */
export function extractJson(text) {
  if (!text) throw new Error('The model returned an empty reply.');
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [];
  if (fence) candidates.push(fence[1]);
  candidates.push(text);
  for (const c of candidates) {
    const start = c.indexOf('{');
    if (start === -1) continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < c.length; i++) {
      const ch = c[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(c.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  throw new Error('The model did not return valid JSON. First 300 characters: ' + text.slice(0, 300));
}
