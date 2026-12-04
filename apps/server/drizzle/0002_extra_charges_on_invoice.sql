ALTER TABLE "extra_charges" ADD COLUMN "on_account" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "extra_charges" ADD COLUMN "invoice_id" uuid;--> statement-breakpoint
-- Extras approved on business invoice bookings before this change were marked paid but never billed:
-- put them on account so the next invoice run bills them. Ones really paid by card or wallet are left alone.
UPDATE "extra_charges" AS e SET "on_account" = true
FROM "bookings" AS b
WHERE b."id" = e."booking_id"
  AND e."status" = 'paid'
  AND b."business_id" IS NOT NULL
  AND (b."payment_method" = 'invoice' OR b."invoice_id" IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM "payments" AS p WHERE p."extra_charge_id" = e."id" AND p."state" = 'succeeded')
  AND NOT EXISTS (SELECT 1 FROM "ledger_entries" AS l WHERE l."booking_id" = e."booking_id" AND l."kind" = 'wallet_spend' AND l."amount_fils" = -(e."amount_fils" + e."vat_fils"));
