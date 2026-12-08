// Cutting the subject out of footage: a matte per video, so words and pictures can sit behind the speaker and the
// background can be blurred. Hasami ships no matting model. The person (or their agent) installs the tool they choose
// from docs/MATTING.md, which says each tool's licence and whether it is free for commercial work, and tells Hasami how
// to run it. Nothing is uploaded.
import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from './config.js';
import { ffmpegPath, ffprobePath } from './ffmpeg.js';
import { ensureDir, exists, ROOT, run } from './util.js';

/**
 * Config "matte.command": the command to run, with {in}, {out}, {ffmpeg}, {ffprobe} and {hasami} (this repository)
 * filled in. It must write a grey video the size and length of {in}, white where the subject is.
 * A matte can also be put there by hand: media/.mattes/<video name>.matte.mp4.
 */
export function matteTool() {
  const cmd = getConfig().matte?.command;
  return typeof cmd === 'string' && cmd.includes('{in}') && cmd.includes('{out}') ? { command: cmd } : null;
}

export function matteStatus() {
  return matteTool()
    ? { ready: true, label: 'your matte tool (matte.command)' }
    : {
        ready: false,
        label: 'not set up',
        hint: 'Words behind the speaker and background blur need a matte tool: docs/MATTING.md lists the options and their licences.',
      };
}

/** Where a video's matte lives: hidden beside the media, so it is never listed as media itself. */
export function mattePath(projectDir, mediaName) {
  return path.join(projectDir, 'media', '.mattes', `${mediaName}.matte.mp4`);
}

/** The mattes that exist for the given videos, by media name. */
export function existingMattes(projectDir, names) {
  const out = {};
  for (const n of names) if (exists(mattePath(projectDir, n))) out[n] = mattePath(projectDir, n);
  return out;
}

/** Split a command line into program and arguments, keeping quoted parts together. */
function splitCommand(line) {
  return (line.match(/"[^"]*"|\S+/g) || []).map((p) => p.replace(/^"|"$/g, ''));
}

/** Make (or reuse) the matte of one video with the person's tool. Returns its path. */
export async function makeMatte(projectDir, mediaName, { signal } = {}) {
  const src = path.join(projectDir, 'media', mediaName);
  const out = mattePath(projectDir, mediaName);
  // A matte is reused while it is newer than its video.
  if (exists(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) return out;
  const tool = matteTool();
  if (!tool) throw new Error('No matte tool is set up: docs/MATTING.md says how.');
  ensureDir(path.dirname(out));
  const part = `${out}.part.mp4`;
  const fill = { in: src, out: part, ffmpeg: ffmpegPath(), ffprobe: ffprobePath(), hasami: ROOT };
  // Placeholders are filled after splitting, so a path with spaces stays one argument.
  const [cmd, ...args] = splitCommand(tool.command).map((p) =>
    p.replace(/\{(in|out|ffmpeg|ffprobe|hasami)\}/g, (_, k) => fill[k])
  );
  const res = await run(cmd, args, { signal, timeout: 2 * 60 * 60 * 1000 });
  if (res.code !== 0 || !exists(part)) {
    fs.rmSync(part, { force: true });
    const said = (res.err || res.out).trim().split('\n').slice(-2).join(' ');
    throw new Error(`The matte tool failed on ${mediaName}: ${said}`);
  }
  fs.renameSync(part, out);
  return out;
}
