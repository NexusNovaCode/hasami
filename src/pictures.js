// The real thing in the picture: a famous painting, a photograph, a map, a document. When a story is about something a
// viewer knows by sight, a stand-in ruins it. The writer or the director names it, and Hasami finds the public domain
// picture: first the one at the top of its Wikipedia article, then a search of Wikimedia Commons. Only the few words of
// the search are sent. The person's own file, added to the project, always comes first.
import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from './config.js';
import { deadline, ensureDir, exists, readJson, slug, writeJson } from './util.js';

const WIKI = 'https://en.wikipedia.org/w/api.php?';
const COMMONS = 'https://commons.wikimedia.org/w/api.php?';
const HEAD = { 'User-Agent': 'hasami' };
const MOST = 6; // pictures looked up for one video

const rest = (ms, signal) =>
  new Promise((ok) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        ok();
      },
      { once: true }
    );
  });

/** One request at a time, and when the library says it is asked too often, wait as long as it says and ask again. */
async function get(url, { signal, ms = 15000, wait = 5000 } = {}) {
  for (let n = 0; ; n++) {
    const res = await fetch(url, { signal: deadline(signal, ms), headers: HEAD });
    if (res.ok) return res;
    if (![429, 503].includes(res.status) || n === 3) throw new Error(`the picture library answered ${res.status}`);
    await rest(Math.min(60, Number(res.headers.get('retry-after')) || 0) * 1000 || wait * 2 ** n, signal);
  }
}

async function ask(url, params, opts) {
  const res = await get(url + new URLSearchParams({ ...params, action: 'query', format: 'json' }), opts);
  const pages = Object.values((await res.json()).query?.pages || {});
  return pages.sort((a, b) => (a.index || 0) - (b.index || 0));
}

const bare = (html) =>
  String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[#\w]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Free to use with nothing owed, a still picture, and large enough to look at. */
export function free(page) {
  const i = page?.imageinfo?.[0];
  if (!i || !/^image\/(jpeg|png)$/.test(i.mime || '') || Math.min(i.width, i.height) < 500) return null;
  const licence = bare(i.extmetadata?.LicenseShortName?.value);
  if (!/^(public domain|cc0\b|pd\b|no restrictions)/i.test(licence)) return null;
  const url = i.thumburl || i.url;
  if (!/^https:\/\/[\w.-]+\.wikimedia\.org\//.test(url || '')) return null;
  return {
    url,
    title: bare(String(page.title || '').replace(/^File:|\.\w+$/g, '')).slice(0, 120),
    creator: bare(i.extmetadata?.Artist?.value).slice(0, 80) || 'unknown',
    licence,
    page: i.descriptionurl,
  };
}

const INFO = { prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1600' };

/** The best public domain picture of a thing, or null. */
export async function findPicture(words, opts = {}) {
  const q = String(words || '')
    .replace(/[^\p{L}\p{N}' -]/gu, ' ')
    .trim()
    .slice(0, 80);
  if (!q || getConfig().pictures?.find === false) return null;
  const articles = await ask(
    WIKI,
    { generator: 'search', gsrsearch: q, gsrlimit: '3', prop: 'pageimages', piprop: 'name', pilicense: 'free' },
    opts
  );
  const lead = articles[0]?.pageimage;
  if (lead) {
    const got = (await ask(COMMONS, { titles: `File:${lead}`, ...INFO }, opts)).map(free).find(Boolean);
    if (got) return got;
  }
  const found = await ask(
    COMMONS,
    { generator: 'search', gsrsearch: `filetype:bitmap ${q}`, gsrnamespace: '6', gsrlimit: '12', ...INFO },
    opts
  );
  return found.map(free).find(Boolean) || null;
}

const nameOf = (a) => slug(String(a?.name || a?.find || '')).slice(0, 40);

/** The pictures of a project that carry a name: "mona-lisa" for mona-lisa.jpg, however it was written. */
export const pictureNamed = (media, name) =>
  Object.keys(media || {}).find(
    (n) =>
      ['image', 'video'].includes(media[n].kind) && (n === name || slug(n.replace(/\.\w+$/, '')) === slug(String(name)))
  );

/**
 * Put the real things a video names into the project: `wanted` is [{ name, find }]. What the project already has under
 * that name is left alone. Returns { added, lost }: what came in, with its credit, and what could not be found.
 */
export async function addPictures(projectDir, wanted, media, opts = {}) {
  const list = (Array.isArray(wanted) ? wanted : [])
    .filter((a) => nameOf(a) && a.find && !pictureNamed(media, nameOf(a)))
    .slice(0, MOST);
  const added = [];
  const lost = [];
  const dir = ensureDir(path.join(projectDir, 'media'));
  for (const a of list) {
    const name = nameOf(a);
    try {
      const p = await findPicture(a.find, opts);
      if (!p) {
        lost.push({ name, why: 'no free picture of it was found' });
        continue;
      }
      const res = await get(p.url, { ...opts, ms: 40000 });
      const type = res.headers.get('content-type') || '';
      if (!/^image\/(jpeg|png)/.test(type)) throw new Error('no file');
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > 30e6) throw new Error('too large');
      const file = `${name}.${type.includes('png') ? 'png' : 'jpg'}`;
      if (exists(path.join(dir, file))) continue;
      fs.writeFileSync(path.join(dir, file), data);
      const { url, ...credit } = p;
      added.push({ file, ...credit });
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      lost.push({ name, why: `it could not be fetched (${err.message})` });
    }
  }
  if (added.length) {
    const book = path.join(projectDir, 'project.json');
    const meta = readJson(book, {});
    writeJson(book, { ...meta, pictures: [...(meta.pictures || []), ...added] });
  }
  return { added, lost };
}
