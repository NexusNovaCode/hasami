// Hand the cut to a finishing program. A CMX 3600 EDL carries the cuts: which stretch of which file, in what order.
// Captions, pictures, zooms and the mix do not travel in an EDL.

function timecode(seconds, fps) {
  const f = Math.round(seconds * fps);
  const base = Math.round(fps);
  const ff = f % base;
  const s = Math.floor(f / base);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}:${two(ff)}`;
}

export function exportEdl(edit, media, title = 'Hasami') {
  const fps = edit.format.fps;
  const lines = [`TITLE: ${title}`, 'FCM: NON-DROP FRAME', ''];
  let n = 0;
  for (const clip of edit.clips) {
    if (media[clip.src]?.kind !== 'video') continue;
    n++;
    const reel =
      clip.src
        .replace(/\.[^.]+$/, '')
        .replace(/[^A-Za-z0-9_]/g, '_')
        .slice(0, 32) || 'AX';
    lines.push(
      `${String(n).padStart(3, '0')}  ${reel} AA/V  C        ${timecode(clip.in, fps)} ${timecode(clip.out, fps)} ${timecode(clip.t0, fps)} ${timecode(clip.t1, fps)}`
    );
    lines.push(`* FROM CLIP NAME: ${clip.src}`);
    if (clip.note) lines.push(`* COMMENT: ${clip.note}`);
    lines.push('');
  }
  return lines.join('\n');
}
