export const choices = {
  speed: ['standard', 'fast', 'ultrafast'],
  burst: ['off', 'fast', 'ultrafast'],
} as const;
type Burst = (typeof choices.burst)[number];
export type Policy = { speed: (typeof choices.speed)[number]; burst: Burst };

interface Settings extends Policy {
  burstSeconds: number;
  models: ReadonlyMap<string, Burst>;
}

export const defaults: Settings = {
  speed: 'standard',
  burst: 'fast',
  burstSeconds: 60,
  models: new Map(),
};

export function isChoice<T extends string>(
  value: unknown,
  options: readonly T[],
): value is T {
  return options.some((option) => option === value);
}

export function readSettings(value: unknown): Settings {
  if (value === undefined) return defaults;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected an object for pi-burst.');
  }
  const speed = 'speed' in value ? value.speed : defaults.speed;
  const burst = 'burst' in value ? value.burst : defaults.burst;
  if (!isChoice(speed, choices.speed)) {
    throw new Error('speed must be standard, fast, or ultrafast.');
  }
  if (!isChoice(burst, choices.burst)) {
    throw new Error('burst must be off, fast, or ultrafast.');
  }
  const burstSeconds =
    'burstSeconds' in value ? value.burstSeconds : defaults.burstSeconds;
  if (
    typeof burstSeconds !== 'number' ||
    !Number.isSafeInteger(burstSeconds) ||
    burstSeconds <= 0
  ) {
    throw new Error('burstSeconds must be a positive whole number.');
  }
  const models = 'models' in value ? readModels(value.models) : defaults.models;
  return { speed, burst, burstSeconds, models };
}

export function serviceTier({
  speed,
  burst,
  models,
  model,
}: Policy & {
  models: Settings['models'];
  model: { provider: string; id: string } | undefined;
}) {
  if (model?.provider !== 'openai' && model?.provider !== 'openai-codex') {
    return null;
  }
  if (speed === 'standard' && burst === 'off') return null;
  const wantsUltrafast = speed === 'ultrafast' || burst === 'ultrafast';
  const maximum =
    models.get(`${model.provider}/${model.id}`) ?? builtInTier(model);
  if (maximum === 'off') return null;
  return wantsUltrafast && maximum === 'ultrafast' ? 'ultrafast' : 'priority';
}

function readModels(value: unknown): Settings['models'] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('models must be an object keyed by provider/model.');
  }
  const models = new Map<string, Burst>();
  for (const [key, tier] of Object.entries(value)) {
    if (!/^openai(?:-codex)?\/[^\s*?]+$/u.test(key)) {
      throw new Error(
        `Invalid model key "${key}". Use an exact openai/model or openai-codex/model ID.`,
      );
    }
    if (!isChoice(tier, choices.burst)) {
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
