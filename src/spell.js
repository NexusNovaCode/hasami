// The written words, at the times they were heard. A transcriber hears "Parugia" where the script says "Peruggia":
// for a voice Hasami made, the script is right about the words and the transcriber is right about the times.

const key = (w) =>
  String(w)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9\u00df-\uffff]/g, '');

/** `heard` is [{ w, s, e }]; returns the same shape with the script's own words. Unchanged if the two do not match. */
export function spellAs(heard, text) {
  const said = String(text)
    .split(/\s+/)
    .filter((w) => key(w));
  const n = heard.length,
    m = said.length;
  if (!n || !m) return heard;
  const a = heard.map((x) => key(x.w)),
    b = said.map(key);
  // longest common run of words, in order
  const best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  if (best[0][0] < 0.6 * m) return heard;

  const out = [];
  let i = 0,
    j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      out.push({ ...heard[i++], w: said[j++] });
      continue;
    }
    // a stretch where they differ, up to the next word both have
    const i0 = i,
      j0 = j;
    while ((i < n || j < m) && !(i < n && j < m && a[i] === b[j])) {
      if (i < n && (j >= m || best[i + 1][j] >= best[i][j + 1])) i++;
      else j++;
    }
    const written = said.slice(j0, j);
    if (!written.length) continue; // heard, never written
    let from, to;
    if (i > i0) [from, to] = [heard[i0].s, heard[i - 1].e];
    else {
      // written, not heard: it shares the time of the word before it, or of the word after
      const near = out.pop();
      if (near) {
        written.unshift(near.w);
        [from, to] = [near.s, near.e];
      } else {
        written.push(said[j]);
        [from, to] = [heard[i].s, heard[i].e];
        i++;
        j++;
      }
    }
    const letters = written.reduce((s, w) => s + key(w).length, 0);
    let at = from;
    for (const w of written) {
      const e = at + ((to - from) * key(w).length) / letters;
      out.push({ w, s: Math.round(at * 1000) / 1000, e: Math.round(e * 1000) / 1000 });
      at = e;
    }
  }
  return out;
}
