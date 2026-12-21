import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import {
  createAgentSessionServices,
  createAgentSessionFromServices,
  SessionManager,
} from '@earendil-works/pi-coding-agent';

import { readSettings, serviceTier } from './speed.ts';

import extension from './index.ts';

const userMessage = {
  type: 'message_start',
  message: { role: 'user', content: 'Hello', timestamp: 0 },
} as const;

void test('a burst raises the baseline until the window expires', async (t) => {
  const { session, runner, payload, request } = await openChat(t, {
    speed: 'fast',
    burst: 'ultrafast',
    burstSeconds: 30,
  });
  let footer: string | undefined;
  await session.bindExtensions({
    uiContext: {
      ...runner.getUIContext(),
      setStatus(_key, text) {
        footer = text;
      },
    },
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  const baseline = { ...payload, service_tier: 'priority' };
  const boosted = { ...payload, service_tier: 'ultrafast' };
  const idleStatus = footer;
  assert.deepEqual(await request(), baseline);
  await runner.emit(userMessage);
  assert.notEqual(footer, idleStatus);
  now += 29_999;
  await runner.emit({ type: 'turn_start', turnIndex: 2, timestamp: now });
  assert.deepEqual(await request(), boosted);
  now += 1;
  t.mock.timers.tick(30_000);
  assert.equal(footer, idleStatus);
  assert.deepEqual(await request(), baseline);
  await runner.emit(userMessage);
  assert.deepEqual(await request(), boosted);
});

void test('the requested speed is capped at the highest supported tier', () => {
  const { models } = readSettings({
    models: {
      'openai/new-model': 'ultrafast',
      'openai-codex/gpt-6.2-sol': 'fast',
      'openai/gpt-5.4': 'off',
    },
  });
  for (const [speed, burst, provider, id, expected] of [
    ['ultrafast', 'fast', 'openai', 'gpt-6.2-sol', 'ultrafast'],
    ['standard', 'ultrafast', 'openai', 'gpt-5.5', 'priority'],
    ['fast', 'off', 'other', 'gpt-6.2-sol', null],
    ['fast', 'off', 'openai', 'new-model', 'priority'],
    ['standard', 'ultrafast', 'openai-codex', 'new-model', null],
    ['fast', 'ultrafast', 'openai-codex', 'gpt-6.2-sol', 'priority'],
    ['fast', 'ultrafast', 'openai', 'gpt-5.4', null],
  ] as const) {
    assert.equal(
      serviceTier({ speed, burst, models, model: { provider, id } }),
      expected,
    );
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

void test('chat commands independently override, restore and reset speed and burst', async (t) => {
  const { session, runner, payload, request } = await openChat(t, {
    burst: 'ultrafast',
  });
  let selection: string;
  await session.bindExtensions({
    uiContext: {
      ...runner.getUIContext(),
      select(_title, options) {
        return Promise.resolve(
          options.find((option) => option.startsWith(selection)),
        );
      },
    },
  });
  async function pick(command: 'speed' | 'burst', choice: string) {
    const picker = runner.getCommand(command);
    assert.ok(picker);
    selection = choice;
    await picker.handler('', runner.createCommandContext());
  }
  const fast = { ...payload, service_tier: 'priority' };
  const ultrafast = { ...payload, service_tier: 'ultrafast' };

  await pick('burst', 'Off');
  await pick('speed', 'Fast');
  await runner.emit(userMessage);
  assert.deepEqual(await request(), fast);
  await pick('speed', 'Use default');
  assert.deepEqual(await request(), payload);

  await pick('burst', 'Fast');
  const fastBurstBranch = session.sessionManager.getLeafId();
  assert.ok(fastBurstBranch !== null);
  await pick('speed', 'Fast');
  await pick('burst', 'Use default');
  assert.deepEqual(await request(), ultrafast);
  await runner.emit({ type: 'agent_settled', aborted: false });
  assert.deepEqual(await request(), fast);

  await session.navigateTree(fastBurstBranch);
  assert.deepEqual(await request(), payload);
  await runner.emit(userMessage);
  assert.deepEqual(await request(), fast);
});

async function openChat(t: TestContext, settings: object) {
  const dir = await mkdtemp(join(tmpdir(), 'pi-burst-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    join(dir, 'settings.json'),
    JSON.stringify({ 'pi-burst': settings }),
  );
  const services = await createAgentSessionServices({
    cwd: dir,
    agentDir: dir,
    resourceLoaderOptions: {
      noExtensions: true,
      extensionFactories: [extension],
    },
  });
  const model = services.modelRuntime.getModel('openai-codex', 'gpt-6.2-sol');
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
  const payload = { model: model.id };
  const request = () => runner.emitBeforeProviderRequest(payload);
  return { session, runner, payload, request };
}
