# Mobile follow-ups for a future review

No mobile source review or changes have been made in this website pass.

- The Firebase console shows an Android registration with com.example.safely_print. Check the actual release application ID and Play publication status before changing anything. If a new ID is chosen, register the matching Firebase app and review google-services.json, signing fingerprints, OAuth and link associations.
- Keep the shared project. Register the final Android app with Play Integrity using the release signing certificate SHA-256, link the correct Play project where applicable and integrate the Android App Check SDK. Review metrics for all active clients before enabling enforcement for shared services. The website key is web-only.
- Published Firestore rules block direct access to documents, chunks and privateShares. Review any direct mobile reads or writes. Migrate to the authenticated sharing API and support the current link fragment, PIN, backoff, expiry, session and revocation flow. Never log link fragments, PINs or tokens. Review legacy links separately.
- Check profile ownership, allowed fields, shop document IDs and public listing fields against firestore.rules. Keep private contact information out of public records. Reconcile memberships, upload limits, reward redemption and Play billing entitlements on the server.
- Verify compatibility with synthetic files before release. Do not relax the shared rules to restore older client behavior.
