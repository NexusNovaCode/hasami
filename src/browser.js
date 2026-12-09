// Draws scenes with the browser already on the machine (Chrome, Edge, Chromium, Brave), frame by frame.
// No extra install: we start it hidden, speak its debugging protocol over a WebSocket, and pipe frames to ffmpeg.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LIMITED_RANGE, requireFfmpeg } from './ffmpeg.js';
import { exists, IS_WIN, which } from './util.js';

export function findBrowser() {
  if (process.env.HASAMI_BROWSER && exists(process.env.HASAMI_BROWSER)) return process.env.HASAMI_BROWSER;
  const candidates = [];
  if (IS_WIN) {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(
      Boolean
    )) {
      candidates.push(
        path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(base, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        path.join(base, 'Chromium', 'Application', 'chrome.exe')
      );
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
    );
  }
  for (const name of [
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
    'microsoft-edge',
    'brave-browser',
    'chrome',
  ]) {
    const found = which(name);
    if (found) candidates.push(found);
  }
  return candidates.find(exists) || null;
}

function connect(url) {
  return new Promise((resolve, reject) => {
    if (typeof WebSocket === 'undefined') return reject(new Error('Drawing scenes needs Node.js 22 or newer.'));
    const ws = new WebSocket(url);
    let id = 0;
    const waiting = new Map();
    const events = new Map();
    ws.addEventListener('open', () =>
      resolve({
        send(method, params = {}) {
          const n = ++id;
          ws.send(JSON.stringify({ id: n, method, params }));
          return new Promise((res, rej) => waiting.set(n, { res, rej, method }));
        },
        once(name) {
          return new Promise((res) => events.set(name, res));
        },
        close: () => ws.close(),
      })
    );
    // A browser that dies mid-request must not leave a caller waiting forever.
    ws.addEventListener('close', () => {
      for (const w of waiting.values()) w.rej(new Error('The browser closed.'));
      waiting.clear();
    });
    ws.addEventListener('error', () => reject(new Error('Could not talk to the browser.')));
    ws.addEventListener('message', (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && waiting.has(msg.id)) {
        const w = waiting.get(msg.id);
        waiting.delete(msg.id);
        if (msg.error) w.rej(new Error(`${w.method}: ${msg.error.message}`));
        else w.res(msg.result);
      } else if (msg.method && events.has(msg.method)) {
        events.get(msg.method)(msg.params);
        events.delete(msg.method);
      }
    });
  });
}

/**
 * Record a page as video. The page must define window.__seek(seconds), drawing that exact moment
 * (it may return a promise). The same page and time always give the same frame.
 * opts: width, height, fps, duration, out, data (set as window.__data before the page's scripts), onProgress, signal
 */
export async function recordPage(pageFile, opts) {
  const browser = findBrowser();
  if (!browser)
    throw new Error(
      'Drawing scenes needs Chrome, Edge, Chromium or Brave on this computer. Install one, or set HASAMI_BROWSER to its path.'
    );
  const { ffmpeg } = requireFfmpeg();
  const { width, height, fps, duration, out } = opts;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-browser-'));
  const child = spawn(
    browser,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--mute-audio',
      '--disable-extensions',
      '--force-device-scale-factor=1',
      '--allow-file-access-from-files',
      `--window-size=${width},${height}`,
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true }
  );
  child.on('error', () => {}); // reported below as "The browser did not start."
  let enc = null;
  let cdp = null;
  const stop = () => {
    try {
      cdp?.close();
    } catch {
      /* already closed */
    }
    child.kill();
    enc?.kill();
  };
  opts.signal?.addEventListener('abort', stop, { once: true });
  let done = null;
  try {
    // The browser writes the port it chose into its profile folder.
    const portFile = path.join(profile, 'DevToolsActivePort');
    let port = null;
    for (let i = 0; i < 150 && !port; i++) {
      await new Promise((r) => setTimeout(r, 100));
      if (exists(portFile)) port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
    }
    if (!port) throw new Error('The browser did not start.');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = targets.find((t) => t.type === 'page');
    cdp = await connect(page.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    if (opts.data !== undefined)
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `window.__data = ${JSON.stringify(opts.data)};`,
      });
    const loaded = cdp.once('Page.loadEventFired');
    await cdp.send('Page.navigate', { url: pathToFileURL(pageFile).href });
    await loaded;
    const ready = await cdp.send('Runtime.evaluate', {
      expression:
        '(async () => { if (window.__ready) await window.__ready; if (document.fonts) await document.fonts.ready; return typeof window.__seek; })()',
      awaitPromise: true,
      returnByValue: true,
    });
    if (ready.result?.value !== 'function') throw new Error('The scene page does not define window.__seek(seconds).');

    enc = spawn(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-c:v',
        'mjpeg',
        '-framerate',
        String(fps),
        '-i',
        'pipe:0',
        '-vf',
        LIMITED_RANGE,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(fps),
        '-movflags',
        '+faststart',
        out,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true }
    );
    let encErr = '';
    enc.stderr.on('data', (d) => (encErr += d));
    done = new Promise(
      (res, rej) =>
        enc.on('error', (e) => rej(new Error('Could not start ffmpeg: ' + e.message))) &&
        enc.on('close', (code) =>
          code === 0
            ? res()
            : rej(new Error('ffmpeg could not encode the scenes: ' + encErr.trim().split('\n').slice(-3).join(' ')))
        )
    );
    done.catch(() => {}); // handled by the await below; a stop before it must not crash the process
    enc.stdin.on('error', () => {});
    const frames = Math.max(1, Math.round(duration * fps));
    for (let i = 0; i < frames; i++) {
      if (opts.signal?.aborted) throw new Error('Stopped.');
      const res = await cdp.send('Runtime.evaluate', {
        expression: `window.__seek(${(i / fps).toFixed(5)})`,
        awaitPromise: true,
      });
      if (res.exceptionDetails)
        throw new Error(
          'The scene page failed: ' +
            (res.exceptionDetails.exception?.description || res.exceptionDetails.text).split('\n')[0]
        );
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93, optimizeForSpeed: true });
      if (!enc.stdin.write(Buffer.from(shot.data, 'base64'))) await new Promise((r) => enc.stdin.once('drain', r));
      if (i % 6 === 0) opts.onProgress?.((i + 1) / frames);
    }
    enc.stdin.end();
    await done;
    opts.onProgress?.(1);
    return out;
  } finally {
    opts.signal?.removeEventListener('abort', stop);
    stop();
    // Chrome keeps files in its profile open for a moment after it exits on Windows.
    setTimeout(() => fs.rm(profile, { recursive: true, force: true }, () => {}), 800);
  }
}
