// Graphics over footage: scenes from the kit (a number counting up, a labelled object, a flow, a list), drawn at the
// size of the place they cover and laid over the speaker as overlays. The plan says what and when; this draws them.
import crypto from 'node:crypto';
import path from 'node:path';
import { renderScenes, validateScenes } from './scenes.js';
import { exists } from './util.js';

const LAYOUTS = ['top', 'bottom', 'full'];
const MAX_GRAPHICS = 10;

/** The frame a graphic is drawn at: the whole picture, or the half it covers. */
function regionFor(layout, format) {
  if (layout === 'full') return { ...format };
  return { ...format, height: Math.round(format.height / 2 / 2) * 2 };
}

/**
 * Draw a plan's `graphics` and return the overlays that show them, plus findings.
 * Each graphic: { at, dur, layout: "top" | "bottom" | "full", scene: { type, ... } } with `at` in output seconds.
 * Files are named by what they draw, so a revision that keeps a graphic does not draw it again.
 */
export async function drawGraphics(projectDir, graphics, ctx, opts = {}) {
  const findings = [];
  const overlays = [];
  const list = Array.isArray(graphics) ? graphics.slice(0, MAX_GRAPHICS) : [];
  if (Array.isArray(graphics) && graphics.length > MAX_GRAPHICS)
    findings.push({
      level: 'warn',
      code: 'graphics_too_many',
      message: `Only the first ${MAX_GRAPHICS} graphics are drawn.`,
    });
  const style = ctx.style.values;
  for (const [i, g] of list.entries()) {
    const label = `graphic ${i + 1}`;
    const layout = LAYOUTS.includes(g?.layout) ? g.layout : 'top';
    const dur = Math.min(8, Math.max(1.2, Number(g?.dur) || 3));
    const at = Math.max(0, Number(g?.at) || 0);
    if (!g?.scene || typeof g.scene !== 'object') {
      findings.push({ level: 'warn', code: 'graphic_empty', message: `${label}: no scene, left out.` });
      continue;
    }
    // A graphic is one scene that starts with it; captions are drawn over the whole video, not inside it.
    const format = regionFor(layout, style.format);
    const sceneStyle = {
      ...style,
      captions: { ...style.captions, enabled: layout === 'full' && style.captions?.enabled !== false },
    };
    const checked = validateScenes([{ ...g.scene, at: 0 }], dur, ctx.media, sceneStyle);
    for (const f of checked.findings) findings.push({ ...f, message: `${label}: ${f.message}` });
    if (!checked.scenes.length) continue;
    const key = crypto
      .createHash('sha1')
      .update(
        JSON.stringify({ s: checked.scenes, dur, w: format.width, h: format.height, t: style.scenes?.theme || {} })
      )
      .digest('hex')
      .slice(0, 10);
    const name = `graphic-${key}.mp4`;
    const out = path.join(projectDir, 'media', name);
    if (!exists(out)) {
      opts.onStart?.(i, list.length);
      await renderScenes(
        checked.scenes,
        { projectDir, media: ctx.media, style: sceneStyle, format, duration: dur, out, draft: false },
        { signal: opts.signal }
      );
    }
    overlays.push({ src: name, at, dur, layout, hide_captions: false });
  }
  return { overlays, findings };
}
