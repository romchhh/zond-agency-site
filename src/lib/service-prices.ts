import type { ServiceSlug } from "@/i18n/services";

export type ServicePrice = { from: number; to?: number };

/** UAH. Keep in sync with the prices shown on the uk and ru service pages. */
export const servicePrices: Partial<Record<ServiceSlug, ServicePrice>> = {
  branding: { from: 100000 },
  identity: { from: 45000 },
  rebranding: { from: 45000 },
  logo: { from: 12000, to: 45000 },
  brandbook: { from: 35000, to: 150000 },
  packaging: { from: 15000, to: 35000 },
  naming: { from: 12000, to: 30000 },
  positioning: { from: 25000, to: 45000 },
  graphics: { from: 8000, to: 20000 },
  "brand-character": { from: 12000, to: 25000 },
};
