/** Looks a US address up on OpenStreetMap; a booking needs coordinates to find the right team. */
export async function geocode(query: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(query)}`, { headers: { Accept: "application/json" } });
    const rows = (await res.json()) as { lat: string; lon: string }[];
    const first = rows[0];
    return first ? { lat: Number(first.lat), lng: Number(first.lon) } : null;
  } catch {
    return null;
  }
}
