# Publishing to Google Play

Two separate listings: **Petals** (customers) and **Petals Partner** (cleaners). Play's rules change; where this page and Play Console disagree, Play Console is right.

## Blockers, in order

| # | What | Who | Notes |
|---|---|---|---|
| 1 | Play developer account | Owner | One-time fee and identity check. A company account needs a D-U-N-S number. A new personal account must run a closed test (12 testers for 14 days) before it can publish to everyone. |
| 2 | Final package names | Owner | Now `ae.petals.customer` and `ae.petals.partner`. They can never change after the first upload. For a US company, something like `com.<yourdomain>.customer` is the usual form. |
| 3 | Hosted server with `https` | Owner + developer | API, Postgres, photo storage, Stripe, SMS. Store builds need `EXPO_PUBLIC_API_URL` set to it. Then remove `usesCleartextTraffic` from both `app.json` files. |
| 4 | Privacy policy at a public URL | Owner (lawyer) | Built: `/privacy` on the API site. Needs legal review and `PRIVACY_EMAIL`. |
| 5 | Web page for account deletion | Done | `/delete-account` on the API site: confirms by texted code. |
| 6 | Upload signing key | Developer, with owner's OK | Current APKs are signed with Android's debug key, which Play rejects. Back the key and its password up somewhere safe. |
| 7 | App bundle (`.aab`) | Developer | `gradlew bundleRelease` with the upload key. Drop the arm64-only flag so 32-bit phones are included. |
| 8 | Google Maps Android key | Owner | Without it, in-app maps show "map isn't available". Restrict it to the package name and to both the upload and Play signing certificates. |
| 9 | Own icons and store graphics | Owner / designer | App icons are still Expo defaults. Each listing needs a 512×512 icon, a 1024×500 feature graphic and at least two phone screenshots. |
| 10 | Test on real phones | Owner + developer | Nobody has tapped through a release build yet. |

The first upload of each app is done by hand in Play Console.

## Listing drafts

### Petals

- **Short description:** Book trusted home and office cleaning in Los Angeles and Orange County.
- **Full description:** Petals makes booking a cleaner simple. Choose a service, pick a time that suits you and see the price before you confirm. Follow your booking from assignment to arrival, chat with your cleaner in the app, and pay online. Cleaning for homes and businesses across Los Angeles and Orange County.
- **Category:** House & Home

### Petals Partner

- **Short description:** For Petals cleaners: get job offers, manage your schedule and track earnings.
- **Full description:** The app for cleaners working with Petals. Go online to receive job offers, see your schedule, navigate to each job, record before and after photos, and follow your earnings and payouts. A Petals partner account and approval are required.
- **Category:** Business

## Data safety form

Check each answer against the privacy policy before submitting.

| Data | Petals | Petals Partner |
|---|---|---|
| Name, phone number | Yes | Yes |
| Email | Yes, if given | Yes, if given |
| Home or work address, entry instructions | Yes | No |
| Precise location | Yes, while using the app | Yes, **including in the background** while online or on a job |
| Photos | Problem reports | ID documents, selfie, before/after job photos |
| Government ID | No | Yes |
| Bank account details | No | Yes, for payouts |
| Payments | Card details are entered on the payment provider's page | Earnings and payouts |
| Messages | In-app chat | In-app chat |
| Device ID for notifications | Push token | Push token |

Also answer: data is encrypted in transit (true only once the server is `https`), and users can ask for deletion (yes, in the app).

## Background location (Petals Partner only)

Play reviews this separately and often rejects the first attempt.

- Declare the feature: "Shows dispatch and the customer where an on-duty cleaner is, from going online until going offline, including with the screen locked."
- Record a short video showing: the in-app explanation, the permission prompts, the persistent notification, and tracking stopping after "Go offline".
- State in the store description that location is used in the background while on duty.
- Fill in the foreground service (location) declaration.

## Review access

Reviewers need to sign in. Both apps use texted codes, so set `REVIEW_PHONE` and `REVIEW_CODE` on the server. That number signs in with that code, and as a cleaner is approved automatically with no skills or areas, so it gets no real jobs. Remove both after review.
