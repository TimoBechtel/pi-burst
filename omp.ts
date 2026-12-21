import {
  shouldSendServiceTier,
  serviceTierOffersByAccount,
} from '@oh-my-pi/pi-ai';
import type { ExtensionAPI } from '@oh-my-pi/pi-coding-agent';
import { getPluginSettings } from '@oh-my-pi/pi-coding-agent/extensibility/plugins/loader';

import { extensionKey, BurstChat } from './burst.ts';

export default function burst(omp: ExtensionAPI) {
  const chat = new BurstChat(omp, {
    host: 'omp',
    limitTier(tier, model, payload) {
      if (!('identity' in model)) return null;
      const nativeTier = omp.getServiceTiers().openai;
      if (nativeTier === 'priority') {
        // Only upgrade Fast when OMP kept it on this request.
        if (payload && payload.service_tier !== nativeTier) return null;
      } else if (
        nativeTier !== undefined ||
        (payload && 'service_tier' in payload)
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
      if (tier === 'ultrafast' && offered(tier)) return tier;
      return nativeTier === undefined && offered('priority')
        ? 'priority'
        : null;
    },
  });
  // Credential rotation can rebuild a payload at standard speed within the same turn.
  let handledThisTurn = false;
  omp.on('session_start', async (_event, ctx) => {
    chat.configure(await getPluginSettings(extensionKey, ctx.cwd), ctx);
  });
  omp.on('session_switch', chat.restoreChat);
  omp.on('session_tree', chat.restoreChat);
  omp.on('session_branch', chat.restoreChat);
  omp.on('session_clear', chat.restoreChat);
  omp.on('message_start', chat.messageStart);
  omp.on('turn_start', () => {
    handledThisTurn = false;
  });
  omp.on('agent_end', (event, ctx) => {
    if (event.willContinue !== true) chat.settle(ctx);
  });
  omp.on('session_shutdown', chat.shutdown);
  omp.on('before_provider_request', (event, ctx) => {
    if (ctx.agent.kind !== 'main' || handledThisTurn) return;
    handledThisTurn = true;
    return chat.request(event, ctx);
  });
}
