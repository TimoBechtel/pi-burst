export const allModes = ['auto', 'off', 'fast', 'ultrafast'] as const;
export type Mode = (typeof allModes)[number];

export const modeLabels = {
  auto: 'Auto',
  off: 'Off',
  fast: 'Fast',
  ultrafast: 'Ultrafast',
} as const satisfies Record<Mode, string>;

export interface Settings {
  mode: Mode;
  autoTier: 'fast' | 'ultrafast';
  autoSeconds: number;
  models: ReadonlyMap<string, Exclude<Mode, 'auto'>>;
}

export const defaults: Settings = {
  mode: 'auto',
  autoTier: 'fast',
  autoSeconds: 60,
  models: new Map(),
};

export function isMode(
  value: unknown,
  modes: readonly Mode[] = allModes,
): value is Mode {
  return modes.some((mode) => mode === value);
}

export function readSettings(
  value: unknown,
  modes: readonly Mode[] = allModes,
): Settings {
  if (value === undefined) return defaults;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected an object for pi-burst.');
  }
  const mode = 'mode' in value ? value.mode : defaults.mode;
  const autoTier = 'autoTier' in value ? value.autoTier : defaults.autoTier;
  const autoSeconds =
    'autoSeconds' in value ? value.autoSeconds : defaults.autoSeconds;
  if (!isMode(mode, modes)) {
    throw new Error(`mode must be one of: ${modes.join(', ')}.`);
  }
  if (autoTier !== 'fast' && autoTier !== 'ultrafast') {
    throw new Error('autoTier must be fast or ultrafast.');
  }
  if (
    typeof autoSeconds !== 'number' ||
    !Number.isSafeInteger(autoSeconds) ||
    autoSeconds <= 0
  ) {
    throw new Error('autoSeconds must be a positive whole number.');
  }
  const models = 'models' in value ? readModels(value.models) : defaults.models;
  return { mode, autoTier, autoSeconds, models };
}

export function serviceTier({
  mode,
  autoTier,
  models,
  insideWindow,
  model,
}: {
  mode: Mode;
  autoTier: Settings['autoTier'];
  models: Settings['models'];
  insideWindow: boolean;
  model: { provider: string; id: string } | undefined;
}) {
  if (model?.provider !== 'openai' && model?.provider !== 'openai-codex') {
    return null;
  }
  if (mode === 'off' || (mode === 'auto' && !insideWindow)) return null;
  const tier = mode === 'auto' ? autoTier : mode;
  const maximum =
    models.get(`${model.provider}/${model.id}`) ?? builtInTier(model);
  if (maximum === 'off') return null;
  return tier === 'ultrafast' && maximum === 'ultrafast'
    ? 'ultrafast'
    : 'priority';
}

function readModels(value: unknown): Settings['models'] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('models must be an object keyed by provider/model.');
  }
  const models = new Map<string, Exclude<Mode, 'auto'>>();
  for (const [key, tier] of Object.entries(value)) {
    if (!/^openai(?:-codex)?\/[^\s*?]+$/u.test(key)) {
      throw new Error(
        `Invalid model key "${key}". Use an exact openai/model or openai-codex/model ID.`,
      );
    }
    if (!isMode(tier) || tier === 'auto') {
      throw new Error(`models["${key}"] must be fast, ultrafast, or off.`);
    }
    models.set(key, tier);
  }
  return models;
}

function builtInTier(model: { provider: string; id: string }) {
  if (
    ultrafastModels.has(model.id) ||
    (model.provider === 'openai' && model.id === 'gpt-5.6-sol')
  ) {
    return 'ultrafast';
  }
  return fastModels.has(model.id) ? 'fast' : 'off';
}

// A model supporting Priority does not imply it accepts Ultrafast.
const ultrafastModels = new Set([
  'gpt-6-astra',
  'gpt-6.1-sol',
  'gpt-6.2-sol',
  'gpt-6.2-astra',
]);
const fastModels = new Set([
  'gpt-5.4',
  'gpt-5.5',
  'gpt-5.6-sol',
  'gpt-5.6-terra',
  'gpt-5.6-luna',
  'gpt-6-sol',
  'gpt-6-luna',
  'gpt-6.1-terra',
  'gpt-6.3-astra',
]);
