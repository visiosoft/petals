import type { IconName } from "@petals/mobile";

/** Line icon for a service, picked from its slug (falls back to sparkles). */
export function serviceIcon(slug: string | null | undefined): IconName {
  const s = (slug ?? "").toLowerCase();
  if (s.includes("deep")) return "water-outline";
  if (s.includes("move")) return "cube-outline";
  if (s.includes("sofa") || s.includes("carpet") || s.includes("mattress")) return "bed-outline";
  if (/(^|[^a-z])ac([^a-z]|$)|air.?con/.test(s)) return "snow-outline";
  if (s.includes("disinfect") || s.includes("sanit")) return "medkit-outline";
  if (s.includes("office") || s.includes("commercial")) return "business-outline";
  if (s.includes("construct")) return "construct-outline";
  if (s.includes("window") || s.includes("glass")) return "sunny-outline";
  if (s.includes("kitchen")) return "restaurant-outline";
  if (s.includes("home") || s.includes("house") || s.includes("regular")) return "home-outline";
  return "sparkles-outline";
}
