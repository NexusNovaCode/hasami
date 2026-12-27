import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('Codex models come from its own cache, hidden ones left out, with the effort levels each allows', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-codex-'));
  fs.writeFileSync(
    path.join(dir, 'models_cache.json'),
    JSON.stringify({
      models: [
        {
          slug: 'model-a',
          display_name: 'Model A',
          visibility: 'list',
          supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }],
        },
        { slug: 'model-b', display_name: 'Model B', visibility: 'hide', supported_reasoning_levels: [] },
      ],
    })
  );
  process.env.CODEX_HOME = dir;
  const { listModels, EFFORTS } = await import('../src/providers.js');
  const models = await listModels('codex');
  assert.deepEqual(models, [{ id: 'model-a', label: 'Model A', efforts: ['low', 'high'] }]);
  assert.ok(EFFORTS.claude.includes('medium'));
  const claude = await listModels('claude');
  assert.deepEqual(
    claude.map((m) => m.id),
    ['opus', 'sonnet', 'haiku']
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Antigravity models listed once per effort fold into one model with its levels', async () => {
  const { groupLevels } = await import('../src/providers.js');
  assert.deepEqual(
    groupLevels([
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
      { id: 'gemini-pro-orchestrator', label: 'Orchestrator (Carbon)' },
    ]),
    [
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon', efforts: ['low', 'high'], joined: true },
      { id: 'gemini-pro-orchestrator', label: 'Orchestrator (Carbon)', efforts: [] },
    ]
  );
});

/** Answers fetch with a streamed Claude reply, cut into small pieces the way a network does. */
function fakeClaude(events, seen = {}) {
  const real = globalThis.fetch;
  const bytes = new TextEncoder().encode(
    events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')
  );
  globalThis.fetch = async (_url, init) => {
    seen.body = JSON.parse(init.body);
    return new Response(
      new ReadableStream({
        start(c) {
          for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
          c.close();
        },
      })
    );
  };
  return () => {
    globalThis.fetch = real;
  };
}
const said = (text) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text } });
const stopped = (stop_reason) => ({ type: 'message_delta', delta: { stop_reason } });

test('the Claude API reply is put together from its stream, and thinking is left out', async () => {
  process.env.ANTHROPIC_API_KEY = 'test';
  const { ask } = await import('../src/providers.js');
  const seen = {};
  const restore = fakeClaude(
    [
      { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hmm' } },
      said('{"say": "é'),
      said(' ok"}'),
      stopped('end_turn'),
    ],
    seen
  );
  try {
    assert.equal(await ask('anthropic', 'hi', { effort: 'low' }), '{"say": "é ok"}');
    assert.deepEqual(seen.body.output_config, { effort: 'low' });
    assert.equal(seen.body.stream, true);
  } finally {
    restore();
  }
});

test('a Claude API reply that was cut short, declined or dropped is an error, never half a plan', async () => {
  const { ask } = await import('../src/providers.js');
  for (const [events, message] of [
    [[said('{"a'), stopped('max_tokens')], /cut off/],
    [[stopped('refusal')], /declined/],
    [[said('{"a')], /ended before/],
    [[{ type: 'error', error: { message: 'Overloaded' } }], /Overloaded/],
  ]) {
    const restore = fakeClaude(events);
    try {
      await assert.rejects(ask('anthropic', 'hi'), message);
    } finally {
      restore();
    }
  }
});

test('the cold read names the lines that lost the listener, and a useless answer never blocks a video', async () => {
  const { coldRead } = await import('../src/agent-create.js');
  const answer = async (reply, seen) => {
    const restore = fakeClaude([said(reply), stopped('end_turn')], seen);
    try {
      return await coldRead('Magnets spin it. [pause 0.6] The flux does the rest.', { provider: { id: 'anthropic' } });
    } finally {
      restore();
    }
  };
  const seen = {};
  const heard = await answer(
    '{"stay": true, "retell": "a motor", "stumbles": [{"line": 2, "kind": "lost", "why": "what is flux"}, {"line": 9, "kind": "lost"}]}',
    seen
  );
  assert.equal(heard.clear, false);
  assert.match(heard.notes, /The flux does the rest.*what is flux/);
  assert.doesNotMatch(seen.body.messages[0].content, /\[pause/);
  assert.equal((await answer('{"stay": true, "stumbles": []}')).clear, true);
  assert.equal(await answer('I liked it!'), null);
  delete process.env.ANTHROPIC_API_KEY;
});
