import type { Settings } from "../settings/settings.service";

/** What a bigger home adds to the price: each bathroom, and each started block of square feet, above what's included. */
export function sizeFees(rule: Settings<"sizePricing">, home: { bathrooms?: number | null; sqft?: number | null }) {
  const fees: { id: string; label: string; price: number }[] = [];
  const baths = Math.max(0, (home.bathrooms ?? 0) - rule.includedBathrooms);
  if (baths && rule.extraBathroomFils) fees.push({ id: "size-bathrooms", label: `Extra bathrooms (${baths})`, price: baths * rule.extraBathroomFils });
  const blocks = Math.ceil(Math.max(0, (home.sqft ?? 0) - rule.includedSqft) / rule.stepSqft);
  if (blocks && rule.stepFils) fees.push({ id: "size-sqft", label: `Home size (${home.sqft} sq ft)`, price: blocks * rule.stepFils });
  return fees;
}
