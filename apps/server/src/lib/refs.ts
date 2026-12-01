import { sql } from "drizzle-orm";
import type { Db } from "../db/client";

type Seq = "booking_ref_seq" | "issue_ref_seq" | "invoice_ref_seq" | "contract_ref_seq" | "partner_ref_seq";

async function next(db: Db, seq: Seq): Promise<number> {
  const res = await db.execute(sql.raw(`select nextval('${seq}') as v`));
  const rows = (res as unknown as { rows?: { v: string | number }[] }).rows ?? (res as unknown as { v: string | number }[]);
  return Number(rows[0]!.v);
}

export const nextBookingRef = async (db: Db) => `PC-${await next(db, "booking_ref_seq")}`;
export const nextIssueRef = async (db: Db) => `ISS-${await next(db, "issue_ref_seq")}`;
export const nextPartnerCode = async (db: Db) => `P-${String(await next(db, "partner_ref_seq")).padStart(5, "0")}`;
export const nextContractRef = async (db: Db) => `PC-CT-${String(await next(db, "contract_ref_seq")).padStart(4, "0")}`;
export async function nextInvoiceRef(db: Db, period: string, business: boolean) {
  return `INV-${business ? "B-" : ""}${period}-${String(await next(db, "invoice_ref_seq")).padStart(4, "0")}`;
}
