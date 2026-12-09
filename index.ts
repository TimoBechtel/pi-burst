import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

import { extensionKey, registerBurst } from './burst.ts';

export default function burst(pi: ExtensionAPI) {
  const chat = registerBurst(pi, {
    command: 'speed',
    description: 'Choose the speed for this chat',
  });
  pi.on('session_start', (_event, ctx) => {
    const effective = pi.getSettings();
    chat.configure(
      extensionKey in effective ? effective[extensionKey] : undefined,
      ctx,
    );
  });
  pi.on('session_tree', chat.restoreChat);
  pi.on('message_start', chat.messageStart);
  pi.on('agent_settled', (_event, ctx) => {
    chat.settle(ctx);
  });
  pi.on('model_select', (_event, ctx) => {
    chat.updateFooter(ctx);
  });
  pi.on('session_shutdown', chat.shutdown);
  pi.on('before_provider_request', chat.request);
}
