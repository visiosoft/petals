/**
 * Starting catalog from the design (sample prices — confirm with the business,
 * then edit in Admin › Services & pricing). Loaded automatically on first start.
 *   pnpm seed:catalog   (only adds what's missing)
 */
import { count, eq } from "drizzle-orm";
import type { AppContext } from "../context";
import { addons, promotions, services, timeRules, zones } from "../db/schema";
import { usd } from "@petals/shared";

const ZONES: [string, string, string, number, number][] = [
  // San Jose: where the office is.
  ["downtown-san-jose", "Downtown San Jose", "Centro de San José", 37.3355, -121.8893],
  ["north-san-jose", "North San Jose", "Norte de San José", 37.3873, -121.93],
  ["rose-garden", "Rose Garden", "Rose Garden", 37.333, -121.93],
  ["willow-glen", "Willow Glen", "Willow Glen", 37.305, -121.9],
  ["west-san-jose", "West San Jose", "Oeste de San José", 37.298, -121.99],
  ["cambrian", "Cambrian", "Cambrian", 37.257, -121.93],
  ["almaden-valley", "Almaden Valley", "Almaden Valley", 37.22, -121.86],
  ["berryessa", "Berryessa", "Berryessa", 37.386, -121.86],
  ["east-san-jose", "East San Jose", "Este de San José", 37.35, -121.825],
  ["evergreen", "Evergreen", "Evergreen", 37.31, -121.79],
  ["santa-teresa", "Santa Teresa", "Santa Teresa", 37.235, -121.79],
  // Los Angeles: used by the sample data.
  ["santa-monica", "Santa Monica", "Santa Monica", 34.0195, -118.4912],
  ["venice", "Venice", "Venice", 33.985, -118.4695],
  ["west-la", "West LA", "West LA", 34.0407, -118.4468],
  ["beverly-hills", "Beverly Hills", "Beverly Hills", 34.0736, -118.4004],
  ["hollywood", "Hollywood", "Hollywood", 34.0928, -118.3287],
  ["downtown-la", "Downtown LA", "Centro de Los Ángeles", 34.0407, -118.2468],
  ["silver-lake", "Silver Lake", "Silver Lake", 34.0869, -118.2702],
  ["pasadena", "Pasadena", "Pasadena", 34.1478, -118.1445],
  ["glendale", "Glendale", "Glendale", 34.1425, -118.2551],
  ["long-beach", "Long Beach", "Long Beach", 33.7701, -118.1937],
  ["torrance", "Torrance", "Torrance", 33.8358, -118.3406],
  ["anaheim", "Anaheim", "Anaheim", 33.8366, -117.9143],
  ["irvine", "Irvine", "Irvine", 33.6846, -117.8265],
  ["newport-beach", "Newport Beach", "Newport Beach", 33.6189, -117.9298],
];

const HOME_CHECKLIST = [
  { room: "Kitchen", tasks: ["Counters, sink and stovetop", "Cabinet fronts wiped", "Floor mopped"] },
  { room: "Living room", tasks: ["Dusting and surfaces", "Floor vacuumed and mopped"] },
  { room: "Bedrooms", tasks: ["Dusting and surfaces", "Beds made", "Floors"] },
  { room: "Bathrooms", tasks: ["Toilet, shower and mirrors", "Floor mopped"] },
  { room: "Finish", tasks: ["Trash emptied"] },
];
const DEEP_CHECKLIST = [
  { room: "Kitchen", tasks: ["Degrease counters and stovetop", "Cabinets inside and out", "Appliance fronts", "Floor scrubbed"] },
  { room: "Living areas", tasks: ["High and low dusting", "Baseboards", "Light switches and doors", "Floors"] },
  { room: "Bedrooms", tasks: ["Closet doors", "Under beds", "Floors"] },
  { room: "Bathrooms", tasks: ["Hard-water stain removal", "Grout scrubbed", "Fixtures polished", "Floor"] },
];
const OFFICE_CHECKLIST = [
  { room: "Work areas", tasks: ["Desks and meeting rooms", "Trash emptied", "Floors vacuumed"] },
  { room: "Break room", tasks: ["Counters and sink", "Appliances wiped", "Floor mopped"] },
  { room: "Restrooms", tasks: ["Toilets and basins", "Mirrors", "Supplies refilled", "Floor mopped"] },
];

type ServiceSeed = typeof services.$inferInsert & { addons?: Omit<typeof addons.$inferInsert, "serviceId">[] };

