/**
 * Starting catalog from the design (sample prices — confirm with the business,
 * then edit in Admin › Services & pricing). Loaded automatically on first start.
 *   pnpm seed:catalog   (only adds what's missing)
 */
import { count, eq } from "drizzle-orm";
import type { AppContext } from "../context";
import { addons, promotions, services, timeRules, zones } from "../db/schema";
import { aed } from "@petals/shared";

const ZONES: [string, string, string, number, number][] = [
  ["dubai-marina", "Dubai Marina", "Dubai Marina", 25.0805, 55.1403],
  ["jlt", "JLT", "JLT", 25.0693, 55.1413],
  ["jbr", "JBR", "JBR", 25.078, 55.134],
  ["jvc", "JVC", "JVC", 25.0587, 55.2066],
  ["al-barsha", "Al Barsha", "Al Barsha", 25.1036, 55.2075],
  ["al-quoz", "Al Quoz", "Al Quoz", 25.135, 55.233],
  ["business-bay", "Business Bay", "Business Bay", 25.185, 55.265],
  ["downtown", "Downtown", "Centro (Downtown)", 25.1972, 55.2744],
  ["jumeirah", "Jumeirah", "Jumeirah", 25.2048, 55.239],
  ["palm-jumeirah", "Palm Jumeirah", "Palm Jumeirah", 25.1124, 55.139],
  ["arabian-ranches", "Arabian Ranches", "Arabian Ranches", 25.055, 55.269],
  ["deira", "Deira", "Deira", 25.2697, 55.3095],
  ["al-nahda", "Al Nahda", "Al Nahda", 25.29, 55.37],
  ["mirdif", "Mirdif", "Mirdif", 25.2196, 55.4206],
];

const HOME_CHECKLIST = [
  { room: "Kitchen", tasks: ["Counters, sink and stovetop", "Cabinet fronts wiped", "Floor mopped"] },
  { room: "Living room", tasks: ["Dusting and surfaces", "Floor vacuumed and mopped"] },
  { room: "Bedrooms", tasks: ["Dusting and surfaces", "Beds made", "Floors"] },
  { room: "Bathrooms", tasks: ["Toilet, shower and mirrors", "Floor mopped"] },
  { room: "Finish", tasks: ["Bins emptied"] },
];
const DEEP_CHECKLIST = [
  { room: "Kitchen", tasks: ["Degrease counters and stovetop", "Cabinets inside and out", "Appliance fronts", "Floor scrubbed"] },
  { room: "Living areas", tasks: ["High and low dusting", "Skirting boards", "Light switches and doors", "Floors"] },
  { room: "Bedrooms", tasks: ["Wardrobes outside", "Under beds", "Floors"] },
  { room: "Bathrooms", tasks: ["Limescale removal", "Grout scrubbed", "Fixtures polished", "Floor"] },
];
const OFFICE_CHECKLIST = [
  { room: "Work areas", tasks: ["Desks and meeting rooms", "Bins emptied", "Floors vacuumed"] },
  { room: "Pantry", tasks: ["Counters and sink", "Appliances wiped", "Floor mopped"] },
  { room: "Washrooms", tasks: ["Toilets and basins", "Mirrors", "Supplies refilled", "Floor mopped"] },
];

type ServiceSeed = typeof services.$inferInsert & { addons?: Omit<typeof addons.$inferInsert, "serviceId">[] };

