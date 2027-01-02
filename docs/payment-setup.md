# SafelyPrint website payments

## Before launch

Checkout is disabled for the normal website and production Firebase. The local sandbox simulates India and uses demo-safelyprint only. It cannot take live keys. Day passes use one-time orders. Monthly and yearly plans use Razorpay Subscriptions with explicit consent. The sandbox caps the mandate at 120 monthly or 10 yearly payments. Review these example limits before production. A year has twelve monthly allowances. Only the demo pricing catalog is read. It starts with the code defaults unless configured separately.

1. Open the [Razorpay dashboard](https://dashboard.razorpay.com/) and select Test Mode. Under Account & Settings, find API Keys and generate a test key pair. Keep the secret off chat, screenshots and Git.
2. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET as server variables in the ignored .env file. Set NEXT_PUBLIC_RAZORPAY_KEY_ID to the same test ID. Never prefix the secret with NEXT_PUBLIC_. Restart Next.js after rotating keys. The ID must start with rzp_test_.
3. When ready for testing, use the Firebase CLI with a compatible Java runtime. Start isolated Auth and Firestore with `firebase emulators:start --only auth,firestore --project demo-safelyprint --config firebase.local.json`. Do not deploy the demo rules. Use synthetic accounts and data only.
4. In a second terminal run npm run dev:firebase. Open http://127.0.0.1:3126/pricing and sign in using a demo account. Select the pass again after login. Only use [Razorpay test payment details](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/).
5. Check the resulting allowance in Billing. If the callback was interrupted, select the same plan in the same tab and choose Check last order before starting another. This manual recovery uses a server lookup. Restarting the emulators without persistence loses the local ledger.

## Standard Checkout for day passes

Use the day pass tab on Pricing, choose Review pass and press Pay in Test Mode. An authenticated POST to /api/create-order sends the pass identifier, months set to zero, catalog version, currency and displayed amount in paise. The server recalculates pricing and generates the receipt. The order belongs to the demo account. The success handler POSTs the three Razorpay fields and original order reference to /api/verify-payment. Only a matching signature and captured payment can grant access. Check cancellation, failure, duplicate callback and wrong-signature handling using synthetic data. The existing /api/checkout route handles recovery and subscriptions.

## Recurring payments in Test Mode

- Use an existing Razorpay merchant dashboard in Test Mode. Verify that Subscriptions is available. No manual plan creation is needed. When you start a test checkout, the server creates or reuses a Razorpay test plan with the selected billing interval and amount. A pending subscription can be reopened for the same plan. Existing subscriptions keep their original limits and price.
- For a monthly or yearly plan, approve the recurring amount and complete the simulated authorization. A paid invoice and captured payment are required for the current period. Check subscription in Pricing or Refresh status in Billing reconciles against Razorpay. Membership refresh also checks overdue cycles locally. Stop automatic renewal cancels the test subscription and preserves the paid period. Stop any test mandates before resetting emulator storage.
- The sandbox handler at /api/checkout/webhook accepts signed subscription events with a separate RAZORPAY_TEST_WEBHOOK_SECRET. A localhost URL cannot receive public callbacks. Do not expose the development server or emulators. A deployed, isolated receiver is still needed for end-to-end webhook testing. Keep test keys and live keys separate.
- Check successful renewals, failed charges, duplicate callbacks, cancellations, refunds and quota resets with synthetic data before launch. The demo does not implement refund or dispute reconciliation.

## Before enabling real payments

- Publish a reviewable website with checkout closed. Confirm business details, support contacts, service delivery, cancellation, refund terms, privacy policy and invoicing arrangements. Complete merchant activation. See [Razorpay website details](https://razorpay.com/docs/payments/dashboard/account-settings/business-website-details/).
- Implement a separate production adapter. Never lift the test guards or copy the simulated country into production. Require trusted region and independent billing-country checks. Confirm permitted international currencies and activation before offering cross-border payments.
- Use durable order reservations, authenticated webhooks with raw payload verification, idempotent reconciliation, refund and dispute handling, tax invoices, payment history and account closure handling. Reconcile captured orders after abandoned browser sessions. Reject overlapping purchases and verify callback retries with synthetic accounts before accepting money.
- Keep checkout scripts isolated from private documents and tools. Confirm redirect, CSP, payment-method availability and pricing in the hosted environment.
