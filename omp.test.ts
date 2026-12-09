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

void test('OMP boosts an eligible request but leaves retries and native tier choices alone', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'omp-burst-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, '.omp'));
  await writeFile(
    join(dir, '.omp/plugin-overrides.json'),
    JSON.stringify({
      settings: {
        'pi-burst': {
          mode: 'auto',
          autoSeconds: 60,
          autoTier: 'ultrafast',
          models: {},
        },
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
  assert.deepEqual(await runner.emitBeforeProviderRequest(request), {
    ...request,
    service_tier: 'ultrafast',
  });
  // Same turn, rebuilt at standard speed. No native tier is set to mask a reboost.
  assert.deepEqual(await runner.emitBeforeProviderRequest(request), request);

  session.setServiceTierFamily('openai', 'flex');
  await runner.emit({ type: 'turn_start', turnIndex: 1, timestamp: 1 });
  assert.deepEqual(await runner.emitBeforeProviderRequest(request), request);
  await runner.emit({ type: 'agent_end', messages: [] });
  assert.equal(session.serviceTierByFamily.openai, 'flex');
});
