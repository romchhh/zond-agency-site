import type { BrandingSeoContent } from "@/i18n/branding-seo";

export type ServicePrice = { from: number; to?: number };

type PriceSource = {
  sub?: string;
  faq?: { answer: string }[];
};

const amount = String.raw`(\d{1,3}(?:\s\d{3})+|\d+)`;
const thousand = String.raw`(тис\.?|тыс\.?)?`;
const currency = String.raw`(?:грн|₴|гривень|гривен)`;
const rangeMark = String.raw`(?:до|\p{Pd})`;
const perHour = String.raw`(?!\.?\s*(?:за|на|\/|в)\s*(?:одну\s|один\s)?(?:годин|час))`;

/** "від 12 до 45 тис. грн", "35-150 тис. грн", "від 45 000 грн" and the same in ru. */
const pricePattern = new RegExp(
  String.raw`(?<![\p{L}\d.,])(?:` +
    String.raw`(?:(?:від|от)\s+)?${amount}\s*${thousand}\s*${currency}?\s*${rangeMark}\s*${amount}\s*${thousand}\s*${currency}` +
    String.raw`|(?:від|от)\s+${amount}\s*${thousand}\s*${currency}` +
    String.raw`)${perHour}`,
  "giu",
);

function toNumber(value: string, inThousands: boolean): number {
  return Number(value.replace(/\s/g, "")) * (inThousands ? 1000 : 1);
}

/**
 * Price shown in the page copy (uk, ru). Returns undefined when there is no price
 * or when the copy names different prices, so the schema never contradicts the page.
 */
export function findServicePrice(
  copy: PriceSource,
  seo?: BrandingSeoContent,
): ServicePrice | undefined {
  const texts = [copy.sub ?? "", ...(copy.faq ?? []).map((item) => item.answer)];
  for (const section of seo?.sections ?? []) {
    for (const block of section.blocks) {
      if (block.kind === "ul") texts.push(...block.items);
      else texts.push(block.text);
    }
  }

  const found = new Map<string, ServicePrice>();
  for (const text of texts) {
    for (const match of text.matchAll(pricePattern)) {
      const [, low, lowThousand, high, highThousand, min, minThousand] = match;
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
