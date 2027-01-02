/** Generous safety ceiling; ×1000 and larger batches are accepted. */
export const MAX_REPEAT_QUANTITY = 10_000;

/** Reference batch size and real-time cooldown used for the usage timer. */
export const REPEAT_COOLDOWN_REFERENCE_QUANTITY = 500;
export const REPEAT_COOLDOWN_REFERENCE_MS = 15 * 60 * 1000;

/** Scales the usage timer proportionally: ×500 takes 15 minutes, ×1000 takes 30 minutes. */
export function getRepeatCooldownMs(quantity: number): number {
  if (!Number.isFinite(quantity) || quantity <= 1) return 0;
  const bounded = Math.min(Math.floor(quantity), MAX_REPEAT_QUANTITY);
  return Math.ceil((bounded * REPEAT_COOLDOWN_REFERENCE_MS) / REPEAT_COOLDOWN_REFERENCE_QUANTITY);
}

export function getRepeatCooldownRemaining(until: number | undefined, now: number): number {
  if (until === undefined || !Number.isFinite(until) || !Number.isFinite(now)) return 0;
  return Math.max(0, until - now);
}

/** Canonical identity for an exact command, independent of case, accents and extra spaces. */
export function getRepeatCommandKey(text: string): string {
  return text
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** Stable identity for direct repeat actions, which have no command text. */
export function getRepeatActionKey(action: unknown): string {
  const normalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .filter(([, entry]) => entry !== undefined)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, entry]) => [key, normalize(entry)]),
      );
    }
    return value;
  };
  return `action:${JSON.stringify(normalize(action))}`;
}

/** Verbs that, when combined with resource keywords and `xN`, indicate batch quantity, not repetition. */
const BATCH_ACTION_VERBS = ['vender', 'venta', 'desmantelar', 'desmontar'];

/** Resource keywords that, paired with a batch verb, indicate `xN` is a batch quantity. */
const RESOURCE_KEYWORDS = [
  'recurso', 'recursos', 'material', 'materiales', 'metal', 'ceramica', 'fibra', 'bio',
  'polimero', 'circuito', 'municion', 'piezas', 'chatarra',
];

/** Parses `comando x1000` / `1000x comando` without confusing generated names containing X90.
 * When selling or dismantling resources with `xN`, the modifier is a batch size handled by
 * `resolveCommand`, not a repetition count. Other commands keep the `xN` repeat behaviour. */
export function parseRepeatCommand(text: string): { cleanText: string; quantity: number; clamped: boolean } | undefined {
  const match = text.match(/(?:^|\s)(?:[x×]\s*(\d+)|(\d+)\s*[x×])(?=\s|$)/i);
  if (!match) return undefined;
  const normalized = text.toLowerCase();
  const startsWithBatchVerb = BATCH_ACTION_VERBS.some((verb) => normalized.startsWith(verb));
  const mentionsResource = RESOURCE_KEYWORDS.some((keyword) => normalized.includes(keyword));
  if (startsWithBatchVerb && mentionsResource) return undefined;
  const rawQuantity = match[1] ?? match[2] ?? '';
  if (!/^\d+$/.test(rawQuantity)) return undefined;
  const parsed = Number(rawQuantity);
  if (parsed === 1) return undefined;
  const cleanText = text
    .replace(/(?:^|\s)(?:[x×]\s*\d+|\d+\s*[x×])(?=\s|$)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanText) return undefined;
  const quantity = Number.isFinite(parsed) ? Math.min(parsed, MAX_REPEAT_QUANTITY) : MAX_REPEAT_QUANTITY;
  return { cleanText, quantity, clamped: parsed > MAX_REPEAT_QUANTITY };
}

export function formatRepeatDuration(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) return `${seconds} s`;
  return `${minutes} min ${String(seconds).padStart(2, '0')} s`;
}
