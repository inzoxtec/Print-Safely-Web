# SafelyPrint release decision

**Hold sensitive sharing and public launch.** The original review found public access to legacy documents. After the owner published the updated Firestore rules, the live rules matched the local firestore.rules file. The review did not open customer files or inspect logs. Exposure is confirmed by permissions. Actual access by third parties has not been established.

## Immediate containment

1. Direct client access to both document trees has been blocked. Keep sensitive sharing on hold pending the release checks below.
2. Preserve available access logs, deployment history and timestamps in a restricted location. Inventory affected links, storage and dates without opening customer documents. Review incident response and potential notification obligations with appropriate privacy counsel. Coordinate revocation, retention and deletion with the owner.
3. Restrict users and shop writes to their owners and separate public listings from private account data. Keep roles, payments, limits and admin state server controlled. Check Firebase IAM and audit logging, restrict service account permissions, require MFA for operators and keep keys out of source control.

## Phase 1 implementation in the local workspace

The current website uses a new, server-managed privateShares collection. The published Firestore rules match the policy referenced by firebase.json. They deny client SDK access to both old and new document trees, protect profile ownership and restrict listing writes. Do not deploy the demo policy or use it to certify the release. The mobile app and legacy print URLs need a coordinated migration. The new web viewer intentionally rejects old URLs. Existing customer data, including email fields already stored on public shop listings, is unchanged.

The browser encrypts file contents and a separate manifest containing names, keys and file types. The link fragment contains the manifest key and a random access credential. Only the access credential is sent for server verification. The server stores a digest and a PIN verifier. Keep links, request bodies, authentication headers and any URL fragments out of logs. The sender must retain the complete link or local QR and send the six-digit PIN separately. It cannot be reassembled from the dashboard.

Authenticated senders create drafts with a 30-minute upload window. Chunk sizes and counts are checked server-side. Publishing a complete draft and charging a link use one Firestore transaction. A successful PIN check consumes one opening. Wrong PINs trigger waits of 2, 4, 8 and 16 seconds per link. A fifth consecutive failure locks the link. Early retries do not consume attempts. Successful verification clears the failure count. The sender sets an absolute expiry at publication. Every viewing session shares the remaining time. Visible sessions recheck access once per minute, on focus and before printing. The viewer closes if verification fails. Cancellation or failed printing still uses the opening. Limits do not control physical copy count. A recipient may retain data after download. Revoking a link blocks further reads without remotely erasing existing copies.

The Netlify expire-shares scheduled function is configured for five-minute intervals, in batches of up to 25 packages. Actual deletion can be delayed by deployment state, failures or backlog. Ensure server-only credentials are available to scheduled functions, confirm successful execution, monitor overdue cleanupAt records and adjust capacity before launch. The local development server does not run this schedule. Only new packages are covered. The scheduled worker selects up to 25 packages and stops starting new work after 20 seconds. Running calls can take longer. It deletes eight parts per batch and removes the parent only after the parts are gone. A revoked marker strips credentials and becomes eligible for retry after one minute. Monitor the next scheduled runs for repeated backlog warnings. The 3-second cleanup budget on interactive requests does not change link expiry.

A final session close queues cleanup when there are no openings left and no other active sessions. A fifth wrong PIN also blocks new openings and queues cleanup once prior sessions finish. A missed finish request can leave a session until absolute expiry. Closing the print dialog does not confirm physical printing. The browser can retain clipboard contents, saved QR images and printer copies outside website control. The cleanup helper keeps a retry marker until it finishes removing parts. Account deletion is held for support review when legacy ownership is uncertain.

All 20 tool handoffs now use encrypted IndexedDB records with a tab-scoped key, a five-minute expiry and removal on consumption or sign-out. Open pages check for expired orphan records on startup and every five minutes. The originating tab also checks its deadline after handoff and when restored. Closed or suspended browsers can retain expired encrypted records until the next cleanup. Word conversion uses the local DOCX renderer. Review native printing, printer retention, forwarded files on shared devices and third-party libraries before using real documents.

