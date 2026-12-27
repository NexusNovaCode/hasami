// Planning a video in conversation before anything is made. Nothing renders here: the person and the editor
// agree on a plan, and the build starts only when the person says go.
import path from 'node:path';
import { listStyles, listVersions, loadMedia, setFormat, setStyle, touch } from './project.js';
import { activeProvider, ask } from './providers.js';
import { listReferences, REFERENCE_USES, setReferenceUse } from './reference.js';
import { extractJson, fmtTime, nowIso, ROOT, readJson, readText, writeJson } from './util.js';

const SYSTEM = () => readText(path.join(ROOT, 'knowledge', 'planner-prompt.md'));
const MAX_TURNS = 24;

/** The planning conversation so far. */
export function loadTalk(projectDir) {
  return readJson(path.join(projectDir, 'talk.json'), { messages: [], plan: null, ready: false });
}

/** Turn an agreed plan into the brief the editor builds from. */
export function planBrief(plan, asked) {
  if (!plan) return asked;
  return [
    asked ? `What they asked for, in their words:\n${asked}` : '',
    'The plan agreed with them before building:',
    plan.title ? `- Title: ${plan.title}` : '',
    plan.length_seconds ? `- Length: about ${plan.length_seconds} seconds` : '',
    plan.format ? `- Format: ${plan.format}` : '',
    plan.angle ? `- Angle: ${plan.angle}` : '',
    plan.beats?.length ? `- Beats:\n${plan.beats.map((b) => `  - ${b}`).join('\n')}` : '',
    plan.uses?.length ? `- Use: ${plan.uses.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 4000);
}

function cleanPlan(p, styles) {
  if (!p || typeof p !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const list = (v, n, m) =>
    Array.isArray(v)
      ? v
          .map((x) => str(String(x), m))
          .filter(Boolean)
          .slice(0, n)
      : [];
  const len = Number(p.length_seconds);
  return {
    title: str(p.title, 80),
    length_seconds: Number.isFinite(len) && len > 0 ? Math.round(Math.min(600, Math.max(5, len))) : null,
    format: ['vertical', 'wide', 'square'].includes(p.format) ? p.format : 'vertical',
    style: styles.some((s) => s.id === p.style) ? p.style : null,
    angle: str(p.angle, 400),
    beats: list(p.beats, 10, 240),
    uses: list(p.uses, 12, 120),
    needs: list(p.needs, 6, 240),
    reference_use: REFERENCE_USES.includes(p.reference_use) ? p.reference_use : null,
  };
}

/**
 * One turn of the conversation. Returns { reply, plan, ready, build, messages }.
 * The model answers with JSON; whatever it says is shown as text, never as HTML.
 */
export async function talk(projectDir, message, opts = {}) {
  const provider = await activeProvider();
  if (!provider) throw new Error('No AI is connected. Click the chip at the top right and pick one.');
  const state = loadTalk(projectDir);
  const meta = readJson(path.join(projectDir, 'project.json'), {});
  const media = await loadMedia(projectDir);
  const styles = listStyles();
  const refs = listReferences(projectDir);
  const text = String(message || '')
    .trim()
    .slice(0, 4000);
  if (!text) throw new Error('Say something first.');
  state.messages.push({ role: 'you', text, at: nowIso() });

  const files = Object.entries(media)
    .map(
      ([n, m]) =>
        `- ${n}: ${m.kind}${m.duration ? `, ${fmtTime(m.duration)}` : ''}${m.width ? `, ${m.width}x${m.height}` : ''}`
    )
    .join('\n');
  const history = state.messages
    .slice(-MAX_TURNS)
    .map((m) => `${m.role === 'you' ? 'Person' : 'You'}: ${m.text}`)
    .join('\n\n');
  const prompt = [
    '# Task: plan the video with the person. Do not make it yet.',
    `# Styles they can start from (current: ${meta.style})\n${styles.map((s) => `- ${s.id}: ${s.title}. ${s.summary}`).join('\n')}`,
    `# Files in the project\n${files || '(none yet: the video would be made from words alone)'}`,
    refs.length
      ? `# Videos they love (measured)\n${refs.map((r) => `- ${r.name}: ${r.analysis.duration}s, ${r.analysis.cuts_per_minute} cuts a minute${r.analysis.words_per_minute ? `, ${r.analysis.words_per_minute} words a minute` : ''}${r.likes ? `. They like: ${r.likes}` : ''}. Use: ${r.use || 'not asked yet'}`).join('\n')}`
      : '',
    state.plan ? `# The plan so far\n${JSON.stringify(state.plan)}` : '',
    `# The conversation\n${history}`,
    'Answer the last message from the person. Reply with the JSON object only.',
  ]
    .filter(Boolean)
    .join('\n\n');

  let raw = await ask(provider.id, prompt, { system: SYSTEM(), json: true, signal: opts.signal });
  let data;
  try {
    data = extractJson(raw);
  } catch {
    raw = await ask(provider.id, prompt + '\n\nYour last reply was not valid JSON. Reply with the JSON object only.', {
      system: SYSTEM(),
      json: true,
      signal: opts.signal,
    });
    data = extractJson(raw);
  }
  const reply =
    String(data.reply || '')
      .trim()
      .slice(0, 2000) || 'Tell me a little more about what you want to make.';
  const plan = cleanPlan(data.plan, styles) || state.plan;
  const ready = Boolean(data.ready && plan);
  const build = Boolean(data.build && plan);
  state.messages.push({ role: 'editor', text: reply, at: nowIso(), by: provider.id });
  Object.assign(state, { plan, ready });
  writeJson(path.join(projectDir, 'talk.json'), state);

  // Keep the project in step with the plan, as long as nothing has been made yet.
  // How to use their references is theirs to say; once they have, every reference carries it.
  if (plan?.reference_use && refs.some((r) => r.use !== plan.reference_use))
    setReferenceUse(projectDir, plan.reference_use);

  // Not while a build runs either: it is reading the style and the brief this would replace.
  if (plan && !opts.busy?.() && !listVersions(projectDir).length) {
    const asked = state.messages
      .filter((m) => m.role === 'you')
      .map((m) => m.text)
      .join('\n');
    touch(projectDir, { brief: planBrief(plan, asked), ...(plan.title ? { name: plan.title } : {}) });
    if (plan.style && plan.style !== meta.style) setStyle(projectDir, plan.style);
    if (plan.format) setFormat(projectDir, plan.format);
  }
  return { reply, plan, ready, build, messages: state.messages, by: provider.name };
}
