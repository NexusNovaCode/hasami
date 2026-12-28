// ffmpeg and ffprobe: find them, probe media, run with progress.
import fs from 'node:fs';
import path from 'node:path';
import { run, runOk, which } from './util.js';

// The last filter before encoding a finished video: standard range (limited, BT.709),
// tagged so players and platforms read the colours right.
export const LIMITED_RANGE =
  'scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,' +
  'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709';

// Homebrew's plain "ffmpeg" has no libass (captions); "ffmpeg-full" does but is not put on PATH.
const BREW_FULL = ['/opt/homebrew/opt/ffmpeg-full/bin', '/usr/local/opt/ffmpeg-full/bin'];
function brewFull(name) {
  if (process.platform !== 'darwin') return null;
  for (const dir of BREW_FULL) if (fs.existsSync(path.join(dir, name))) return path.join(dir, name);
  return null;
}

export function ffmpegPath() {
  return process.env.HASAMI_FFMPEG || brewFull('ffmpeg') || which('ffmpeg');
}
export function ffprobePath() {
  return process.env.HASAMI_FFPROBE || brewFull('ffprobe') || which('ffprobe');
}

export function requireFfmpeg() {
  const ff = ffmpegPath();
  const fp = ffprobePath();
  if (!ff || !fp) {
    throw new Error(
      'ffmpeg was not found. Install it, then run "hasami doctor":\n' +
        '  Windows: winget install Gyan.FFmpeg\n  macOS:   brew install ffmpeg-full\n  Linux:   sudo apt install ffmpeg'
    );
  }
  return { ffmpeg: ff, ffprobe: fp };
}

let versionCache = null;
export async function ffmpegVersion() {
  if (versionCache) return versionCache;
  const { ffmpeg } = requireFfmpeg();
  const res = await run(ffmpeg, ['-hide_banner', '-version']);
  const m = res.out.match(/ffmpeg version (\S+)/);
  const major = m ? parseInt(m[1].replace(/^n/, ''), 10) : NaN;
  const filters = await run(ffmpeg, ['-hide_banner', '-filters']);
  const has = (name) => new RegExp(`\\s${name}\\s`).test(filters.out);
  versionCache = {
    raw: m ? m[1] : 'unknown',
    major: Number.isFinite(major) ? major : 0,
    ass: has('ass'),
    loudnorm: has('loudnorm'),
    sidechain: has('sidechaincompress'),
  };
  return versionCache;
}

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif']);
const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus']);
const VIDEO_EXT = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v', '.mts']);

/** A video the person brought, not one Hasami made for this project (its scenes and graphics). */
export const isFootage = (name) => mediaKind(name) === 'video' && !/^(scenes-\d+|graphic-[0-9a-f]+)\.mp4$/.test(name);

export function mediaKind(file) {
  const ext = path.extname(file).toLowerCase();
  if (IMAGE_EXT.has(ext)) return 'image';
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (VIDEO_EXT.has(ext)) return 'video';
  return 'other';
}

/** Facts about one media file: kind, duration, size as displayed (rotation applied), fps, audio. */
export async function probe(file) {
  const { ffprobe } = requireFfmpeg();
  const res = await runOk(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const data = JSON.parse(res.out);
  const v = (data.streams || []).find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  const a = (data.streams || []).find((s) => s.codec_type === 'audio');
  let kind = mediaKind(file);
  let width = v?.width || 0;
  let height = v?.height || 0;
  let rotation = 0;
  if (v) {
    const side = (v.side_data_list || []).find((s) => s.rotation !== undefined);
    rotation = Number(side?.rotation ?? v.tags?.rotate ?? 0) || 0;
    if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
  }
  let fps = 0;
  if (v?.avg_frame_rate && v.avg_frame_rate !== '0/0') {
    const [n, d] = v.avg_frame_rate.split('/').map(Number);
    fps = d ? n / d : n;
  }
  const duration = Number(data.format?.duration || v?.duration || a?.duration || 0) || 0;
  if (kind === 'other') kind = v ? (duration > 0.2 ? 'video' : 'image') : a ? 'audio' : 'other';
  return {
    kind,
    duration: kind === 'image' ? 0 : duration,
    width,
    height,
    fps: Math.round(fps * 1000) / 1000,
    rotation,
    hasVideo: Boolean(v),
    hasAudio: Boolean(a),
    codec: v?.codec_name || a?.codec_name || '',
  };
}

/**
 * Run ffmpeg. `total` (seconds of output) lets us report progress from 0 to 1.
 * opts: cwd, onProgress(fraction), signal, timeout
 */
export async function ffmpeg(args, opts = {}) {
  const { ffmpeg: bin } = requireFfmpeg();
  const full = ['-hide_banner', '-y', '-nostdin', ...(opts.total ? ['-progress', 'pipe:1', '-nostats'] : []), ...args];
  let buf = '';
  const res = await run(bin, full, {
    cwd: opts.cwd,
    signal: opts.signal,
    timeout: opts.timeout,
    onStdout: opts.total
      ? (chunk) => {
          buf += chunk;
          const lines = buf.split('\n');
          buf = lines.pop();
          for (const line of lines) {
            const m = line.match(/^out_time_(?:us|ms)=(\d+)/);
            if (m) opts.onProgress?.(Math.min(1, Number(m[1]) / 1e6 / opts.total));
          }
        }
      : undefined,
  });
  if (res.code !== 0) {
    const tail = res.err.trim().split('\n').slice(-14).join('\n');
    throw new Error(`ffmpeg failed${res.killed ? ' (stopped)' : ` (exit ${res.code})`}\n${tail}`);
  }
  return res;
}

/** Run ffmpeg for its log (measurement filters print results to stderr). Never throws on warnings. */
export async function ffmpegLog(args, opts = {}) {
  const { ffmpeg: bin } = requireFfmpeg();
  const res = await run(bin, ['-hide_banner', '-nostdin', ...args], opts);
  return res.err + res.out;
}
