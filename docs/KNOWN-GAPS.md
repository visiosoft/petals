# Known gaps and next steps

Reported by the screen builders on 1 Dec 2026. None blocks the main flows; each is a decision or a small server addition.

## Needs a business decision
- **Wallet top-up, saved cards list, individual invoices/PDFs** for customers (no endpoints yet).
- **Partner payout batches and a refund-approval queue** (design shows both; today Finance records each payout and refunds are limited by role instead).
- **Cash reconciliation tab** (partners who collected cash).
- **Contract renewal / change requests** for business accounts.
- **Waitlist** for fully booked slots; **auto-rebook** when a partner cancels.

- **Sales tax** is set to zero (`VAT_RATE_BPS` in `packages/shared`); confirm with an accountant.

## Small server additions
- Spanish text for server-generated labels: checklist rooms/tasks, price-line labels, zone names, quiz questions, alert messages.
- Partner incidents: a category field, and replies on a report. Masked calls to the customer.
- Quote/booking: add `serviceId` and `addressId` to booking lists so "Book again" needs one call.
- ETA in the booking detail (today it only arrives with live location events).
- Admin: bulk booking actions, atomic reassign, delete for services/add-ons/zones, notification templates, tax and integration settings, paging on partners and audit log, a booking-chat view.
- Payment return: deep link back into the apps after paying (today the apps poll until the webhook confirms).
- Partner earnings: comparison with the previous period, monthly statements, next payout date.

## Needs a development build or accounts
- **Background location** for cleaners (needs `expo-task-manager` in an EAS development build).
- **Push notifications** need an Expo/EAS project id.
- **Stripe test keys** and **Quo key/number** (see README).
- Real **photo storage (S3)** and a production **PostgreSQL** before going live.

## Not tested yet
- The mobile apps on a real phone (they build for Android and iOS and pass Expo's checks, but no one has tapped through them yet).
- Quo delivery to US numbers (`pnpm sms:test`).
