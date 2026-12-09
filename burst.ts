import type {
  ExtensionAPI as Pi,
  ExtensionContext as PiContext,
} from '@earendil-works/pi-coding-agent';
import type {
  ExtensionAPI as Omp,
  ExtensionContext as OmpContext,
} from '@oh-my-pi/pi-coding-agent';

import {
  allModes,
  defaults,
  isMode,
  modeLabels,
  readSettings,
  serviceTier,
  type Mode,
  type Settings,
} from './speed.ts';

export const extensionKey = 'pi-burst';

type BurstContext = PiContext | OmpContext;

type BoostTier = NonNullable<ReturnType<typeof serviceTier>>;

interface HostSpeedPolicy {
  command: 'speed' | 'burst';
  description: string;
  modes?: readonly Mode[];
  limitTier?: (
    tier: BoostTier,
    model: NonNullable<BurstContext['model']>,
  ) => BoostTier | null;
}

export function registerBurst(
  pi: Pi | Omp,
  { command, description, modes = allModes, limitTier }: HostSpeedPolicy,
) {
  let settings = defaults;
  let override: Mode | undefined;
  let boostUntil = 0;
  let footerTimer: NodeJS.Timeout | undefined;

  function currentTier(model: BurstContext['model']) {
    const tier = serviceTier({
      mode: override ?? settings.mode,
      autoTier: settings.autoTier,
      models: settings.models,
      insideWindow: performance.now() < boostUntil,
      model,
    });
    return tier !== null && model && limitTier ? limitTier(tier, model) : tier;
  }

  function updateFooter(ctx: BurstContext) {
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

  function restoreChat(_event: unknown, ctx: BurstContext) {
    override = savedMode(ctx, modes);
    settle(ctx);
  }

  function settle(ctx: BurstContext) {
    boostUntil = 0;
    updateFooter(ctx);
  }

  async function pickSpeed(ctx: BurstContext) {
    if (!ctx.hasUI) return;
    const selected = await chooseMode(ctx, settings, modes, override);
    if (selected === undefined || selected === override) return;
    pi.appendEntry(extensionKey, selected);
    override = selected ?? undefined;
    updateFooter(ctx);
  }

  pi.registerCommand(command, {
    description,
    handler: (_args, ctx) => pickSpeed(ctx),
  });
  pi.registerShortcut('ctrl+alt+s', { description, handler: pickSpeed });

  return {
    configure(value: unknown, ctx: BurstContext) {
      try {
        settings = readSettings(value, modes);
      } catch (error) {
        ctx.ui.notify(
          `pi-burst: ${String(error)} Defaulting to Off.`,
          'warning',
        );
        settings = { ...defaults, mode: 'off' };
      }
      restoreChat(undefined, ctx);
    },
    restoreChat,
    updateFooter,
    messageStart: (
      { message }: { message: { role: string } },
      ctx: BurstContext,
    ) => {
      // A queued follow-up can wait longer than the entire boost window.
      if (message.role === 'user') {
        boostUntil = performance.now() + settings.autoSeconds * 1000;
        updateFooter(ctx);
      }
    },
    shutdown: (_event: unknown, ctx: BurstContext) => {
      clearTimeout(footerTimer);
      if (ctx.hasUI) ctx.ui.setStatus(extensionKey, undefined);
    },
    settle,
    request: ({ payload }: { payload: unknown }, { model }: BurstContext) =>
      boostPayload(payload, model, currentTier(model)),
  };
}

function boostPayload(
  payload: unknown,
  model: BurstContext['model'],
  tier: BoostTier | null,
) {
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
}

async function chooseMode(
  ctx: BurstContext,
  settings: Settings,
  modes: readonly Mode[],
  override?: Mode,
) {
  const descriptions = {
    auto: `${modeLabels[settings.autoTier]} for ${settings.autoSeconds}s after each message`,
    off: 'No boost',
    fast: 'Always fast',
    ultrafast: 'Ultrafast, or Fast on Fast-only models',
  } satisfies Record<Mode, string>;
  // Pi focuses the first row; keep the other modes in their usual order.
  const options = new Map<string, Mode | null>();
  for (const mode of new Set([override ?? settings.mode, ...modes])) {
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

function savedMode(ctx: BurstContext, modes: readonly Mode[]) {
  const entry = ctx.sessionManager
    .getBranch()
    .findLast(
      (item) => item.type === 'custom' && item.customType === extensionKey,
    );
  return entry?.type === 'custom' && isMode(entry.data, modes)
    ? entry.data
    : undefined;
}
