/** Photos used across the app. Swap a file here and every screen updates. */
// Transparent cut-out of a cleaner holding a supplies bucket (roughly square, subject centred / lower right).
export const cleanerHero = require("../../assets/images/cleaner-hero.webp");
// Friendly surprised helper with cleaning bottles: empty, error and "sorry" states.
export const surprisedHelper = require("../../assets/images/surprised-helper.webp");

/** The company logo, from petalsre.com (2138 x 736). */
export const logo = require("../../assets/images/brand/petals-logo.png");

// Section backgrounds from petalsre.com. Light pictures: put navy text on them.
export const siteTeam = require("../../assets/images/brand/site-team.jpg"); // staff on the right, space on the left
export const siteFloral = require("../../assets/images/brand/site-floral.jpg");
export const siteRoom = require("../../assets/images/brand/site-room.jpg");
export const dotsWave = require("../../assets/images/brand/dots-wave.png"); // the wave and globe behind the navy bands
export const dotsGlobe = require("../../assets/images/brand/dots-globe.png");
// Fleet photos from Pexels (see assets/images/services/CREDITS.md).
export const fleetVans = require("../../assets/images/site/fleet-vans-pair.jpg");
export const fleetRow = require("../../assets/images/site/fleet-vans-row.jpg");
export const fleetKit = require("../../assets/images/site/fleet-van-kit.jpg");

// Artwork from the design mockup (see assets/images/mockup/README.md).
export const bannerCleaner = require("../../assets/images/mockup/home-banner-cleaner.webp");
export const subscribeArt = require("../../assets/images/mockup/subscribe-art.webp");
const HOME_CLEANING = require("../../assets/images/mockup/card-home-cleaning.webp");
const DEEP_CARD = require("../../assets/images/mockup/card-deep-cleaning.webp");

// Photos per service (Pexels, see assets/images/services/CREDITS.md).
const SERVICE_PHOTOS = {
  deep: require("../../assets/images/services/deep-cleaning.jpg"),
  move: require("../../assets/images/services/move-in-out.jpg"),
  sofa: require("../../assets/images/services/sofa-carpet.jpg"),
  ac: require("../../assets/images/services/ac-cleaning.jpg"),
  disinfect: require("../../assets/images/services/disinfection.jpg"),
  office: require("../../assets/images/services/office-cleaning.jpg"),
  construct: require("../../assets/images/services/post-construction.jpg"),
};
/** One photo per service slug, so no two services share a picture. */
const BY_SLUG: Record<string, number> = {
  "kitchen-deep-clean": require("../../assets/images/services/kitchen-deep-clean.jpg"),
  "bathroom-deep-clean": require("../../assets/images/services/bathroom-deep-clean.jpg"),
  "mattress-cleaning": require("../../assets/images/services/mattress-cleaning.jpg"),
  "curtain-cleaning": require("../../assets/images/services/curtain-cleaning.jpg"),
  "laundry-ironing": require("../../assets/images/services/laundry-ironing.jpg"),
  "yard-cleaning": require("../../assets/images/services/yard-cleaning.jpg"),
  "gardening-lawn": require("../../assets/images/services/gardening-lawn.jpg"),
  "pool-cleaning": require("../../assets/images/services/pool-cleaning.jpg"),
  "parking-garage": require("../../assets/images/services/parking-garage.jpg"),
  "pressure-washing": require("../../assets/images/services/pressure-washing.jpg"),
  "window-facade": require("../../assets/images/services/window-facade.jpg"),
  "solar-panel-cleaning": require("../../assets/images/services/solar-panel-cleaning.jpg"),
  "water-tank-cleaning": require("../../assets/images/services/water-tank-cleaning.jpg"),
  "pest-control": require("../../assets/images/services/pest-control.jpg"),
  "handyman": require("../../assets/images/services/handyman.jpg"),
  "car-wash": require("../../assets/images/services/car-wash.jpg"),
};

/** Wide, bright living room used softly behind banners. */
export const homeHero = require("../../assets/images/services/home-hero.jpg");

/**
 * Photo for a service. Pass the slug ("deep-cleaning") or, where only the name is known, the English name.
 * Unknown services return undefined.
 */
export function serviceImage(slugOrName: string | null | undefined) {
  const s = (slugOrName ?? "").toLowerCase();
  if (!s) return undefined;
  if (BY_SLUG[s]) return BY_SLUG[s];
  if (s.includes("deep")) return SERVICE_PHOTOS.deep;
  if (s.includes("move")) return SERVICE_PHOTOS.move;
  if (s.includes("sofa") || s.includes("carpet") || s.includes("mattress")) return SERVICE_PHOTOS.sofa;
  if (/(^|[^a-z])ac([^a-z]|$)|air.?con/.test(s)) return SERVICE_PHOTOS.ac;
  if (s.includes("disinfect") || s.includes("sanit")) return SERVICE_PHOTOS.disinfect;
  if (s.includes("office") || s.includes("commercial")) return SERVICE_PHOTOS.office;
  if (s.includes("construct")) return SERVICE_PHOTOS.construct;
  if (s.includes("home")) return HOME_CLEANING;
  return undefined;
}

/** Photo for the cards on Home, which use the mockup's own picture where it has one. */
export function cardImage(slug: string) {
  return slug.includes("deep") ? DEEP_CARD : serviceImage(slug);
}
