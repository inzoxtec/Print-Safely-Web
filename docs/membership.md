# SafelyPrint pricing and rewards

The pricing screen is at /pricing. The signed-in dashboard reads the same allowance as /upload. /rewards accepts referral invitations and private prize codes. Production checkout is closed. The isolated Razorpay sandbox uses one-time pass orders and recurring monthly or annual subscriptions. No production billing or public webhook is active. See payment-setup.md.

## Set up a test project first

1. Website publication now always requires the server membership API and Firebase Admin. The owner published the restrictive Firestore rules. Keep emulator data separate. See security-launch.md.
2. The previous test fixtures use the old document model and need adaptation before running the new upload flow. See security-launch.md. Keep demo projects isolated from the shared Firebase project.
3. A future server rollout requires a coordinated migration of the website and app, including rules and entitlement handling. Do not deploy the demo rules to the shared project. For server-side staging use GOOGLE_APPLICATION_CREDENTIALS with a private service account file outside the repo or FIREBASE_ADMIN_JSON as a server secret. Do not share or commit keys. REWARDS_ENABLED=true additionally enables the campaign. Without the server configuration the website intentionally rejects publishing.
4. Before public use, reconcile any genuine legacy paid users. The old users.plan and users.isPremium profile fields are no longer authoritative. Private memberships use plan, start and end in epoch milliseconds, plus period, used and bonus. Only grant paid access through a verified server payment event. Day passes use 24, 72 or 168 hours. Annual and monthly grants use addMonths. Exactly one verified event per payment should write access. Track gateway event IDs separately to avoid duplicate grants.
5. Before launch, address existing document privacy and deletion permissions, failed upload chunk cleanup, profile permissions, referral abuse, account deletion cleanup and campaign eligibility. Previously public documents still require a separate review. Never test with sensitive customer files.

## Owner dashboard

Open /admin or /admin/rewards. Firebase Admin is required. For local development with the shared project, set OWNER_READ_ONLY=true. This allows owner sign-in and read-only reporting without owner edits. For local owner management, explicitly set OWNER_READ_ONLY=false with both owner email and UID configured. This writes real codes and draw settings to Firebase while leaving customer redemption and spins offline. Codes expire after 90 days. Day passes use a duration of zero calendar months and run for 24, 72 or 168 hours from activation. Set REWARDS_OWNER_EMAIL in the private server environment to the single verified owner email. Set REWARDS_OWNER_UID to the matching Firebase Authentication UID. Both settings are required. Never put either setting in public variables or editable profile fields.

Enable the desired Firebase sign-in providers and authorize the site domain in Firebase Authentication. Sign in with Google or email and password. Forgot password sends a Firebase reset link for the shared account, affecting the website and mobile app. The owner session is separate from customer sign-in. The server checks verification, revocation and owner identity on each request.

Use Spins and referrals to pause new draws while keeping claims available. REWARDS_ENABLED controls the whole campaign including redemption. Keep it enabled while codes are outstanding. Overview counts profiles, links and shops without exposing uploaded documents.

1. Sign in as the owner. Look up a winner by their exact registered email and check eligibility, remaining links, referral count and spin status.
2. Choose Basic, Platinum or Gold and one month or one year. Confirm the recipient and duration. Send the displayed code privately and immediately. It cannot be retrieved in plaintext from the history.
3. For a lost or misdirected quiz code, look up the account again. Revoke the available code by its reference before issuing a replacement. Redeemed codes cannot be revoked here. Spin awards are separate.
4. A new customer must accept an invite while verified, before their first link in the membership system. The first ten qualifying friends per inviter earn one link each and credit their inviter one each. Before migration, reconcile existing customer history to prevent previous customers from being considered new. Prevent automated claims before public release. The test currently checks link creation, not whether a physical print happened.

## Run a private quiz giveaway

Suggested post — Which is safer at a print shop, sending the original PDF in chat or sending a short-lived link with a PIN shared separately? Explain one limitation that remains after someone opens the file.

Pick the answer that explains both the benefit and the limits. A short-lived link reduces ongoing access, but cannot ensure a recipient never copies the document. Publish eligibility, dates, selection criteria and prize details before inviting participants. Contact the winner privately. Verify their SafelyPrint account and use the Firebase Auth UID from the same project.

Run locally in an authorized operator terminal only. Replace WINNER_UID with that UID. Each invocation issues a new code. Use basic, platinum or gold and 1 or 12 months.

    node scripts/issue-winner.mjs WINNER_UID basic 1 --issue

Deliver the printed code privately. It expires in 90 days, is tied to that verified account and can be redeemed only while on Free. There is no automatic renewal. The quiz itself runs on social media. The site does not collect quiz answers or publish posts.

## Reward defaults

Each verified account can spin once while on Free for one month of Basic, with independent odds of 1 in 1,000. There is no guaranteed winner per batch. Winners claim directly on /rewards within 90 days while on Free. The server creates the account-bound code automatically. Demo spins never issue a code or use the real attempt. A verified new user must accept the invitation before generating their first link. Each side receives one extra link at first successful generation, up to 10 referrals per inviter. Bonus links are used after the included allowance and persist until consumed. Review fraud controls and campaign rules before enabling.
