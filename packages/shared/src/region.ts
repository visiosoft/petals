/** The market is the US: Los Angeles and Orange County. Distances are stored in km and shown in miles. */
export const KM_PER_MILE = 1.609344;
export const EMERGENCY_NUMBER = "911";

export function kmToMiles(km: number): number {
  return km / KM_PER_MILE;
}