const SERVICES: ServiceSeed[] = [
  {
    slug: "home-cleaning",
    category: "home",
    nameEn: "Home cleaning",
    nameEs: "Limpieza del hogar",
    descriptionEn: "An ID-checked cleaner for your bedrooms, living areas, kitchen and bathrooms. Before and after photos for every job.",
    descriptionEs: "Un profesional con identidad verificada para recámaras, sala, cocina y baños. Fotos de antes y después en cada servicio.",
    rateFils: usd(45),
    suppliesPerHourFils: usd(8),
    minHours: 2,
    maxHours: 8,
    partnerPayFils: usd(28),
    checklist: HOME_CHECKLIST,
    sortOrder: 1,
    addons: [
      { nameEn: "Inside fridge", nameEs: "Interior del refrigerador", priceFils: usd(30), extraMinutes: 20, partnerShareFils: usd(18), sortOrder: 1 },
      { nameEn: "Inside oven", nameEs: "Interior del horno", priceFils: usd(35), extraMinutes: 30, partnerShareFils: usd(21), sortOrder: 2 },
      { nameEn: "Balcony", nameEs: "Balcón", priceFils: usd(30), extraMinutes: 30, partnerShareFils: usd(18), sortOrder: 3 },
      { nameEn: "Inside windows", nameEs: "Ventanas por dentro", priceFils: usd(45), extraMinutes: 45, partnerShareFils: usd(27), sortOrder: 4 },
      { nameEn: "Ironing (15 items)", nameEs: "Planchado (15 prendas)", priceFils: usd(35), extraMinutes: 40, partnerShareFils: usd(21), sortOrder: 5 },
    ],
  },
  {
    slug: "deep-cleaning",
    category: "home",
    nameEn: "Deep cleaning",
    nameEs: "Limpieza a fondo",
    descriptionEn: "Top-to-bottom clean including hard-water stains, grout, cabinets and baseboards.",
    descriptionEs: "Limpieza completa: sarro, juntas, gabinetes y zócalos.",
    rateFils: usd(60),
    suppliesPerHourFils: usd(8),
    minHours: 3,
    maxHours: 10,
    partnerPayFils: usd(32),
    checklist: DEEP_CHECKLIST,
    sortOrder: 2,
    addons: [
      { nameEn: "Inside oven", nameEs: "Interior del horno", priceFils: usd(35), extraMinutes: 30, partnerShareFils: usd(21), sortOrder: 1 },
      { nameEn: "Inside windows", nameEs: "Ventanas por dentro", priceFils: usd(45), extraMinutes: 45, partnerShareFils: usd(27), sortOrder: 2 },
      { nameEn: "Inside fridge", nameEs: "Interior del refrigerador", priceFils: usd(30), extraMinutes: 20, partnerShareFils: usd(18), sortOrder: 3 },
    ],
  },
  {
    slug: "move-in-out",
    category: "home",
    nameEn: "Move in/out",
    nameEs: "Mudanza (entrada/salida)",
    descriptionEn: "Empty-home deep clean so you get your deposit back or move into a spotless place.",
    descriptionEs: "Limpieza a fondo de casa vacía para recuperar el depósito o mudarte a un lugar impecable.",
    rateFils: usd(60),
    suppliesPerHourFils: usd(8),
    minHours: 3,
    maxHours: 10,
    partnerPayFils: usd(32),
    checklist: DEEP_CHECKLIST,
    sortOrder: 3,
  },
  {
    slug: "sofa-carpet",
    category: "home",
    nameEn: "Sofa and carpet",
    nameEs: "Sofás y alfombras",
    descriptionEn: "Shampoo and extraction cleaning for sofas, rugs and carpets.",
    descriptionEs: "Limpieza con champú y extracción de sofás, tapetes y alfombras.",
    pricingModel: "per_unit",
    rateFils: usd(90),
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
    rateFils: usd(110),
    unitLabelEn: "unit",
    unitLabelEs: "unidad",
    minutesPerUnit: 60,
    partnerShareBps: 6000,
    checklist: [{ room: "Each unit", tasks: ["Filters washed and dried", "Coil foam-cleaned", "Drain line flushed", "Blower wheel cleaned", "Refrigerant pressure checked", "Outlet temperature reading"] }],
    sortOrder: 5,
    addons: [
      { nameEn: "Gas top-up (R410A)", nameEs: "Recarga de gas (R410A)", priceFils: usd(150), partnerShareFils: usd(90), onSiteOnly: true, sortOrder: 1 },
      { nameEn: "Drain line replacement", nameEs: "Cambio de la línea de desagüe", priceFils: usd(90), partnerShareFils: usd(54), onSiteOnly: true, sortOrder: 2 },
    ],
  },
  {
    slug: "disinfection",
    category: "home",
    nameEn: "Disinfection",
    nameEs: "Desinfección",
    descriptionEn: "Hospital-grade disinfection of high-touch surfaces.",
    descriptionEs: "Desinfección de grado hospitalario de superficies de contacto.",
    rateFils: usd(55),
    minHours: 2,
    maxHours: 6,
    partnerPayFils: usd(30),
    checklist: [{ room: "All rooms", tasks: ["High-touch surfaces", "Door handles and switches", "Bathrooms", "Kitchen"] }],
    sortOrder: 6,
  },
  {
    slug: "office-cleaning",
    category: "business",
    nameEn: "Office cleaning",
    nameEs: "Limpieza de oficinas",
    descriptionEn: "Desks, meeting rooms, break room and restrooms — one-time or on a schedule.",
    descriptionEs: "Escritorios, salas de juntas, cocineta y baños, una sola vez o con horario fijo.",
    rateFils: usd(45),
    suppliesPerHourFils: usd(8),
    minHours: 2,
    maxHours: 12,
    maxCleaners: 6,
    partnerPayFils: usd(26),
    checklist: OFFICE_CHECKLIST,
    sortOrder: 7,
  },
  {
    slug: "post-construction",
    category: "business",
    nameEn: "Post-construction",
    nameEs: "Fin de obra",
    descriptionEn: "Dust, paint and debris removal after construction or remodeling.",
    descriptionEs: "Retirada de polvo, pintura y restos después de una remodelación.",
    rateFils: usd(60),
    suppliesPerHourFils: usd(12),
    minHours: 4,
    maxHours: 12,
    maxCleaners: 8,
    partnerPayFils: usd(32),
    checklist: DEEP_CHECKLIST,
    sortOrder: 8,
  },
  {
    slug: "kitchen-deep-clean",
    category: "home",
    nameEn: "Kitchen deep clean",
    nameEs: "Limpieza profunda de cocina",
    rateFils: usd(55),
    minHours: 2,
    maxHours: 6,
    partnerPayFils: usd(33),
    checklist: [{ room: "Tasks", tasks: ["Degrease counters and stovetop", "Cabinets and appliance fronts", "Floor scrubbed"] }],
    sortOrder: 9,
  },
  {
    slug: "bathroom-deep-clean",
    category: "home",
    nameEn: "Bathroom deep clean",
    nameEs: "Limpieza profunda de baños",
    rateFils: usd(55),
    minHours: 1,
    maxHours: 5,
    partnerPayFils: usd(33),
    checklist: [{ room: "Tasks", tasks: ["Hard-water stain removal", "Grout scrubbed", "Fixtures polished"] }],
    sortOrder: 10,
  },
  {
    slug: "mattress-cleaning",
    category: "home",
    nameEn: "Mattress cleaning",
    nameEs: "Limpieza de colchones",
    rateFils: usd(50),
    minHours: 1,
    maxHours: 4,
    partnerPayFils: usd(30),
    checklist: [{ room: "Tasks", tasks: ["Vacuum", "Extraction clean", "Spot treatment"] }],
    sortOrder: 11,
  },
  {
    slug: "curtain-cleaning",
    category: "home",
    nameEn: "Curtain cleaning",
    nameEs: "Limpieza de cortinas",
    rateFils: usd(50),
    minHours: 1,
    maxHours: 5,
    partnerPayFils: usd(30),
    checklist: [{ room: "Tasks", tasks: ["Dust removal", "Steam clean", "Rehang"] }],
    sortOrder: 12,
  },
  {
    slug: "laundry-ironing",
    category: "home",
    nameEn: "Laundry and ironing",
    nameEs: "Lavado y planchado",
    rateFils: usd(35),
    minHours: 2,
    maxHours: 8,
    partnerPayFils: usd(21),
    checklist: [{ room: "Tasks", tasks: ["Wash and dry", "Fold", "Iron"] }],
    sortOrder: 13,
  },
  {
    slug: "yard-cleaning",
    category: "home",
    nameEn: "Yard cleaning",
    nameEs: "Limpieza de patio",
    rateFils: usd(45),
    minHours: 2,
    maxHours: 8,
    partnerPayFils: usd(27),
    checklist: [{ room: "Tasks", tasks: ["Sweep", "Remove leaves and rubbish", "Wash paving"] }],
    sortOrder: 14,
  },
  {
    slug: "gardening-lawn",
    category: "home",
    nameEn: "Gardening and lawn",
    nameEs: "Jardinería y césped",
    rateFils: usd(50),
    minHours: 2,
    maxHours: 8,
    partnerPayFils: usd(30),
    checklist: [{ room: "Tasks", tasks: ["Mow", "Trim and weed", "Remove cuttings"] }],
    sortOrder: 15,
  },
  {
    slug: "pool-cleaning",
    category: "home",
    nameEn: "Pool cleaning",
    nameEs: "Limpieza de piscina",
    rateFils: usd(65),
    minHours: 1,
    maxHours: 5,
    partnerPayFils: usd(39),
    checklist: [{ room: "Tasks", tasks: ["Skim and brush", "Vacuum", "Check water"] }],
    sortOrder: 16,
  },
  {
    slug: "parking-garage",
    category: "home",
    nameEn: "Parking and garage",
    nameEs: "Estacionamiento y garaje",
    rateFils: usd(45),
    minHours: 1,
    maxHours: 6,
    partnerPayFils: usd(27),
    checklist: [{ room: "Tasks", tasks: ["Sweep", "Degrease stains", "Wash floor"] }],
    sortOrder: 17,
  },
  {
    slug: "pressure-washing",
    category: "home",
    nameEn: "Pressure washing",
    nameEs: "Lavado a presión",
    rateFils: usd(60),
    minHours: 2,
    maxHours: 8,
    partnerPayFils: usd(36),
    checklist: [{ room: "Tasks", tasks: ["Driveway and paths", "Walls and terrace"] }],
    sortOrder: 18,
  },
  {
    slug: "window-facade",
    category: "home",
    nameEn: "Window and facade",
    nameEs: "Ventanas y fachada",
    rateFils: usd(55),
    minHours: 2,
    maxHours: 8,
    partnerPayFils: usd(33),
    checklist: [{ room: "Tasks", tasks: ["Glass inside and out", "Frames and sills"] }],
    sortOrder: 19,
  },
  {
    slug: "solar-panel-cleaning",
    category: "home",
    nameEn: "Solar panel cleaning",
    nameEs: "Limpieza de paneles solares",
    rateFils: usd(70),
    minHours: 1,
    maxHours: 5,
    partnerPayFils: usd(42),
    checklist: [{ room: "Tasks", tasks: ["Rinse", "Soft brush", "Visual check"] }],
    sortOrder: 20,
  },
  {
    slug: "water-tank-cleaning",
    category: "home",
    nameEn: "Water tank cleaning",
    nameEs: "Limpieza de tanques de agua",
    rateFils: usd(70),
    minHours: 2,
    maxHours: 6,
    partnerPayFils: usd(42),
    checklist: [{ room: "Tasks", tasks: ["Drain", "Scrub and disinfect", "Refill"] }],
    sortOrder: 21,
  },
  {
    slug: "pest-control",
    category: "home",
    nameEn: "Pest control",
    nameEs: "Control de plagas",
    rateFils: usd(75),
    minHours: 1,
    maxHours: 5,
    partnerPayFils: usd(45),
    checklist: [{ room: "Tasks", tasks: ["Inspection", "Treatment", "Advice"] }],
    sortOrder: 22,
  },
  {
    slug: "handyman",
    category: "home",
    nameEn: "Handyman",
    nameEs: "Reparaciones del hogar",
    rateFils: usd(65),
    minHours: 1,
    maxHours: 8,
    partnerPayFils: usd(39),
    checklist: [{ room: "Tasks", tasks: ["Small repairs", "Fitting and assembly"] }],
    sortOrder: 23,
  },
  {
    slug: "car-wash",
    category: "home",
    nameEn: "Car wash at home",
    nameEs: "Lavado de auto a domicilio",
    rateFils: usd(45),
    minHours: 1,
    maxHours: 4,
    partnerPayFils: usd(27),
    checklist: [{ room: "Tasks", tasks: ["Exterior wash", "Interior vacuum"] }],
    sortOrder: 24,
  },
];

export async function seedCatalog(ctx: AppContext) {
  const added = { zones: 0, services: 0, addons: 0, rules: 0, promotions: 0 };
  for (const [slug, nameEn, nameEs, lat, lng] of ZONES) {
    const rows = await ctx.db.insert(zones).values({ slug, nameEn, nameEs, lat, lng, radiusKm: 5 }).onConflictDoNothing().returning();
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
      { code: "WELCOME25", description: "$25 off your first booking", type: "fixed", amountFils: usd(25), firstBookingOnly: true },
      { code: "SPRING20", description: "20% off the deep cleaning rate", type: "percent", percentBps: 2000, serviceId: deep?.id, validTo: new Date("2027-06-01T07:00:00Z") },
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
