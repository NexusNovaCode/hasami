// The director: how a film crew would cover each scene, as rules the engine applies on its own.
//
// A crew covers a subject in sizes (a wide for where, a medium for what, a close or an insert for which part), moves
// the camera only for a reason (push in on a discovery, pull back to reveal, track along what moves, tilt to follow
// what rises), changes the size or turns at least 30 degrees between two shots of one thing (less reads as a jump
// cut), keeps the camera on one side of the subject, and never makes the same move three times running.
// `direct(scenes)` fills each 3D scene's `view` from its beat (`role`) and the scene before it; whatever a plan sets
// itself wins. `checkShots(scenes)` names a plan whose pictures repeat. Both are pure: the same plan, the same views.

export const SIZES = ['wide', 'medium', 'close', 'insert'];
export const MOVES = ['push', 'pull', 'arc', 'truck', 'crane', 'drop', 'tilt', 'hold'];
export const PACES = {
  quick: { land: 0.7, amount: 1.15 },
  normal: { land: 0.85, amount: 1 },
  slow: { land: 1, amount: 0.75 },
  calm: { land: 0.6, amount: 0.6 },
};

// What each beat of an explanation asks of the camera, first choice first.
export const ROLES = {
  hook: { sizes: ['medium', 'close'], moves: ['push', 'arc'], el: 12, pace: 'quick' },
  introduce: { sizes: ['wide', 'medium'], moves: ['crane', 'drop', 'pull'], el: 14, pace: 'normal' },
  inside: { sizes: ['medium', 'close'], moves: ['push', 'drop'], el: 16, pace: 'slow' },
  detail: { sizes: ['close', 'insert'], moves: ['push', 'arc'], el: 10, pace: 'normal' },
  flow: { sizes: ['medium', 'close'], moves: ['truck', 'tilt'], el: 14, pace: 'slow' },
  macro: { sizes: ['medium'], moves: ['push', 'arc'], el: 12, pace: 'slow' },
  measure: { sizes: ['medium', 'close'], moves: ['tilt', 'truck', 'push'], el: 8, pace: 'slow' },
  explain: { sizes: ['medium', 'close', 'wide'], moves: ['arc', 'truck', 'push'], el: 16, pace: 'normal' },
  twist: { sizes: ['wide', 'medium'], moves: ['pull', 'arc'], el: 18, pace: 'normal' },
  payoff: { sizes: ['wide', 'medium'], moves: ['pull', 'arc'], el: 26, pace: 'calm' },
};
const EL_BY_SIZE = { wide: 6, medium: 0, close: -4, insert: -6 };
// Scenes that are real things in the 3D room; the rest are words and diagrams set in it.
export const SUBJECT_TYPES = new Set(['object', 'globe', 'network', 'bars', 'particles']);
const QUICK_SHOT = 2;
const MIN_TURN = 30;

/** What a scene is about, for the 30-degree rule: two shots of the same thing must differ in size or angle. */
export function subjectOf(s) {
  if (!s || !SUBJECT_TYPES.has(s.type)) return null;
  if (s.type === 'object') return `object:${s.kind || 'chip'}`;
  return s.type;
}

/** The beat a scene plays in the explanation, when the plan does not say. */
export function roleOf(s, i, n, roles = ROLES) {
  if (s.role && roles[s.role]) return s.role;
  if (i === 0) return 'hook';
  if (i === n - 1) return 'payoff';
  if (s.type === 'object' && s.kind === 'cell') return 'macro';
  if (s.type === 'object' && (s.parts || []).some((p) => p?.label))
    return (s.parts || []).some((p) => p && (p.hide != null || p.move)) ? 'inside' : 'detail';
  if (s.type === 'object' && (s.flows || []).length) return 'flow';
  if (s.type === 'bars') return 'measure';
  if (s.type === 'network') return 'flow';
  if (s.type === 'globe') return 'introduce';
  return 'explain';
}

const angle = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

/** True when two framings of one subject would read as a jump cut: under 30 degrees apart and less than a size apart. */
export function sameFraming(a, b, minTurn = MIN_TURN) {
  if (!a || !b || a.subject !== b.subject || !a.subject) return false;
  const steps = Math.abs(SIZES.indexOf(a.size) - SIZES.indexOf(b.size));
  return steps < 1 && Math.abs(angle(a.az - b.az)) < minTurn;
}

/**
 * The camera settings a style may change (style.json "scenes": { "camera": ... }). Everything here is a starting
 * point: `false` turns the director off (scenes keep only the views they set); `min_turn` is the 30-degree rule's
 * angle; `roles` replaces any beat's sizes, moves, height or pace, e.g. { "payoff": { "moves": ["hold"] } }.
 */
export function cameraOptions(camera) {
  if (camera === false) return { off: true, minTurn: MIN_TURN, roles: ROLES };
  const c = camera && typeof camera === 'object' ? camera : {};
  const roles = { ...ROLES };
  for (const [k, v] of Object.entries(c.roles && typeof c.roles === 'object' ? c.roles : {})) {
    if (!v || typeof v !== 'object') continue;
    const base = roles[k] || ROLES.explain;
    roles[k] = {
      sizes:
        Array.isArray(v.sizes) && v.sizes.filter((z) => SIZES.includes(z)).length
          ? v.sizes.filter((z) => SIZES.includes(z))
          : base.sizes,
      moves:
        Array.isArray(v.moves) && v.moves.filter((m) => MOVES.includes(m)).length
          ? v.moves.filter((m) => MOVES.includes(m))
          : base.moves,
      el: Number.isFinite(Number(v.el)) ? Number(v.el) : base.el,
      pace: PACES[v.pace] ? v.pace : base.pace,
    };
  }
  const minTurn = Number.isFinite(Number(c.min_turn)) ? Math.min(90, Math.max(0, Number(c.min_turn))) : MIN_TURN;
  return { off: false, minTurn, roles };
}

