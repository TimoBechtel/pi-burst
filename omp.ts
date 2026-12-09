import {
  shouldSendServiceTier,
  serviceTierOffersByAccount,
} from '@oh-my-pi/pi-ai';
import type { ExtensionAPI } from '@oh-my-pi/pi-coding-agent';
import { getPluginSettings } from '@oh-my-pi/pi-coding-agent/extensibility/plugins/loader';

import { extensionKey, registerBurst } from './burst.ts';

export default function burst(omp: ExtensionAPI) {
  const chat = registerBurst(omp, {
    command: 'burst',
    description: 'Choose automatic boosts for this chat',
    modes: ['auto', 'off'],
    limitTier(tier, model) {
      if (
        omp.getServiceTiers().openai !== undefined ||
        !('identity' in model)
      ) {
        return null;
      }
      // The payload hook doesn't expose the serving credential. Only request a
      // tier when no discovered account is known to lack it.
      const offered = (candidate: typeof tier) =>
        shouldSendServiceTier(candidate, model) &&
        !Object.values(
          serviceTierOffersByAccount(model, candidate) ?? {},
        ).includes(false);
      if (offered(tier)) return tier;
      return tier === 'ultrafast' && offered('priority') ? 'priority' : null;
    },
  });
  // Credential rotation can rebuild a payload at standard speed within the same turn.
  let sentThisTurn = false;
  omp.on('session_start', async (_event, ctx) => {
    chat.configure(await getPluginSettings(extensionKey, ctx.cwd), ctx);
  });
  omp.on('session_switch', chat.restoreChat);
  omp.on('session_tree', chat.restoreChat);
  omp.on('session_branch', chat.restoreChat);
  omp.on('session_clear', chat.restoreChat);
  omp.on('message_start', chat.messageStart);
  omp.on('turn_start', () => {
    sentThisTurn = false;
  });
  omp.on('agent_end', (event, ctx) => {
    if (event.willContinue !== true) chat.settle(ctx);
  });
  omp.on('session_shutdown', chat.shutdown);
  omp.on('before_provider_request', (event, ctx) => {
    if (ctx.agent.kind !== 'main' || sentThisTurn) return;
    sentThisTurn = true;
    if (
      event.payload !== null &&
      typeof event.payload === 'object' &&
      'service_tier' in event.payload
    ) {
      return;
    }
    return chat.request(event, ctx);
  });
}
