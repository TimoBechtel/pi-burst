import type {
  ExtensionAPI,
  ExtensionContext,
} from '@earendil-works/pi-coding-agent';

import {
  defaults,
  isMode,
  modeLabels,
  readSettings,
  serviceTier,
  type Mode,
  type Settings,
} from './speed.ts';

const extensionKey = 'pi-burst';

export default function burst(pi: ExtensionAPI) {
  let settings = defaults;
  let override: Mode | undefined;
  let boostUntil = 0;
  let footerTimer: NodeJS.Timeout | undefined;

  function currentTier(model: ExtensionContext['model']) {
    return serviceTier({
      mode: override ?? settings.mode,
      autoTier: settings.autoTier,
      models: settings.models,
      insideWindow: performance.now() < boostUntil,
      model,
    });
  }

  function updateFooter(ctx: ExtensionContext) {
    clearTimeout(footerTimer);
    if (!ctx.hasUI) return;
    const mode = override ?? settings.mode;
    const tier = currentTier(ctx.model);
    if (tier === null) {
      ctx.ui.setStatus(extensionKey, undefined);
      return;
    }
    const speed = tier === 'priority' ? 'fast' : 'ultrafast';
    ctx.ui.setStatus(extensionKey, mode === 'auto' ? `${speed} ⚡︎` : speed);
    if (mode === 'auto') {
      // Refresh even when Pi is still waiting for a long tool or response.
      const delay = Math.min(
        Math.ceil(boostUntil - performance.now()),
        2_147_483_647,
      );
      footerTimer = setTimeout(updateFooter, delay, ctx).unref();
    }
  }

  function restoreChat(ctx: ExtensionContext) {
    boostUntil = 0;
    const entry = ctx.sessionManager
      .getBranch()
      .findLast(
        (item) => item.type === 'custom' && item.customType === extensionKey,
      );
    override =
      entry?.type === 'custom' && isMode(entry.data) ? entry.data : undefined;
    updateFooter(ctx);
  }

  pi.on('session_start', (_event, ctx) => {
    settings = configuredDefaults(pi, ctx);
    restoreChat(ctx);
  });
  pi.on('session_tree', (_event, ctx) => {
    restoreChat(ctx);
  });

  // Start at delivery: a follow-up can sit in the queue longer than the entire window.
  pi.on('message_start', ({ message }, ctx) => {
    if (message.role === 'user') {
      boostUntil = performance.now() + settings.autoSeconds * 1000;
      updateFooter(ctx);
    }
  });
  pi.on('agent_settled', (_event, ctx) => {
    boostUntil = 0;
    updateFooter(ctx);
  });
  pi.on('model_select', (_event, ctx) => {
    updateFooter(ctx);
  });
  pi.on('session_shutdown', (_event, ctx) => {
    clearTimeout(footerTimer);
    if (ctx.hasUI) ctx.ui.setStatus(extensionKey, undefined);
  });
  pi.on('before_provider_request', ({ payload }, { model }) => {
    const tier = currentTier(model);
    if (
      tier === null ||
      typeof payload !== 'object' ||
      payload === null ||
      !('model' in payload) ||
      payload.model !== model?.id
    ) {
      return;
    }
    return { ...payload, service_tier: tier };
  });

  async function pickSpeed(ctx: ExtensionContext) {
    if (!ctx.hasUI) return;
    const selected = await chooseMode(ctx, { settings, override });
    if (selected === undefined || selected === override) return;
    pi.appendEntry(extensionKey, selected);
    override = selected ?? undefined;
    updateFooter(ctx);
  }

  const description = 'Choose the speed for this chat';
  pi.registerCommand('speed', {
    description,
    handler: (_args, ctx) => pickSpeed(ctx),
  });
  pi.registerShortcut('ctrl+alt+s', { description, handler: pickSpeed });
}

function configuredDefaults(pi: ExtensionAPI, ctx: ExtensionContext): Settings {
  const effective = pi.getSettings();
  try {
    return readSettings(
      extensionKey in effective ? effective[extensionKey] : undefined,
    );
  } catch (error) {
    ctx.ui.notify(`pi-burst: ${String(error)} Defaulting to Off.`, 'warning');
    return { ...defaults, mode: 'off' };
  }
}

async function chooseMode(
  ctx: ExtensionContext,
  { settings, override }: { settings: Settings; override?: Mode },
) {
  const descriptions = {
    auto: `${modeLabels[settings.autoTier]} for ${settings.autoSeconds}s after each message`,
    off: 'No boost',
    fast: 'Always fast',
    ultrafast: 'Ultrafast, or Fast on Fast-only models',
  } satisfies Record<Mode, string>;
  // Pi focuses the first row; keep the other modes in their usual order.
  const modes = new Set<Mode>([
    override ?? settings.mode,
    'auto',
    'off',
    'fast',
    'ultrafast',
  ]);
  const options = new Map<string, Mode | null>();
  for (const mode of modes) {
    options.set(modeLabels[mode].padEnd(11) + descriptions[mode], mode);
  }
  if (override) {
    options.set(`Use configured default (${modeLabels[settings.mode]})`, null);
  }
  const choice = await ctx.ui.select('Speed for this chat', [
    ...options.keys(),
  ]);
  return choice === undefined ? undefined : options.get(choice);
}