/** Fill every 3D scene's `view` ({ size, move, az, el, pace, land }). Returns new scene objects; the input is untouched. */
export function direct(scenes, camera) {
  const opt = cameraOptions(camera);
  if (opt.off) return scenes.map((s) => ({ ...s }));
  const ROLE = opt.roles;
  const n = scenes.length;
  let prev = null;
  let side = 1;
  const recent = [];
  return scenes.map((raw, i) => {
    const s = { ...raw };
    const subject = subjectOf(s);
    const role = roleOf(s, i, n, ROLE);
    if (!subject) {
      // Words and diagrams: no rig, but each takes its own side of the room so two in a row never look alike.
      side = -side;
      s.view = { side, ...(raw.view || {}) };
      prev = null;
      return s;
    }
    const rule = ROLE[role];
    const given = raw.view && typeof raw.view === 'object' ? raw.view : {};
    const dur = Number(s.dur) || 3;
    const pace = given.pace && PACES[given.pace] ? given.pace : dur < QUICK_SHOT ? 'quick' : rule.pace;
    // Never the same move as the shot before (two cuts on one move read as one long repeated shot).
    const lastMove = recent.at(-1);
    const move = MOVES.includes(given.move) ? given.move : rule.moves.find((m) => m !== lastMove) || rule.moves[0];
    let size = SIZES.includes(given.size) ? given.size : rule.sizes[0];
    // Alternate the side of the subject the camera starts on, inside the line (never past 70 degrees).
    side = -side;
    let az = Number.isFinite(Number(given.az)) ? Number(given.az) : side * (18 + ((i * 7) % 14));
    const el = Number.isFinite(Number(given.el)) ? Number(given.el) : rule.el + EL_BY_SIZE[size];
    const here = { subject, size, az, move };
    if (!Number.isFinite(Number(given.az)) && sameFraming(prev, here, opt.minTurn)) {
      // The 30-degree rule: change the size by a step if the beat allows it, else turn 40 degrees more.
      const other =
        rule.sizes.find((z) => z !== prev.size) ||
        SIZES.find((z) => Math.abs(SIZES.indexOf(z) - SIZES.indexOf(prev.size)) === 1);
      if (!SIZES.includes(given.size) && other) size = other;
      else az = angle(prev.az + (prev.az >= 0 ? -1 : 1) * (opt.minTurn + 10));
    }
    s.role = role;
    s.view = { ...given, size, move, az: Math.round(az), el: Math.round(el), pace };
    prev = { subject, size: s.view.size, az: s.view.az, move: s.view.move };
    recent.push(s.view.move);
    return s;
  });
}

/**
 * Name what repeats: the same framing twice in a row, the same move three times running, the same scene type twice
 * in a row, plain statements over a third of the video, and a 3D world that never appears.
 */
export function checkShots(scenes, opts = {}) {
  const minTurn = Number.isFinite(Number(opts.min_turn)) ? Number(opts.min_turn) : MIN_TURN;
  const statementShare = Number.isFinite(Number(opts.statement_share)) ? Number(opts.statement_share) : 0.34;
  const thingShare = Number.isFinite(Number(opts.things_share)) ? Number(opts.things_share) : 0.4;
  const findings = [];
  let prev = null;
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const subject = subjectOf(s);
    const here = subject && s.view ? { subject, size: s.view.size, az: Number(s.view.az) || 0 } : null;
    if (sameFraming(prev, here, minTurn))
      findings.push({
        level: 'warn',
        code: 'same_framing',
        message: `The scenes at ${scenes[i - 1].at}s and ${s.at}s frame the same thing the same way. Change the size or turn the camera 30 degrees.`,
      });
    prev = here;
    if (i >= 2) {
      const m = [scenes[i - 2], scenes[i - 1], s].map((x) => x.view && subjectOf(x) && x.view.move);
      if (m[0] && m[0] === m[1] && m[1] === m[2])
        findings.push({
          level: 'warn',
          code: 'same_move',
          message: `Three scenes in a row end at ${s.at}s with the same camera move (${m[0]}).`,
        });
    }
    if (i >= 1 && scenes[i - 1].type === s.type && !(s.type === 'object' && scenes[i - 1].kind !== s.kind))
      findings.push({ level: 'warn', code: 'same_type', message: `Two ${s.type} scenes in a row at ${s.at}s.` });
  }
  const total = scenes.reduce((a, s) => a + (Number(s.dur) || 0), 0) || 1;
  const plain = scenes.filter((s) => s.type === 'statement').reduce((a, s) => a + (Number(s.dur) || 0), 0);
  if (plain / total > statementShare)
    findings.push({
      level: 'warn',
      code: 'too_many_statements',
      message: `Plain statements fill ${Math.round((100 * plain) / total)}% of the video. Show more of it.`,
    });
  const things = scenes.filter((s) => subjectOf(s)).reduce((a, s) => a + (Number(s.dur) || 0), 0);
  if (scenes.length >= 4 && things / total < thingShare)
    findings.push({
      level: 'warn',
      code: 'few_things',
      message: `Real things in the room fill only ${Math.round((100 * things) / total)}% of the video. Ask of each line what a camera would point at.`,
    });
  return findings;
}
