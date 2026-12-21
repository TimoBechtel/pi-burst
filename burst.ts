import type {
  ExtensionAPI as Pi,
  ExtensionContext as PiContext,
} from '@earendil-works/pi-coding-agent';
import type {
  ExtensionAPI as Omp,
  ExtensionContext as OmpContext,
} from '@oh-my-pi/pi-coding-agent';

import {
  choices,
  defaults,
  isChoice,
  readSettings,
  serviceTier,
  type Policy,
} from './speed.ts';

export const extensionKey = 'pi-burst';
type BurstContext = PiContext | OmpContext;
type BoostTier = NonNullable<ReturnType<typeof serviceTier>>;
type RequestPayload = { model: unknown; service_tier?: unknown };
const labels = {
  standard: 'Standard',
  off: 'Off',
  fast: 'Fast',
  ultrafast: 'Ultrafast',
} as const;

type Host =
  | { host: 'pi' }
  | {
      host: 'omp';
      limitTier: (
        tier: BoostTier,
        model: NonNullable<BurstContext['model']>,
        payload?: RequestPayload,
      ) => BoostTier | null;
    };

export class BurstChat {
  private settings = defaults;
  private overrides: Partial<Policy> = {};
  private boostUntil = 0;
  private footerTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly pi: Pi | Omp,
    private readonly options: Host,
  ) {
    const commands =
      options.host === 'pi'
        ? (['speed', 'burst'] as const)
        : (['burst'] as const);
    const descriptions = {
      speed: 'Set the speed between bursts',
      burst: 'Set the burst speed',
    };
    for (const command of commands) {
      pi.registerCommand(command, {
        description: descriptions[command],
        handler: (_args, ctx) => this.pick(command, ctx),
      });
    }
    const [shortcut] = commands;
    pi.registerShortcut('ctrl+alt+s', {
      description: descriptions[shortcut],
      handler: (ctx) => this.pick(shortcut, ctx),
    });
  }

  configure(value: unknown, ctx: BurstContext) {
    try {
      this.settings = readSettings(value);
    } catch (error) {
      ctx.ui.notify(
        `pi-burst: ${String(error)} Defaulting to Standard without bursts.`,
        'warning',
      );
      this.settings = { ...defaults, burst: 'off' };
    }
    this.restoreChat(undefined, ctx);
  }

  messageStart = (
    { message }: { message: { role: string } },
    ctx: BurstContext,
  ) => {
    // A queued follow-up can wait longer than the entire boost window.
    if (message.role === 'user') {
      this.boostUntil = performance.now() + this.settings.burstSeconds * 1000;
      this.updateFooter(ctx);
    }
  };

  shutdown = (_event: unknown, ctx: BurstContext) => {
    clearTimeout(this.footerTimer);
    if (ctx.hasUI) ctx.ui.setStatus(extensionKey, undefined);
  };

  request = ({ payload }: { payload: unknown }, { model }: BurstContext) => {
    if (
      !model ||
      payload === null ||
      typeof payload !== 'object' ||
      !('model' in payload) ||
      payload.model !== model.id
    ) {
      return;
    }
    const tier = this.currentTier(
      model,
      performance.now() < this.boostUntil,
      payload,
    );
    return tier ? { ...payload, service_tier: tier } : undefined;
  };

  private currentTier(
    model: BurstContext['model'],
    insideWindow: boolean,
    payload?: RequestPayload,
  ) {
    const tier = serviceTier({
      speed:
        this.options.host === 'pi'
          ? (this.overrides.speed ?? this.settings.speed)
          : 'standard',
      burst: insideWindow
        ? (this.overrides.burst ?? this.settings.burst)
        : 'off',
      models: this.settings.models,
      model,
    });
    return this.options.host === 'omp' && tier && model
      ? this.options.limitTier(tier, model, payload)
      : tier;
  }

  updateFooter = (ctx: BurstContext) => {
    clearTimeout(this.footerTimer);
    if (!ctx.hasUI) return;
    const remaining = this.boostUntil - performance.now();
    const tier = this.currentTier(ctx.model, remaining > 0);
    if (tier === null) {
      ctx.ui.setStatus(extensionKey, undefined);
      return;
    }
    const boosted =
      remaining > 0 && tier !== this.currentTier(ctx.model, false);
    const speed = tier === 'priority' ? 'fast' : 'ultrafast';
    ctx.ui.setStatus(extensionKey, boosted ? `${speed} ⚡︎` : speed);
    if (boosted) {
      // Refresh even while waiting for a long tool or response.
      this.footerTimer = setTimeout(
        this.updateFooter,
        Math.min(Math.ceil(remaining), 2_147_483_647),
        ctx,
      ).unref();
    }
  };

  restoreChat = (_event: unknown, ctx: BurstContext) => {
    const entry = ctx.sessionManager
      .getBranch()
      .findLast(
        (item) => item.type === 'custom' && item.customType === extensionKey,
      );
    const saved: unknown = entry?.type === 'custom' ? entry.data : undefined;
    this.overrides = {};
    if (saved !== null && typeof saved === 'object') {
      if ('speed' in saved && isChoice(saved.speed, choices.speed)) {
        this.overrides.speed = saved.speed;
      }
      if ('burst' in saved && isChoice(saved.burst, choices.burst)) {
        this.overrides.burst = saved.burst;
      }
    }
    this.settle(ctx);
  };

  settle(ctx: BurstContext) {
    this.boostUntil = 0;
    this.updateFooter(ctx);
  }

  private async pick(command: keyof Policy, ctx: BurstContext) {
    if (!ctx.hasUI) return;
    const override = this.overrides[command];
    const configured = this.settings[command];
    const options = new Map<string, Policy[keyof Policy] | null>();
    // Pi focuses the first row. Map preserves insertion order on duplicates.
    for (const tier of [override ?? configured, ...choices[command]]) {
      options.set(labels[tier], tier);
    }
    if (override) options.set(`Use default (${labels[configured]})`, null);

    const selected = await ctx.ui.select(
      command === 'speed' ? 'Speed' : 'Burst',
      [...options.keys()],
    );
    if (selected === undefined) return;
    const value = options.get(selected);
    const { [command]: previous, ...otherOverrides } = this.overrides;
    if (value === undefined || value === previous) return;
    this.overrides =
      value === null ? otherOverrides : { ...otherOverrides, [command]: value };
    this.pi.appendEntry(extensionKey, this.overrides);
    this.updateFooter(ctx);
  }
}
