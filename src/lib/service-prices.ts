export type ServicePrice = { from: number; to?: number };

const amount = String.raw`(\d{1,3}(?:\s\d{3})+|\d+)`;
const thousand = String.raw`(тис\.?|тыс\.?)?`;
const currency = String.raw`(?:грн|₴|гривень|гривен)`;
const rangeMark = String.raw`(?:до|\p{Pd})`;
const perHour = String.raw`\s*(?:за|на|\/|в)\s*(?:одну\s|один\s)?(?:годин|час)`;

/** "від 12 до 45 тис. грн", "35-150 тис. грн", "від 45 000 грн" and the same in ru. */
const pricePattern = new RegExp(
  String.raw`(?<![\p{L}\d.,])(?:` +
    String.raw`(?:(?:від|от)\s+)?${amount}\s*${thousand}\s*${currency}?\s*${rangeMark}\s*${amount}\s*${thousand}\s*${currency}` +
    String.raw`|(?:від|от)\s+${amount}\s*${thousand}\s*${currency}` +
    String.raw`)(${perHour})?`,
  "giu",
);

const currencyPattern = /грн|₴|гривн|гривень|гривен/iu;

function toNumber(value: string, inThousands: boolean): number {
  return Number(value.replace(/\s/g, "")) * (inThousands ? 1000 : 1);
}

function collectTexts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(collectTexts);
  return [];
}

/**
 * Price shown in the page copy (uk, ru). Hourly rates are skipped. Returns undefined when
 * the copy names different prices or an amount in UAH that is written some other way,
 * so the schema never contradicts the page.
 */
export function findServicePrice(...copy: unknown[]): ServicePrice | undefined {
  const found = new Map<string, ServicePrice>();

  for (const text of collectTexts(copy)) {
    if (currencyPattern.test(text.replace(pricePattern, ""))) return undefined;

    for (const match of text.matchAll(pricePattern)) {
      const [, low, lowThousand, high, highThousand, min, minThousand, hourly] = match;
      if (hourly) continue;
      const price: ServicePrice = min
        ? { from: toNumber(min, Boolean(minThousand)) }
        : {
            from: toNumber(low, Boolean(lowThousand || highThousand)),
            to: toNumber(high, Boolean(highThousand)),
          };
      if (!price.from || (price.to !== undefined && price.to <= price.from)) return undefined;
      found.set(`${price.from}-${price.to ?? ""}`, price);
    }
  }

  return found.size === 1 ? [...found.values()][0] : undefined;
}
