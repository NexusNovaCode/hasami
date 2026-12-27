// 3D models: real objects (.glb files) a scene can show. They live in the user's Hasami folder, in "models"; Hasami
// ships none. A video names one by its file name, and can move, open or label each piece the file names.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, exists, home, ROOT } from './util.js';

const MAX_MB = 60;
const dirs = () => [path.join(home(), 'models'), path.join(ROOT, 'scenes', 'models')];
const round = (v) => Math.round(v * 1000) / 1000 + 0; // + 0: never "-0"

/** The JSON inside a .glb file. Throws in plain words when the file is not one we can use. */
export function readGlb(file) {
  const size = fs.statSync(file).size;
  if (size > MAX_MB * 1024 * 1024) throw new Error(`"${path.basename(file)}" is over ${MAX_MB} MB. Shrink it first.`);
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(20);
    const got = fs.readSync(fd, head, 0, 20, 0);
    const length = got === 20 ? head.readUInt32LE(12) : 0;
    if (
      got < 20 ||
      head.toString('latin1', 0, 4) !== 'glTF' ||
      head.toString('latin1', 16, 20) !== 'JSON' ||
      length > size
    )
      throw new Error(`"${path.basename(file)}" is not a .glb 3D model.`);
    const body = Buffer.alloc(length);
    fs.readSync(fd, body, 0, length, 20);
    const json = JSON.parse(body.toString('utf8'));
    for (const x of [...(json.buffers || []), ...(json.images || [])])
      if (x.uri && !String(x.uri).startsWith('data:'))
        throw new Error(`"${path.basename(file)}" needs other files. Export it as one .glb with everything inside.`);
    return json;
  } finally {
    fs.closeSync(fd);
  }
}

const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1],
    [a, b, c] = n.scale || [1, 1, 1],
    [tx, ty, tz] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * a,
    2 * (x * y + z * w) * a,
    2 * (x * z - y * w) * a,
    0,
    2 * (x * y - z * w) * b,
    (1 - 2 * (x * x + z * z)) * b,
    2 * (y * z + x * w) * b,
    0,
    2 * (x * z + y * w) * c,
    2 * (y * z - x * w) * c,
    (1 - 2 * (x * x + y * y)) * c,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}

/** Each top piece of a model and the box it fills, in the file's own units (metres): { id: { min, max } }. */
export function modelPieces(json) {
  const nodes = json.nodes || [],
    out = {};
  const grow = (i, m, box) => {
    const n = nodes[i];
    if (!n) return;
    const w = mul(m, local(n));
    for (const p of json.meshes?.[n.mesh]?.primitives || []) {
      const a = json.accessors?.[p.attributes?.POSITION];
      if (!a?.min || !a?.max) continue;
      for (let k = 0; k < 8; k++) {
        const v = [k & 1 ? a.max[0] : a.min[0], k & 2 ? a.max[1] : a.min[1], k & 4 ? a.max[2] : a.min[2]];
        for (let r = 0; r < 3; r++) {
          const q = w[r] * v[0] + w[4 + r] * v[1] + w[8 + r] * v[2] + w[12 + r];
          box.min[r] = Math.min(box.min[r], q);
          box.max[r] = Math.max(box.max[r], q);
        }
      }
    }
    for (const c of n.children || []) grow(c, w, box);
  };
  const one = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const i of json.scenes?.[json.scene || 0]?.nodes || []) {
    const name = nodes[i]?.name;
    const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    grow(i, one, box);
    if (!name || box.min[0] === Infinity) continue;
    out[name] = { min: box.min.map(round), max: box.max.map(round) };
  }
  return out;
}

/** Every model on this computer: [{ name, file, pieces }]. A file that cannot be read is left out. */
export function listModels() {
  const out = new Map();
  for (const dir of dirs()) {
    if (!exists(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      const name = f.replace(/\.glb$/i, '');
      if (name === f || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(name) || out.has(name)) continue;
      const file = path.join(dir, f);
      try {
        out.set(name, { name, file, pieces: modelPieces(readGlb(file)) });
      } catch {
        /* not a model we can use: `hasami models add` says why */
      }
    }
  }
  return [...out.values()];
}

/** Copy a .glb into the user's models folder, checked. Never replaces one that is there unless told to. */
export function addModel(file, { name, replace = false } = {}) {
  if (!exists(file)) throw new Error(`File not found: ${file}`);
  const id = String(name || path.basename(file).replace(/\.glb$/i, ''))
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|-+$/g, '')
    .slice(0, 40);
  if (!id) throw new Error('Give the model a name with --name.');
  const pieces = modelPieces(readGlb(file));
  if (!Object.keys(pieces).length) throw new Error('That model has no named piece with a shape in it.');
  const to = path.join(ensureDir(path.join(home(), 'models')), `${id}.glb`);
  if (exists(to) && !replace) throw new Error(`There is already a model called "${id}". Use --name, or --replace.`);
  fs.copyFileSync(file, to);
  return { name: id, file: to, pieces };
}

/** What the writer is told: each model, its pieces and where they are, in metres. Empty when there are none. */
export function modelsText(models = listModels()) {
  if (!models.length) return '';
  const lines = models.slice(0, 40).map((m) => {
    const p = Object.entries(m.pieces).slice(0, 24);
    return `- ${m.name}: ${p.map(([id, b]) => `${id} ${JSON.stringify(b.min)} to ${JSON.stringify(b.max)}`).join('; ')}`;
  });
  return `# 3D models on this computer\nReal objects you can show with "shape": "model" (see "A real 3D model" in the scene kit). Each piece, with the box it fills in metres from the model's own base centre:\n${lines.join('\n')}`;
}
