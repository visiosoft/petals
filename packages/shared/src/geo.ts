export interface LatLng {
  lat: number;
  lng: number;
}

function valid(lat: number, lng: number): LatLng | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  // A customer may paste "lng, lat"; if the first number can't be a latitude, swap.
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) [lat, lng] = [lng, lat];
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

const NUM = "([+-]?\\d{1,3}(?:\\.\\d+)?)";

/**
 * Finds a map point in text a customer sent: a Google or Apple Maps link (WhatsApp "location" messages are
 * one), a geo: link, or plain coordinates such as "34.0522, -118.2437" or "34.0522° N, 118.2437° W".
 * Returns null when there is none. Short links (maps.app.goo.gl) hold no coordinates; resolve them first.
 */
export function parseLocationText(input: string): LatLng | null {
  let text = input.trim();
  if (!text) return null;
  try {
    text = decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    /* keep the raw text */
  }
  const pair = (a: string, b: string) => valid(Number(a), Number(b));

  // Google place pin: …!3d34.05!4d-118.24 (the exact pin, better than the map centre in @lat,lng).
  let m = text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (m) return pair(m[1]!, m[2]!);
  // …/@34.05,-118.24,17z
  m = text.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (m) return pair(m[1]!, m[2]!);
  // ?q=34.05,-118.24 · ll= · query= · destination= · center= · sll= · coordinate= · geo:34.05,-118.24
  m = text.match(/(?:[?&](?:q|ll|query|destination|center|sll|daddr|coordinate)=(?:loc:)?|geo:)\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
  if (m) return pair(m[1]!, m[2]!);
  // Degrees with N/S/E/W letters.
  m = text.match(new RegExp(`${NUM}\\s*°?\\s*([NSns])\\b[\\s,;]*${NUM}\\s*°?\\s*([EWew])\\b`));
  if (m) return valid(Number(m[1]) * (/s/i.test(m[2]!) ? -1 : 1), Number(m[3]) * (/w/i.test(m[4]!) ? -1 : 1));
  // Plain pair, anywhere in the text; at least 3 decimals so a street number isn't mistaken for a coordinate.
  m = text.match(/(-?\d{1,3}\.\d{3,})\s*[,;\s]\s*(-?\d{1,3}\.\d{3,})/);
  if (m) return pair(m[1]!, m[2]!);
  // Whole text is two numbers: "34 -118".
  m = text.match(new RegExp(`^${NUM}\\s*[,;\\s]\\s*${NUM}$`));
  if (m) return pair(m[1]!, m[2]!);
  return null;
}