## Cutover sequence

1. Preserve evidence of the previous permissions and the published rules. Web App Check registration is complete. Local code monitors signed-in sharing, membership and owner POST requests on the production domains. Verify hosted metrics and review shared clients before enforcement. Public viewing needs separate abuse controls.
2. Inventory old records and orphaned chunks without relying on previously editable owner fields. Decide retention and deletion with the owner. Do not copy old keys into the new collection or assume legacy files have become safe.
3. Migrate mobile clients, review shop and user field compatibility, reconcile paid accounts, require server-only access and verify the hosted scheduler before accepting sensitive documents.
4. Update earlier membership fixtures to use authenticated upload drafts and encrypted publication before running them. Old direct-write fixtures are not proof of the new access model. Website deployment and functional verification remain pending.

## Release evidence still required

Use synthetic documents in an isolated environment. Verify denial of unauthorized access, owner separation, expiry, revocation, PIN throttling, simultaneous print and upload attempts, incomplete upload cleanup, account deletion, old mobile compatibility and quota boundaries. Verify paid plan activation with authenticated provider events and reconcile legacy premium users. Get an independent review before handling sensitive documents.

The website changes have not been deployed. Customer data migration and functional verification remain pending. This is a focused review of the website and shared configuration. It does not certify all dependencies, live infrastructure, the mobile app or printer devices.

## Website API controls awaiting deployment

- Check the Netlify deploy log for both rate rules. Confirm that /api/shares only uses the 900 requests per minute rule and the remaining /api/* routes use the 150 per minute rule, per IP and domain. These are starting thresholds. A shared shop network can group many customers together. One maximum transfer uses 320 chunks plus control calls. Monitor 429s without recording private URLs or payloads. These limits do not cap cost or cover direct Firebase SDK calls.
- Check uploads, PIN waits, end-of-session cleanup and administrative saves with synthetic data before launch. The API rejects unknown actions and counts streamed bytes. A valid-format join or redemption attempt counts toward a shared 10 attempts per 10 minutes per verified account when rewards are open. This includes successful attempts. Upload and PIN limits remain separate.
- Production workers reuse public prices, directory placement and display data for up to 15 seconds. Membership limits are read directly during publication. Never include personalized or document data in this cache.

## Website authentication before launch

The last read-only Firebase Auth check confirmed email sign-in and email enumeration protection. Neither safelyprint.com nor www.safelyprint.com appeared in Authorized domains. Confirm ownership and hosting of the production hosts before adding them under Authentication > Settings > Authorized domains. Verify the sign-in popup and email action destinations on the deployed site.

The website requires 12 characters in its signup and custom reset forms. No custom password minimum was confirmed in Firebase. Review the project password policy and hosted reset form separately. Verification is required for reward participation. The website uses Firebase email actions and allows a resend from Account settings.

Verify deletion with a disposable account before launch. The website checks recent authentication and blocks its owner cleanup path. Profile, shop and directory settings are removed together after private share cleanup. Firebase Auth deletion is a separate operation, so interrupted deletion may need a retry. Review legacy uploads, membership, reward and audit retention independently. Confirm no other active sessions can create uploads during closure before claiming complete erasure.

## Browser headers and scripts

- Verify response headers on the published host, including a new script nonce per private HTML response, private no-store caching, denied framing, no referrers, and blocked inline event handlers. Public and PDF tool pages keep a baseline policy. The private viewer has no external script or frame sources. Account pages allow Firebase sign-in and App Check dependencies.
- Keep the page groups in lib/page-zone.ts aligned with proxy.ts and dynamic layouts. Navigating between public pages, tools, account pages and the viewer reloads the document. Verify tool handoffs, Google popups, email recovery, account pages, private link fragments, worker loading and printing on the published domain before launch.
- AdSense remains a third-party script on eligible tool pages. Page separation does not sandbox it from files processed on those same pages. Review consent, ad placement and third-party data access before turning on live ads. The fallback when no site settings exist is paused. Confirm saved placement settings in Admin before launch. Changes affect newly loaded pages.
