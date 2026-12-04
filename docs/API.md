# API endpoints

Generated from `apps/server/src/routes/*.ts` and `modules/auth|users/routes.ts`. Request bodies are validated with zod in those files. All amounts are integer **US cents** (fields are still named `*Fils`). Times are ISO strings (UTC); show them in America/Los_Angeles.


## `src/routes\admin.routes.ts`

- `GET    /v1/admin/overview`
- `GET    /v1/admin/live`
- `GET    /v1/admin/alerts`
- `GET    /v1/admin/reports`
- `GET    /v1/admin/bookings`
- `GET    /v1/admin/bookings/export.csv`
- `GET    /v1/admin/bookings/:id`
- `POST   /v1/admin/quote`
- `POST   /v1/admin/bookings`
- `POST   /v1/admin/bookings/:id/payment-link`
- `POST   /v1/admin/bookings/:id/mark-paid`
- `POST   /v1/admin/bookings/:id/refund`
- `POST   /v1/admin/bookings/:id/cancel`
- `POST   /v1/admin/bookings/:id/reschedule`
- `POST   /v1/admin/bookings/:id/status`
- `POST   /v1/admin/bookings/:id/notes`
- `GET    /v1/admin/bookings/:id/candidates`
- `POST   /v1/admin/bookings/:id/assign`
- `POST   /v1/admin/bookings/:id/unassign`
- `POST   /v1/admin/bookings/:id/broadcast`
- `GET    /v1/admin/settings`
- `PUT    /v1/admin/settings/:key`
- `GET    /v1/admin/customers`
- `GET    /v1/admin/customers/lookup`
- `GET    /v1/admin/customers/:id`
- `POST   /v1/admin/customers/:id/notes`
- `POST   /v1/admin/customers/:id/wallet-credit`
- `POST   /v1/admin/customers/:id/addresses`
- `GET    /v1/admin/businesses`
- `POST   /v1/admin/businesses`
- `GET    /v1/admin/businesses/:id`
- `PATCH  /v1/admin/businesses/:id`
- `POST   /v1/admin/businesses/:id/sites`
- `POST   /v1/admin/businesses/:id/members`
- `POST   /v1/admin/businesses/:id/contracts`
- `PATCH  /v1/admin/contracts/:id`
- `GET    /v1/admin/invoices`
- `POST   /v1/admin/invoices/generate`
- `POST   /v1/admin/invoices/:id/mark-paid`
- `GET    /v1/admin/partners`
- `GET    /v1/admin/partners/:id`
- `POST   /v1/admin/partners/:id/review`
- `POST   /v1/admin/partners/:id/strikes`
- `POST   /v1/admin/partners/:id/suspend`
- `POST   /v1/admin/partners/:id/notes`
- `POST   /v1/admin/partners/:id/adjustments`
- `GET    /v1/admin/partners/:id/bank` → `{holderName, routingNumber, accountNumber, bankName}`
- `GET    /v1/admin/catalog`
- `POST   /v1/admin/services`
- `PUT    /v1/admin/services/:id`
- `POST   /v1/admin/addons`
- `PUT    /v1/admin/addons/:id`
- `POST   /v1/admin/time-rules`
- `PUT    /v1/admin/time-rules/:id`
- `DELETE /v1/admin/time-rules/:id`
- `POST   /v1/admin/zones`
- `PUT    /v1/admin/zones/:id`
- `GET    /v1/admin/promotions`
- `POST   /v1/admin/promotions`
- `PUT    /v1/admin/promotions/:id`
- `POST   /v1/admin/broadcasts/audience`
- `GET    /v1/admin/broadcasts`
- `POST   /v1/admin/broadcasts`
- `GET    /v1/admin/finance/summary`
- `GET    /v1/admin/finance/balances`
- `GET    /v1/admin/finance/payouts`
- `POST   /v1/admin/finance/payouts`
- `GET    /v1/admin/finance/transactions`
- `GET    /v1/admin/finance/export.csv`
- `GET    /v1/admin/issues`
- `GET    /v1/admin/issues/:id`
- `POST   /v1/admin/issues/:id/messages`
- `POST   /v1/admin/issues/:id/offer`
- `POST   /v1/admin/issues/:id/resolve`
- `POST   /v1/admin/issues/:id/escalate`
- `POST   /v1/admin/sos/:id/resolve`
- `GET    /v1/admin/staff`
- `POST   /v1/admin/staff`
- `PATCH  /v1/admin/staff/:id`
- `GET    /v1/admin/audit`

## `src/routes\customer.routes.ts`