const SERVICES: ServiceSeed[] = [
  {
    slug: "home-cleaning",
    category: "home",
    nameEn: "Home cleaning",
    nameEs: "Limpieza del hogar",
    descriptionEn: "A trained, ID-verified cleaner for your bedrooms, living areas, kitchen and bathrooms. Before and after photos for every job.",
    descriptionEs: "Un profesional formado y verificado para dormitorios, salón, cocina y baños. Fotos de antes y después en cada servicio.",
    rateFils: aed(45),
    suppliesPerHourFils: aed(10),
    minHours: 2,
    maxHours: 8,
    partnerPayFils: aed(42),
    checklist: HOME_CHECKLIST,
    sortOrder: 1,
    addons: [
      { nameEn: "Inside fridge", nameEs: "Interior de la nevera", priceFils: aed(35), extraMinutes: 20, partnerShareFils: aed(20), sortOrder: 1 },
      { nameEn: "Inside oven", nameEs: "Interior del horno", priceFils: aed(45), extraMinutes: 30, partnerShareFils: aed(25), sortOrder: 2 },
      { nameEn: "Balcony", nameEs: "Balcón", priceFils: aed(40), extraMinutes: 30, partnerShareFils: aed(25), sortOrder: 3 },
      { nameEn: "Inside windows", nameEs: "Ventanas por dentro", priceFils: aed(60), extraMinutes: 45, partnerShareFils: aed(35), sortOrder: 4 },
      { nameEn: "Ironing (15 items)", nameEs: "Planchado (15 prendas)", priceFils: aed(50), extraMinutes: 40, partnerShareFils: aed(30), sortOrder: 5 },
    ],
  },
  {
    slug: "deep-cleaning",
    category: "home",
    nameEn: "Deep cleaning",
    nameEs: "Limpieza a fondo",
    descriptionEn: "Top-to-bottom clean including limescale, grout, cabinets and skirting boards.",
    descriptionEs: "Limpieza completa: cal, juntas, armarios y zócalos.",
    rateFils: aed(55),
    suppliesPerHourFils: aed(10),
    minHours: 3,
    maxHours: 10,
    partnerPayFils: aed(45),
    checklist: DEEP_CHECKLIST,
    sortOrder: 2,
    addons: [
      { nameEn: "Inside oven", nameEs: "Interior del horno", priceFils: aed(45), extraMinutes: 30, partnerShareFils: aed(25), sortOrder: 1 },
      { nameEn: "Inside windows", nameEs: "Ventanas por dentro", priceFils: aed(60), extraMinutes: 45, partnerShareFils: aed(35), sortOrder: 2 },
      { nameEn: "Inside fridge", nameEs: "Interior de la nevera", priceFils: aed(35), extraMinutes: 20, partnerShareFils: aed(20), sortOrder: 3 },
    ],
  },
  {
    slug: "move-in-out",
    category: "home",
    nameEn: "Move in/out",
    nameEs: "Mudanza (entrada/salida)",
    descriptionEn: "Empty-home deep clean so you get your deposit back or move into a spotless place.",
    descriptionEs: "Limpieza a fondo de vivienda vacía para recuperar la fianza o entrar a vivir.",
    rateFils: aed(55),
    suppliesPerHourFils: aed(10),
    minHours: 3,
    maxHours: 10,
    partnerPayFils: aed(45),
    checklist: DEEP_CHECKLIST,
    sortOrder: 3,
  },
  {
    slug: "sofa-carpet",
    category: "home",
    nameEn: "Sofa and carpet",
    nameEs: "Sofás y alfombras",
    descriptionEn: "Shampoo and extraction cleaning for sofas, rugs and carpets.",
    descriptionEs: "Limpieza con champú y extracción de sofás, alfombras y moquetas.",
    pricingModel: "per_unit",
    rateFils: aed(90),
    unitLabelEn: "item",
    unitLabelEs: "pieza",
    minutesPerUnit: 45,
    partnerShareBps: 6000,
    checklist: [{ room: "Items", tasks: ["Pre-vacuum", "Shampoo and extraction", "Spot treatment"] }],
    sortOrder: 4,
  },
  {
    slug: "ac-cleaning",
    category: "home",
    nameEn: "AC cleaning",
    nameEs: "Limpieza de aire acondicionado",
    descriptionEn: "Filters, coils, drain line and blower cleaned by a technician.",
    descriptionEs: "Un técnico limpia filtros, serpentines, desagüe y ventilador.",
    pricingModel: "per_unit",
    rateFils: aed(110),
    unitLabelEn: "unit",
    unitLabelEs: "unidad",
    minutesPerUnit: 60,
    partnerShareBps: 6000,
    checklist: [{ room: "Each unit", tasks: ["Filters washed and dried", "Coil foam-cleaned", "Drain line flushed", "Blower wheel cleaned", "Gas pressure checked", "Outlet temperature reading"] }],
    sortOrder: 5,
    addons: [
      { nameEn: "Gas top-up (R410A)", nameEs: "Recarga de gas (R410A)", priceFils: aed(120), partnerShareFils: aed(72), onSiteOnly: true, sortOrder: 1 },
      { nameEn: "Drain line replacement", nameEs: "Cambio de tubo de desagüe", priceFils: aed(80), partnerShareFils: aed(48), onSiteOnly: true, sortOrder: 2 },
    ],
  },
  {
    slug: "disinfection",
    category: "home",
    nameEn: "Disinfection",
    nameEs: "Desinfección",
    descriptionEn: "Hospital-grade disinfection of high-touch surfaces.",
    descriptionEs: "Desinfección de grado hospitalario de superficies de contacto.",
    rateFils: aed(60),
    minHours: 2,
    maxHours: 6,
    partnerPayFils: aed(45),
    checklist: [{ room: "All rooms", tasks: ["High-touch surfaces", "Door handles and switches", "Bathrooms", "Kitchen"] }],
    sortOrder: 6,
  },
  {
    slug: "office-cleaning",
    category: "business",
    nameEn: "Office cleaning",
    nameEs: "Limpieza de oficinas",
    descriptionEn: "Desks, meeting rooms, pantry and washrooms — one-off or on a schedule.",
    descriptionEs: "Puestos, salas de reuniones, office y aseos, puntual o con calendario.",
    rateFils: aed(50),
    suppliesPerHourFils: aed(10),
    minHours: 2,
    maxHours: 12,
    maxCleaners: 6,
    partnerPayFils: aed(40),
    checklist: OFFICE_CHECKLIST,
    sortOrder: 7,
  },
  {
    slug: "post-construction",
    category: "business",
    nameEn: "Post-construction",
    nameEs: "Fin de obra",
    descriptionEn: "Dust, paint and debris removal after fit-out or renovation.",
    descriptionEs: "Retirada de polvo, pintura y restos tras una reforma.",
    rateFils: aed(60),
    suppliesPerHourFils: aed(15),
    minHours: 4,
    maxHours: 12,
    maxCleaners: 8,
    partnerPayFils: aed(45),
    checklist: DEEP_CHECKLIST,
    sortOrder: 8,
  },
];

