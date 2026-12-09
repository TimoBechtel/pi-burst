import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  createAgentSessionServices,
  createAgentSessionFromServices,
  SessionManager,
} from '@earendil-works/pi-coding-agent';

import { readSettings, serviceTier } from './speed.ts';

import burst from './index.ts';

void test('Auto expires between requests and starts fresh on the next delivered user message', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'pi-burst-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    join(dir, 'settings.json'),
    JSON.stringify({
      'pi-burst': {
        autoTier: 'ultrafast',
        models: { 'openai-codex/gpt-6.1-terra': 'ultrafast' },
      },
    }),
  );
  const services = await createAgentSessionServices({
    cwd: dir,
    agentDir: dir,
    resourceLoaderOptions: {
      noExtensions: true,
      extensionFactories: [burst],
    },
  });
  const model = services.modelRuntime.getModel('openai-codex', 'gpt-6.1-terra');
  assert.ok(model);
  const { session } = await createAgentSessionFromServices({
    services,
    model,
    sessionManager: SessionManager.inMemory(dir),
  });
  t.after(() => {
    session.dispose();
  });
  const runner = session.extensionRunner;
  let footerVisible = false;
  await session.bindExtensions({
    uiContext: {
      ...runner.getUIContext(),
      setStatus(_key, text) {
        footerVisible = Boolean(text);
      },
    },
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const payload = { model: model.id, input: 'Hello' };
  const boosted = { ...payload, service_tier: 'ultrafast' };
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  const user = {
    type: 'message_start',
    message: { role: 'user', content: 'Hello', timestamp: 0 },
  } as const;
  assert.deepEqual(await runner.emitBeforeProviderRequest(payload), payload);
  await runner.emit(user);
  assert.equal(footerVisible, true);
  now += 59_999;
  await runner.emit({ type: 'turn_start', turnIndex: 2, timestamp: now });
  assert.deepEqual(await runner.emitBeforeProviderRequest(payload), boosted);
  now += 1;
  t.mock.timers.tick(60_000);
  assert.equal(footerVisible, false);
  assert.deepEqual(await runner.emitBeforeProviderRequest(payload), payload);
  await runner.emit(user);
  assert.deepEqual(await runner.emitBeforeProviderRequest(payload), boosted);
});

void test('the requested speed is capped at the highest supported tier', () => {
  const { models } = readSettings({
    models: {
      'openai/new-model': 'ultrafast',
      'openai-codex/gpt-6.2-sol': 'fast',
      'openai/gpt-5.4': 'off',
    },
  });
  for (const [mode, provider, id, expected] of [
    ['fast', 'openai', 'gpt-6.2-sol', 'priority'],
    ['ultrafast', 'openai', 'gpt-6.2-sol', 'ultrafast'],
    ['off', 'openai', 'gpt-6.2-sol', null],
    ['ultrafast', 'openai', 'gpt-5.5', 'priority'],
    ['auto', 'openai-codex', 'gpt-5.5', 'priority'],
    ['ultrafast', 'openai', 'unknown', null],
    ['fast', 'other', 'gpt-6.2-sol', null],
    ['fast', 'openai', 'new-model', 'priority'],
    ['ultrafast', 'openai-codex', 'new-model', null],
    ['ultrafast', 'openai-codex', 'gpt-6.2-sol', 'priority'],
    ['fast', 'openai', 'gpt-5.4', null],
  ] as const) {
    const tier = serviceTier({
      mode,
      models,
      model: { provider, id },
      autoTier: 'ultrafast',
      insideWindow: mode === 'auto' || mode === 'off',
    });
    assert.equal(tier, expected, `${mode} on ${provider}/${id}`);
  }
});

void test('model settings require exact OpenAI model keys and a tier ceiling', () => {
  for (const models of [
    null,
    [],
    { 'openai/*': 'fast' },
    { 'other/model': 'fast' },
    { 'openai/model': 'auto' },
  ]) {
    assert.throws(() => readSettings({ models }));
  }
});
