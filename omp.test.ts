import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { getBundledModel } from '@oh-my-pi/pi-catalog/models';
import {
  AuthStorage,
  createAgentSession,
  SessionManager,
  Settings,
} from '@oh-my-pi/pi-coding-agent';
import { initializeExtensions } from '@oh-my-pi/pi-coding-agent/modes/runtime-init';

import burst from './omp.ts';

void test('OMP bursts raise Standard or Fast without changing native speed or boosting retries', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'omp-burst-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, '.omp'));
  await writeFile(
    join(dir, '.omp/plugin-overrides.json'),
    JSON.stringify({
      settings: {
        'pi-burst': { burst: 'ultrafast' },
      },
    }),
  );
  const authStorage = await AuthStorage.create(':memory:');
  t.after(() => {
    authStorage.close();
  });
  const model = getBundledModel('openai', 'gpt-6.2-sol');
  const { session } = await createAgentSession({
    cwd: dir,
    agentDir: dir,
    authStorage,
    model,
    sessionManager: SessionManager.inMemory(dir),
    settings: Settings.isolated(),
    toolNames: [],
    enableMCP: false,
    disableExtensionDiscovery: true,
    extensions: [burst],
  });
  t.after(() => session.dispose());
  await initializeExtensions(session, {
    reportSendError: (_action, error) => {
      throw error;
    },
    reportRuntimeError: (error) => {
      throw new Error(error.error);
    },
  });
  const runner = session.extensionRunner;
  assert.ok(runner);
  const request = { model: model.id };
  await runner.emit({
    type: 'message_start',
    message: { role: 'user', content: 'Hello', timestamp: 0 },
  });
  const boosted = { ...request, service_tier: 'ultrafast' };
  assert.deepEqual(await runner.emitBeforeProviderRequest(request), boosted);
  // A retry can rebuild the payload at standard speed within the same turn.
  assert.deepEqual(await runner.emitBeforeProviderRequest(request), request);

  session.setServiceTierFamily('openai', 'flex');
  await runner.emit({ type: 'turn_start', turnIndex: 1, timestamp: 1 });
  assert.deepEqual(await runner.emitBeforeProviderRequest(request), request);

  session.setModelSpeed('fast');
  // OMP can omit Fast for a credential that does not offer it.
  await runner.emit({ type: 'turn_start', turnIndex: 2, timestamp: 2 });
  assert.deepEqual(await runner.emitBeforeProviderRequest(request), request);

  const fast = { ...request, service_tier: 'priority' };
  await runner.emit({ type: 'turn_start', turnIndex: 3, timestamp: 3 });
  assert.deepEqual(await runner.emitBeforeProviderRequest(fast), boosted);
  assert.equal(session.serviceTierByFamily.openai, 'priority');

  await runner.emit({ type: 'agent_end', messages: [] });
  await runner.emit({ type: 'turn_start', turnIndex: 4, timestamp: 4 });
  assert.deepEqual(await runner.emitBeforeProviderRequest(fast), fast);
  assert.equal(session.serviceTierByFamily.openai, 'priority');
});