- `GET    /v1/me/summary`
- `PATCH  /v1/me/email`
- `GET    /v1/me/addresses`
- `POST   /v1/me/addresses`
- `PUT    /v1/me/addresses/:id`
- `DELETE /v1/me/addresses/:id`
- `POST   /v1/bookings`
- `GET    /v1/bookings`
- `GET    /v1/bookings/:id`
- `POST   /v1/bookings/:id/pay`
- `POST   /v1/bookings/:id/extra-charges/:chargeId/pay`
- `POST   /v1/bookings/:id/reschedule`
- `POST   /v1/bookings/:id/cancel`
- `POST   /v1/bookings/:id/confirm`
- `POST   /v1/bookings/:id/rating`
- `POST   /v1/bookings/:id/extra-charges/:chargeId`
- `GET    /v1/bookings/:id/messages`
- `POST   /v1/bookings/:id/messages`
- `POST   /v1/issues`
- `GET    /v1/issues`
- `GET    /v1/issues/:id`
- `POST   /v1/issues/:id/messages`
- `POST   /v1/issues/:id/choose`
- `GET    /v1/subscriptions`
- `PATCH  /v1/subscriptions/:id`
- `POST   /v1/subscriptions/:id/visits/:bookingId/skip`
- `GET    /v1/me/wallet`
- `GET    /v1/me/favourites`
- `PUT    /v1/me/favourites/:partnerId`
- `DELETE /v1/me/favourites/:partnerId`
- `GET    /v1/me/referral`
- `POST   /v1/me/referral`
- `GET    /v1/business`
- `GET    /v1/business/:id`
- `POST   /v1/business/:id/sites`
- `POST   /v1/business/:id/members`
- `DELETE /v1/business/:id/members/:userId`
- `POST   /v1/business/invoices/:invoiceId/pay`
- `GET    /v1/me/notifications`
- `POST   /v1/me/notifications/read`
- `POST   /v1/me/push-token`

## `src/routes\partner.routes.ts`

- `GET    /v1/partner/me`
- `PATCH  /v1/partner/me`
- `POST   /v1/partner/documents` — `type`: `id_front`, `id_back` (expiry required), `work_authorization`, `selfie`, `driving_licence`, `training`
- `PUT    /v1/partner/bank` — `{holderName, routingNumber, accountNumber}`; errors `invalid_routing_number`, `invalid_account_number`
- `GET    /v1/partner/quiz`
- `POST   /v1/partner/quiz`
- `POST   /v1/partner/submit`
- `POST   /v1/partner/online`
- `POST   /v1/partner/location`
- `PUT    /v1/partner/availability`
- `GET    /v1/partner/time-off`
- `POST   /v1/partner/time-off`
- `DELETE /v1/partner/time-off/:id`
- `GET    /v1/partner/offers`
- `POST   /v1/partner/offers/:id/accept`
- `POST   /v1/partner/offers/:id/decline`
- `GET    /v1/partner/jobs`
- `GET    /v1/partner/jobs/:id`
- `POST   /v1/partner/jobs/:id/start-trip`
- `POST   /v1/partner/jobs/:id/late`
- `POST   /v1/partner/jobs/:id/check-in`
- `POST   /v1/partner/jobs/:id/photos`
- `PATCH  /v1/partner/jobs/:id/checklist/:itemId`
- `POST   /v1/partner/jobs/:id/complete`
- `POST   /v1/partner/jobs/:id/extra-charges`
- `POST   /v1/partner/jobs/:id/drop`
- `GET    /v1/partner/jobs/:id/messages`
- `POST   /v1/partner/jobs/:id/messages`
- `GET    /v1/partner/earnings`
- `GET    /v1/partner/payouts`
- `GET    /v1/partner/ratings`
- `POST   /v1/partner/sos`
- `POST   /v1/partner/sos/:id/cancel`
- `GET    /v1/partner/sos/active`
- `POST   /v1/partner/incidents`
- `GET    /v1/partner/incidents`
- `GET    /v1/partner/incidents/:id`
- `GET    /v1/partner/catalog`

## `src/routes\public.routes.ts`

- `POST   /v1/payments/webhook`
- `GET    /v1/catalog`
- `POST   /v1/quote`
- `GET    /v1/availability`
- `POST   /v1/uploads`
- `GET    /pay/done`
- `POST   /dev/seed-demo`
- `GET    /dev/pay/:paymentId`
- `POST   /dev/pay/:paymentId/complete`
- `POST   /dev/pay/:paymentId/fail`

## `src/modules/auth/routes.ts`

- `POST   /v1/auth/otp/request`
- `POST   /v1/auth/otp/verify`
- `POST   /v1/auth/refresh`
- `POST   /v1/auth/logout`
- `POST   /v1/admin/auth/login`
- `POST   /v1/admin/auth/2fa`

## `src/modules/users/routes.ts`

- `GET    /v1/me`
- `PATCH  /v1/me`
