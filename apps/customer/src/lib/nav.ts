import type { BookingDetail } from "./types";

export interface BookParams {
  serviceId?: string;
  frequency?: "once" | "weekly" | "biweekly" | "monthly";
  partnerId?: string;
  businessId?: string;
  siteId?: string;
  /** Prefill size and address from an earlier booking ("Book again", "Make it weekly"). */
  fromBooking?: BookingDetail;
}

/** Route to the booking flow with its prefill parameters (all strings). */
export function bookHref(p: BookParams) {
  const params: Record<string, string> = {};
  const b = p.fromBooking;
  const serviceId = p.serviceId ?? b?.service?.id;
  if (serviceId) params.serviceId = serviceId;
  if (p.frequency) params.frequency = p.frequency;
  const partner = p.partnerId ?? b?.partners[0]?.id;
  if (partner) params.partnerId = partner;
  if (p.businessId ?? b?.businessId) params.businessId = (p.businessId ?? b?.businessId)!;
  if (p.siteId ?? b?.siteId) params.siteId = (p.siteId ?? b?.siteId)!;
  if (b) {
    params.cleaners = String(b.cleaners);
    params.durationMin = String(b.durationMin);
    if (b.units) params.units = String(b.units);
    params.supplies = b.bringSupplies ? "1" : "0";
    if (b.propertyType) params.propertyType = b.propertyType;
    if (b.bedrooms != null) params.bedrooms = String(b.bedrooms);
    if (b.address.line1) params.addressLine = b.address.line1;
    if (b.addons.length) params.addonIds = b.addons.map((a) => a.id).join(",");
  }
  return { pathname: "/book" as const, params };
}