export async function seedCatalog(ctx: AppContext) {
  const added = { zones: 0, services: 0, addons: 0, rules: 0, promotions: 0 };
  for (const [slug, nameEn, nameEs, lat, lng] of ZONES) {
    const rows = await ctx.db.insert(zones).values({ slug, nameEn, nameEs, lat, lng, radiusKm: 3 }).onConflictDoNothing().returning();
    added.zones += rows.length;
  }
  for (const { addons: extras, ...svc } of SERVICES) {
    const [row] = await ctx.db.insert(services).values(svc).onConflictDoNothing().returning();
    if (!row) continue;
    added.services++;
    if (extras?.length) {
      await ctx.db.insert(addons).values(extras.map((a) => ({ ...a, serviceId: row.id })));
      added.addons += extras.length;
    }
    if (svc.slug === "home-cleaning") {
      await ctx.db.insert(timeRules).values([
        { serviceId: row.id, name: "Midday off-peak", days: [], startTime: "12:00", endTime: "16:00", pctBps: -1000 },
        { serviceId: row.id, name: "Weekend peak", days: [6], startTime: "08:00", endTime: "12:00", pctBps: 1000 },
      ]);
      added.rules += 2;
    }
  }
  const deep = await ctx.db.query.services.findFirst({ where: eq(services.slug, "deep-cleaning") });
  const promos = await ctx.db
    .insert(promotions)
    .values([
      { code: "WELCOME25", description: "AED 25 off your first booking", type: "fixed", amountFils: aed(25), firstBookingOnly: true },
      { code: "NATIONALDAY", description: "20% off the deep cleaning rate", type: "percent", percentBps: 2000, serviceId: deep?.id, validTo: new Date("2026-12-03T20:00:00Z") },
    ])
    .onConflictDoNothing()
    .returning();
  added.promotions = promos.length;
  return added;
}

export async function seedIfEmpty(ctx: AppContext) {
  const [row] = await ctx.db.select({ n: count() }).from(services);
  if ((row?.n ?? 0) > 0) return;
  const added = await seedCatalog(ctx);
  ctx.logger.info(added, "Loaded the starting catalog (sample prices from the design)");
}

// CLI: pnpm seed:catalog
if (process.argv[1]?.endsWith("seed-catalog.ts")) {
  const { bootstrap } = await import("../bootstrap");
  const { ctx, handle } = await bootstrap();
  console.log("Added:", await seedCatalog(ctx));
  await handle.close();
}
