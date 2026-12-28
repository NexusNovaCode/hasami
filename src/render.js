// Turn an edit plan into one ffmpeg run: cut, frame, overlay, caption, mix, level.
import fs from 'node:fs';
import path from 'node:path';
import { buildAss, buildBackdropAss } from './captions.js';
import { ffmpeg, ffmpegVersion, LIMITED_RANGE } from './ffmpeg.js';
import { buildCaptions, outputWords } from './plan.js';
import { ensureDir } from './util.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const f = (n) =>
  Number(n)
    .toFixed(4)
    .replace(/\.?0+$/, '') || '0';

/** Scale-and-crop numbers so a source fills the frame at a zoom, looking at a focus point. */
function cover(src, W, H, zoom) {
  const s = Math.max(W / src.width, H / src.height) * zoom;
  return { sw: even(Math.ceil(src.width * s)), sh: even(Math.ceil(src.height * s)) };
}

function cropExpr(W, H, fx, fy) {
  return `crop=${W}:${H}:x='min(max(${f(fx)}*in_w-${W / 2}\\,0)\\,in_w-${W})':y='min(max(${f(fy)}*in_h-${H / 2}\\,0)\\,in_h-${H})'`;
}

/**
 * One clip's picture, framed for the output. The same chain frames a clip's matte (`input`, `label`, `pix`), so the
 * cut-out follows every trim, zoom and crop of the footage exactly.
 */
function clipVideo(i, clip, src, W, H, fps, { input = `${i}:v`, label = `v${i}`, pix = 'yuv420p' } = {}) {
  const dur = clip.t1 - clip.t0;
  const pre = `[${input}]fps=${fps},setpts=PTS-STARTPTS`;
  const post = `setsar=1,format=${pix},trim=0:${f(dur)},setpts=PTS-STARTPTS[${label}]`;
  if (clip.fit === 'blur') {
    const fit = Math.min(W / src.width, H / src.height);
    const fw = even(src.width * fit);
    const fh = even(src.height * fit);
    const bg = cover(src, W, H, 1.08);
    return (
      `${pre},split=2[b${i}][f${i}];` +
      `[b${i}]scale=${even(bg.sw / 4)}:${even(bg.sh / 4)},boxblur=6:2,scale=${bg.sw}:${bg.sh},crop=${W}:${H},eq=brightness=-0.08[bb${i}];` +
      `[f${i}]scale=${fw}:${fh}[ff${i}];[bb${i}][ff${i}]overlay=(W-w)/2:(H-h)/2,${post}`
    );
  }
  const [fx, fy] = clip.focus;
  if (typeof clip.zoom === 'object') {
    // A slow push, the way Studio-Core does it: framed once at the smaller zoom, then zoomed about the focus point
    // at fractions of a pixel, on an ease that starts and ends at rest (smootherstep). Whole-pixel steps judder.
    const lo = Math.min(clip.zoom.from, clip.zoom.to);
    const { sw, sh } = cover(src, W, H, lo);
    const px = clamp((fx * sw - clamp(fx * sw - W / 2, 0, sw - W)) / W, 0, 1);
    const py = clamp((fy * sh - clamp(fy * sh - H / 2, 0, sh - H)) / H, 0, 1);
    const a = clip.zoom.from / lo;
    const u = `clip(in/${f(Math.max(1, dur * fps))}\\,0\\,1)`;
    const k = `(${f(a)}+(${f(clip.zoom.to / lo - a)})*pow(${u}\\,3)*(${u}*(6*${u}-15)+10))`;
    const x0 = `${f(px)}*W*(1-1/${k})`;
    const y0 = `${f(py)}*H*(1-1/${k})`;
    const persp =
      `perspective=x0='${x0}':y0='${y0}':x1='${x0}+W/${k}':y1='${y0}':x2='${x0}':y2='${y0}+H/${k}'` +
      `:x3='${x0}+W/${k}':y3='${y0}+H/${k}':interpolation=cubic:eval=frame`;
    return `${pre},scale=${sw}:${sh}:flags=lanczos,${cropExpr(W, H, fx, fy)},${persp},${post}`;
  }
  const { sw, sh } = cover(src, W, H, clip.zoom);
  return `${pre},scale=${sw}:${sh}:flags=lanczos,${cropExpr(W, H, fx, fy)},${post}`;
}

