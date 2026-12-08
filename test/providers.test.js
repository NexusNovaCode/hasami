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
