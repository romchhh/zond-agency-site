export type ServicePrice = { from: number; to?: number };

const amount = String.raw`(\d{1,3}(?:\s\d{3})+|\d+)`;
const thousand = String.raw`(тис\.?|тыс\.?)?`;
const currency = String.raw`(?:грн|₴|гривень|гривен)`;
const rangeMark = String.raw`(?:\s*до\s*|\p{Pd})`;
const perHour = String.raw`\s*(?:за|на|\/|в)\s*(?:одну\s|один\s)?(?:годин|час)`;

/** "від 12 до 45 тис. грн", "35-150 тис. грн", "від 45 000 грн" and the same in ru. */
const pricePattern = new RegExp(
  String.raw`(?<![\p{L}\d.,])(?:` +
    String.raw`(?:(?:від|от)\s+)?${amount}\s*${thousand}\s*${currency}?${rangeMark}${amount}\s*${thousand}\s*${currency}` +
    String.raw`|(?:від|от)\s+${amount}\s*${thousand}\s*${currency}` +
    String.raw`)(${perHour})?`,
  "giu",
);

/** en copy: "UAH 12,000-45,000", "UAH 12–25k", "From UAH 45,000". */
const enAmount = String.raw`(\d{1,3}(?:,\d{3})+|\d+)`;
const enPerHour = String.raw`\s*(?:per|an|a|\/)\s*hour`;
const enPricePattern = new RegExp(
  String.raw`(?<![\p{L}\d.,])(?:` +
    String.raw`(?:from\s+)?uah\s*${enAmount}(k)?\s*\p{Pd}\s*${enAmount}(k)?` +
    String.raw`|from\s+uah\s*${enAmount}(k)?` +
    String.raw`)(${enPerHour})?`,
  "giu",
);

const currencyPattern = /грн|₴|грив[не]|(?<!\p{L})uah(?!\p{L})|(?<=\d\s*(?:тис\.?|тыс\.?)?\s*)гр(?!\p{L})/iu;

/** Anything outside these limits is a typo or not a price ("від 12 до 45 000 грн"). */
const minPrice = 1000;
const maxRangeRatio = 10;

function toNumber(value: string, inThousands: boolean): number {
  return Number(value.replace(/[\s,]/g, "")) * (inThousands ? 1000 : 1);
}

function collectTexts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(collectTexts);
  return [];
}

/**
 * Price shown in the page copy (uk, ru, en). Hourly rates are skipped. Returns undefined when
 * the copy names different prices or an amount in UAH that is written some other way,
 * so the schema never contradicts the page.
 */
export function findServicePrice(...copy: unknown[]): ServicePrice | undefined {
  const found = new Map<string, ServicePrice>();

  for (const text of collectTexts(copy)) {
    if (currencyPattern.test(text.replace(pricePattern, "").replace(enPricePattern, ""))) {
      return undefined;
    }

    for (const match of [...text.matchAll(pricePattern), ...text.matchAll(enPricePattern)]) {
      const [, low, lowThousand, high, highThousand, min, minThousand, hourly] = match;
      if (hourly) continue;
      const price: ServicePrice = min
        ? { from: toNumber(min, Boolean(minThousand)) }
        : {
            from: toNumber(low, Boolean(lowThousand || highThousand)),
            to: toNumber(high, Boolean(highThousand)),
          };
      if (price.from < minPrice) return undefined;
      if (price.to && (price.to <= price.from || price.to > price.from * maxRangeRatio)) {
        return undefined;
      }
      found.set(`${price.from}-${price.to ?? ""}`, price);
    }
  }

  return found.size === 1 ? [...found.values()][0] : undefined;
}