function clipAudio(i, clip, src) {
  const dur = clip.t1 - clip.t0;
  const fade = Math.min(0.03, dur / 4);
  const tail = `afade=t=in:st=0:d=${f(fade)},afade=t=out:st=${f(dur - fade)}:d=${f(fade)}[a${i}]`;
  if (!src.hasAudio || src.kind === 'image')
    return `anullsrc=r=48000:cl=stereo,atrim=0:${f(dur)},asetpts=PTS-STARTPTS[a${i}]`;
  return `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS,volume=${f(clip.volume)},apad,atrim=0:${f(dur)},${tail}`;
}

/**
 * Build the ffmpeg arguments for a plan.
 * ctx: { projectDir, sources, transcripts, style, outDir, draft }
 */
export function buildRender(edit, ctx) {
  const scale = ctx.draft ? 0.5 : 1;
  const W = even(edit.format.width * scale);
  const H = even(edit.format.height * scale);
  const fps = edit.format.fps;
  const inputs = [];
  const graph = [];
  const ag = []; // the sound chains, kept apart so loudness can be measured without rendering the picture
  const abs = (key) => path.resolve(ctx.projectDir, ctx.sources[key].rel);

  edit.clips.forEach((clip, i) => {
    const src = ctx.sources[clip.src];
    const dur = clip.t1 - clip.t0;
    if (src.kind === 'image')
      inputs.push('-loop', '1', '-framerate', String(fps), '-t', f(dur + 0.2), '-i', abs(clip.src));
    else inputs.push('-ss', f(clip.in), '-t', f(dur + 0.25), '-i', abs(clip.src));
    graph.push(clipVideo(i, clip, src, W, H, fps));
    ag.push(clipAudio(i, clip, src));
  });
  const n = edit.clips.length;
  graph.push(`${edit.clips.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0[vcat]`);
  ag.push(`${edit.clips.map((_, i) => `[a${i}]`).join('')}concat=n=${n}:v=0:a=1[acat]`);

  let next = n;
  /** Lay overlay k on top of the picture `base`; returns the new picture's label. */
  const addOverlay = (o, k, base) => {
    const src = ctx.sources[o.src];
    const idx = next++;
    if (src.kind === 'image')
      inputs.push('-loop', '1', '-framerate', String(fps), '-t', f(o.dur + 0.2), '-i', abs(o.src));
    else inputs.push('-ss', f(o.in), '-t', f(o.dur + 0.25), '-i', abs(o.src));
    let bw = W;
    let bh = H;
    let pos = '0:0';
    if (o.layout === 'top' || o.layout === 'bottom') {
      bh = even(H / 2);
      pos = o.layout === 'top' ? '0:0' : `0:${H - bh}`;
    } else if (o.layout === 'pip') {
      bw = even(W * 0.36);
      bh = even((bw * src.height) / src.width);
      pos = `${W - bw - even(W * 0.05)}:${even(H * 0.08)}`;
    }
    const fade = Math.min(0.18, o.dur / 4);
    // A still gets a slow drift so nothing on screen is frozen.
    const drift = src.kind === 'image' ? 1.1 : 1;
    const s = Math.max(bw / src.width, bh / src.height) * drift;
    const sw = even(Math.ceil(src.width * s));
    const sh = even(Math.ceil(src.height * s));
    const [fx, fy] = o.focus;
    const crop =
      src.kind === 'image'
        ? `crop=${bw}:${bh}:x='(in_w-${bw})*(${f(fx)}*0.6+0.4*t/${f(o.dur)})':y='(in_h-${bh})*${f(fy)}'`
        : cropExpr(bw, bh, fx, fy);
    graph.push(
      `[${idx}:v]fps=${fps},setpts=PTS-STARTPTS,scale=${sw}:${sh}:flags=lanczos,${crop},setsar=1,trim=0:${f(o.dur)},format=yuva420p,` +
        `fade=t=in:st=0:d=${f(fade)}:alpha=1,fade=t=out:st=${f(o.dur - fade)}:d=${f(fade)}:alpha=1,setpts=PTS+${f(o.at)}/TB[ov${k}]`
    );
    graph.push(
      `[${base}][ov${k}]overlay=${pos}:enable='between(t,${f(o.at)},${f(o.at + o.dur)})':eof_action=pass[vo${k}]`
    );
    return `vo${k}`;
  };

  // Layers that need the speaker cut out: a blurred background, pictures and big words behind them. They exist only
  // when every video in the cut has a matte (ctx.mattes, by media name); without one nothing is put behind anyone.
  const behind = edit.overlays.map((o, k) => [o, k]).filter(([o]) => o.depth === 'behind');
  const front = edit.overlays.map((o, k) => [o, k]).filter(([o]) => o.depth !== 'behind');
  const wantsLayers = edit.backdrop.length > 0 || edit.background.blur > 0 || behind.length > 0;
  const layered =
    wantsLayers &&
    edit.clips.every((c) => ctx.sources[c.src].kind !== 'video' || c.fit === 'blur' || ctx.mattes?.[c.src]);
  let v = 'vcat';
  let backdropName = null;
  if (layered) {
    edit.clips.forEach((clip, i) => {
      const src = ctx.sources[clip.src];
      const dur = clip.t1 - clip.t0;
      if (src.kind === 'video' && clip.fit !== 'blur') {
        const idx = next++;
        inputs.push('-ss', f(clip.in), '-t', f(dur + 0.25), '-i', ctx.mattes[clip.src]);
        graph.push(clipVideo(i, clip, src, W, H, fps, { input: `${idx}:v`, label: `m${i}`, pix: 'gray' }));
      } else {
        // A picture or a letterboxed clip has no speaker to cut out: everything stays background.
        graph.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${f(dur)},format=gray[m${i}]`);
      }
    });
    graph.push(`${edit.clips.map((_, i) => `[m${i}]`).join('')}concat=n=${n}:v=1:a=0[mcat]`);
    graph.push('[vcat]split=2[bgsrc][fgsrc]');
    let bg = 'bgsrc';
    if (edit.background.blur > 0) {
      const r = Math.max(1, Math.round(edit.background.blur * 14 * (W / 1080)));
      graph.push(`[bgsrc]boxblur=${r}:2[bgblur]`);
      bg = 'bgblur';
    }
    for (const [o, k] of behind) bg = addOverlay(o, k, bg);
    if (edit.backdrop.length) {
      backdropName = 'backdrop.ass';
      fs.writeFileSync(
        path.join(ensureDir(ctx.outDir), backdropName),
        buildBackdropAss({ width: W, height: H, items: edit.backdrop, style: ctx.style })
      );
      graph.push(`[${bg}]ass=${backdropName}[bgtext]`);
      bg = 'bgtext';
    }
    graph.push('[fgsrc][mcat]alphamerge[subject]');
    graph.push(`[${bg}][subject]overlay=format=auto,format=yuv420p[vlayers]`);
    v = 'vlayers';
  }
  for (const [o, k] of layered ? front : edit.overlays.map((o, k) => [o, k])) v = addOverlay(o, k, v);

  // Captions and titles.
  const words = outputWords(edit, ctx.transcripts || {});
  const captions = buildCaptions(words, edit, ctx.style);
  let assName = null;
  if (captions.length || edit.titles.length) {
    assName = 'captions.ass';
    fs.writeFileSync(
      path.join(ensureDir(ctx.outDir), assName),
      buildAss({
        width: edit.format.width,
        height: edit.format.height,
        captions,
        titles: edit.titles,
        panels: edit.overlays,
        style: ctx.style,
      })
    );
    const fontsDir = path.join(ctx.projectDir, 'fonts');
    const fonts = fs.existsSync(fontsDir)
      ? `:fontsdir='${path.relative(ctx.outDir, fontsDir).replace(/\\/g, '/')}'`
      : '';
    graph.push(`[${v}]ass=${assName}${fonts}[vsub]`);
    v = 'vsub';
  }
  // Standard video range (BT.709, limited). A JPEG still or screenshot is full range, and
  // without this the whole render comes out full range, which some platforms reject.
  graph.push(`[${v}]${LIMITED_RANGE}[vout]`);

  // Sound: voice, optional music ducked under it, optional sounds, then level to the target.
  let a = 'acat';
  const mix = [];
  if (edit.voice) {
    const idx = next++;
    inputs.push('-i', abs(edit.voice.src));
    ag.push(
      `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${f(edit.voice.gain_db)}dB,adelay=${Math.round(edit.voice.at * 1000)}:all=1,apad,atrim=0:${f(edit.duration)}[nar]`
    );
    ag.push(`[acat][nar]amix=inputs=2:duration=first:normalize=0:dropout_transition=0[spoken]`);
    a = 'spoken';
  }
  const spoken = a;
  // The bed's level is measured, never guessed: tracks differ by 20 dB, and a fixed gain left some of them unheard.
  // `lv` holds the loudness of the voice and of this piece of the track (see render()).
  const lv = ctx.levels || {};
  const known = Number.isFinite(lv.voice) && Number.isFinite(lv.music);
  const DIP = 3.5; // how much further the bed goes down under a word than in a pause
  if (edit.music) {
    const idx = next++;
    inputs.push('-stream_loop', '-1', '-ss', f(edit.music.in), '-i', abs(edit.music.src));
    const fadeOut = Math.min(1.5, edit.duration / 3);
    ag.push(
      `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${f(edit.duration)},asetpts=PTS-STARTPTS,` +
        `volume=${f(known ? Math.max(-40, Math.min(24, lv.voice - lv.music - edit.music.under + (edit.music.duck ? DIP : 0))) : -8)}dB,${hush(edit.music.hush)}afade=t=in:st=0:d=0.4,afade=t=out:st=${f(edit.duration - fadeOut)}:d=${f(fadeOut)}[mus]`
    );
    if (edit.music.duck) {
      ag.push(`[${a}]asplit=2[voice][key]`);
      // the key is brought to one level first, so a quiet voice moves the bed as much as a loud one
      ag.push(
        `[key]volume=${f(known ? -18 - lv.voice : 0)}dB[keyed];[mus][keyed]sidechaincompress=threshold=0.045:ratio=1.6:attack=20:release=420:knee=4[musd]`
      );
      a = 'voice';
      mix.push('musd');
    } else mix.push('mus');
  }
  edit.sfx.forEach((s, k) => {
    const idx = next++;
    inputs.push('-i', abs(s.src));
    const ms = Math.round(s.at * 1000);
    ag.push(
      `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${f(s.gain_db)}dB,adelay=${ms}:all=1[sfx${k}]`
    );
    mix.push(`sfx${k}`);
  });
  if (mix.length) {
    ag.push(
      `[${a}]${mix.map((m) => `[${m}]`).join('')}amix=inputs=${mix.length + 1}:duration=first:normalize=0:dropout_transition=0[amixed]`
    );
    a = 'amixed';
  }
  return {
    inputs,
    graph: graph.join(';\n'),
    audioGraph: ag.join(';\n'),
    audioLabel: a,
    spoken,
    captions,
    words,
    width: W,
    height: H,
    assName,
    backdropName,
    layered,
    wantsLayers,
  };
}

/** The bed holding its breath: down to almost nothing inside [from, to], and back at full level the moment it ends. */
function hush(span) {
  if (!span) return '';
  const [a, b] = span;
  const down = `clip((t-${f(a)})/0.18,0,1)`,
    back = `clip((t-${f(b - 0.02)})/0.02,0,1)`;
  return `volume='1-0.92*${down}*(1-${back})':eval=frame,`;
}

/** The loudness of the voice and of the part of the track that plays under it, or null when either is silent. */
export async function measureBed(edit, ctx, opts = {}) {
  const loudness = async (args) => {
    const pass = await ffmpeg([...args, '-t', f(edit.duration), '-f', 'null', '-'], {
      cwd: ctx.outDir,
      signal: opts.signal,
    });
    return Number(JSON.parse(pass.err.slice(pass.err.lastIndexOf('{'), pass.err.lastIndexOf('}') + 1)).input_i);
  };
  const JSON_OUT = 'loudnorm=print_format=json';
  try {
    const plain = buildRender({ ...edit, music: null, sfx: [] }, ctx);
    fs.writeFileSync(
      path.join(ctx.outDir, 'graph-voice.txt'),
      `${plain.audioGraph};\n[${plain.audioLabel}]${JSON_OUT}[aout]`
    );
    const ver = await ffmpegVersion();
    const script = ver.major >= 7 ? '-/filter_complex' : '-filter_complex_script';
    const track = path.resolve(ctx.projectDir, ctx.sources[edit.music.src].rel);
    const [voice, music] = await Promise.all([
      loudness([...plain.inputs, script, 'graph-voice.txt', '-map', '[aout]']),
      loudness(['-stream_loop', '-1', '-ss', f(edit.music.in), '-i', track, '-vn', '-af', JSON_OUT]),
    ]);
    return voice > -60 && music > -70 ? { voice, music } : null;
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    return null;
  }
}

/** Render a plan. Returns { file, captions }. */
export async function render(edit, ctx, opts = {}) {
  ensureDir(ctx.outDir);
  const levels = edit.music ? await measureBed(edit, ctx, opts) : null;
  const built = buildRender(edit, { ...ctx, levels });
  const ver = await ffmpegVersion();
  if ((built.assName || built.backdropName) && !ver.ass)
    throw new Error('This ffmpeg build has no subtitle support (libass). Install a full build, or turn captions off.');
  const au = ctx.style.audio;
  const target = `I=${f(au.target_lufs)}:TP=${f(au.true_peak)}:LRA=11`;
  const scriptArg = (name) => (ver.major >= 7 ? ['-/filter_complex', name] : ['-filter_complex_script', name]);
  // Sound-only passes (fast): measure the mix, then set gain and a limiter so the file lands on the loudness target.
  // One-pass loudnorm drops into a "dynamic" mode on peaky voices and lands about 1 dB low.
  let norm = `loudnorm=${target}`;
  const measure = async (chain) => {
    fs.writeFileSync(
      path.join(ctx.outDir, 'graph-audio.txt'),
      `${built.audioGraph};\n[${built.audioLabel}]${chain}loudnorm=${target}:print_format=json[aout]`
    );
    const pass = await ffmpeg(
      [...built.inputs, ...scriptArg('graph-audio.txt'), '-map', '[aout]', '-t', f(edit.duration), '-f', 'null', '-'],
      { cwd: ctx.outDir, signal: opts.signal }
    );
    return Number(JSON.parse(pass.err.slice(pass.err.lastIndexOf('{'), pass.err.lastIndexOf('}') + 1)).input_i);
  };
  try {
    const ceiling = (10 ** ((au.true_peak - 0.5) / 20)).toFixed(4);
    // limited at four times the rate, so a peak that falls between two samples is caught too
    const chain = (g) =>
      `volume=${f(g)}dB,aresample=192000,alimiter=limit=${ceiling}:attack=5:release=80:level=false,aresample=48000`;
    const raw = await measure('');
    if (Number.isFinite(raw) && raw > -70) {
      let gain = Math.max(-30, Math.min(30, au.target_lufs - raw));
      const first = gain;
      for (let i = 0; i < 3; i++) {
        const got = await measure(chain(gain) + ',');
        if (!Number.isFinite(got) || Math.abs(au.target_lufs - got) < 0.3) break;
        // The limiter took some loudness back; push a little harder, but never crush the mix.
        gain = Math.min(first + 6, gain + (au.target_lufs - got));
      }
      norm = chain(gain);
    }
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    // Measuring failed: fall back to one-pass levelling, which is close but less exact.
  }
  fs.writeFileSync(
    path.join(ctx.outDir, 'graph.txt'),
    `${built.graph};
${built.audioGraph};
[${built.audioLabel}]${norm},aresample=48000[aout]`
  );
  const outName = opts.name || (ctx.draft ? 'draft.mp4' : 'final.mp4');
  const tmpName = `.${outName}.part.mp4`;
  const args = [
    ...built.inputs,
    ...scriptArg('graph.txt'),
    '-map',
    '[vout]',
    '-map',
    '[aout]',
    '-t',
    f(edit.duration),
    '-c:v',
    'libx264',
    '-preset',
    ctx.draft ? 'veryfast' : 'medium',
    '-crf',
    ctx.draft ? '27' : '18',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(edit.format.fps),
    '-c:a',
    'aac',
    '-b:a',
    ctx.draft ? '128k' : '192k',
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    tmpName,
  ];
  await ffmpeg(args, { cwd: ctx.outDir, total: edit.duration, onProgress: opts.onProgress, signal: opts.signal });
  const file = path.join(ctx.outDir, outName);
  fs.rmSync(file, { force: true });
  fs.renameSync(path.join(ctx.outDir, tmpName), file);
  fs.writeFileSync(path.join(ctx.outDir, 'captions.json'), JSON.stringify(built.captions));
  return { file, captions: built.captions, words: built.words };
}
