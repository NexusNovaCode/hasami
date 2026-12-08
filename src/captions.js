// Captions and titles as an ASS subtitle file, burned in by ffmpeg's libass.
import { IS_WIN } from './util.js';

function assColor(hex, alpha = 0) {
  const m = String(hex || '#FFFFFF')
    .replace('#', '')
    .match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  const [r, g, b] = m ? [m[1], m[2], m[3]] : ['FF', 'FF', 'FF'];
  const a = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  return `&H${a}${b}${g}${r}`.toUpperCase();
}

function assTime(t) {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

function esc(text) {
  return String(text).replace(/\\/g, '').replace(/[{}]/g, '').replace(/\r?\n/g, '\\N');
}

export function defaultFont() {
  if (IS_WIN) return 'Segoe UI';
  if (process.platform === 'darwin') return 'Helvetica Neue';
  return 'DejaVu Sans';
}

/**
 * The bottom margin for a caption: 0 keeps the style's own, but while a top or bottom half-screen panel is up and the
 * caption would land on it, the words move to the speaker's side of the seam so they never sit on the panel's text.
 */
export function seamMargin(cap, panels, { height, capSize, capMarginV }) {
  const half = height / 2;
  const gap = Math.round(height * 0.02);
  const capBottom = height - capMarginV; // where the words end, from the top
  const capTop = capBottom - capSize * 2.4; // room for two lines
  for (const p of panels) {
    if (p.layout !== 'top' && p.layout !== 'bottom') continue;
    if (!(cap.at < p.at + p.dur && p.at < cap.at + cap.dur)) continue;
    if (p.layout === 'bottom' && capBottom > half) return Math.round(half + gap);
    if (p.layout === 'top' && capTop < half) return Math.round(half - gap - capSize * 2.4);
  }
  return 0;
}

/**
 * captions: [{at, dur, parts:[{text, emph}]}], titles: [{at, dur, text, pos}],
 * panels: [{at, dur, layout}] the overlays, so captions can step around half-screen ones.
 */
export function buildAss({ width, height, captions = [], titles = [], panels = [], style }) {
  const c = style.captions;
  const t = style.titles;
  const capSize = Math.round(height * (c.size || 0.05));
  const titleSize = Math.round(height * (t.size || 0.062));
  const outline = Math.max(1, Math.round(height * (c.outline_width ?? 0.0035) * 10) / 10);
  const shadow = Math.round(height * (c.shadow ?? 0.002) * 10) / 10;
  const side = Math.round(width * 0.07);
  const capMarginV = Math.round(height * (1 - (c.y ?? 0.7)));
  const font = c.font || defaultFont();
  const titleFont = t.font || font;
  const bold = c.bold === false ? 0 : -1;
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    // `box`: the words on a dark band instead of an outline, so they read over any picture (a hex colour; `box_alpha`
    // is how see-through it is, 0 solid to 1 clear). libass draws the band square-cornered.
    /^#[0-9a-f]{6}$/i.test(c.box || '')
      ? `Style: Cap,${font},${capSize},${assColor(c.color)},${assColor(c.color)},${assColor(c.box, c.box_alpha ?? 0.3)},${assColor(c.box, c.box_alpha ?? 0.3)},${bold},0,0,0,100,100,0,0,3,${Math.round(height * 0.008)},0,2,${side},${side},${capMarginV},1`
      : `Style: Cap,${font},${capSize},${assColor(c.color)},${assColor(c.color)},${assColor(c.outline)},${assColor('#000000', 0.45)},${bold},0,0,0,100,100,0,0,1,${outline},${shadow},2,${side},${side},${capMarginV},1`,
    `Style: Title,${titleFont},${titleSize},${assColor(t.color)},${assColor(t.color)},${assColor(t.outline)},${assColor('#000000', 0.45)},-1,0,0,0,100,100,0,0,1,${outline * 1.2},${shadow},8,${side},${side},${Math.round(height * (t.y ?? 0.15))},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const accent = assColor(c.accent).replace('&H00', '&H');
  const base = assColor(c.color).replace('&H00', '&H');
  for (const cap of captions) {
    const fade = Math.min(90, Math.round((cap.dur * 1000) / 4));
    const pop = c.pop === false ? '' : `\\fscx92\\fscy92\\t(0,110,\\fscx100\\fscy100)`;
    const body = cap.parts.map((p) => (p.emph ? `{\\c${accent}&}${esc(p.text)}{\\c${base}&}` : esc(p.text))).join(' ');
    const mv = seamMargin(cap, panels, { height, capSize, capMarginV });
    lines.push(
      `Dialogue: 1,${assTime(cap.at)},${assTime(cap.at + cap.dur)},Cap,,0,0,${mv},,{\\fad(${fade},${Math.min(60, fade)})${pop}}${body}`
    );
  }
  for (const ti of titles) {
    const an = ti.pos === 'center' ? 5 : ti.pos === 'bottom' ? 2 : 8;
    const mv =
      ti.pos === 'bottom' ? Math.round(height * 0.2) : ti.pos === 'center' ? 0 : Math.round(height * (t.y ?? 0.15));
    lines.push(
      `Dialogue: 2,${assTime(ti.at)},${assTime(ti.at + ti.dur)},Title,,0,0,${mv},,{\\an${an}\\fad(140,140)\\blur0.4}${esc(ti.text)}`
    );
  }
  return lines.join('\n') + '\n';
}

/**
 * Big words behind the speaker: each backdrop item is one or two words, huge, in the accent colour, placed in the
 * upper part of the frame so the speaker's head and shoulders cover part of it. Drawn on the background layer, under
 * the cut-out speaker, so it only exists when the video has a matte.
 * item: { text, at, dur, color?, y? } with y the top of the words as a fraction of the height.
 */
export function buildBackdropAss({ width, height, items = [], style }) {
  const c = style?.captions || {};
  const font = c.font || defaultFont();
  const lines = items.map((b) => {
    const text = String(b.text || '').trim();
    const letters = Math.max(3, text.length);
    // As big as fits: about 15 % of the height for a short word, smaller for longer ones, always inside the width.
    const size = Math.round(Math.min(height * 0.15, (width * 1.7) / letters));
    const y = Math.round(height * Math.min(0.6, Math.max(0.05, Number(b.y) || 0.22)));
    const color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : c.accent || '#FFD84D';
    const fx = `{\\fs${size}\\c${assColor(color)}\\fad(140,220)\\fscx112\\fscy112\\t(0,260,\\fscx100\\fscy100)}`;
    return `Dialogue: 0,${assTime(b.at)},${assTime(b.at + b.dur)},Back,,0,0,${y},,${fx}${esc(c.uppercase === false ? text : text.toUpperCase())}`;
  });
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 2',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Back,${font},${Math.round(height * 0.12)},${assColor('#FFFFFF')},${assColor('#FFFFFF')},${assColor('#000000')},${assColor('#000000', 1)},1,0,0,0,100,100,-2,0,1,0,0,8,${Math.round(width * 0.03)},${Math.round(width * 0.03)},0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...lines,
    '',
  ].join('\n');
}
