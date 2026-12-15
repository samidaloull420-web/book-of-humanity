# FIRST SECOND 2027 — isolated development branch
The original index.html is a static demonstration only; the revised web app is public/index.html and the Worker is src/worker.mjs. No changes to main. No live deployment has been made.

## Deployment (new Worker, not existing project)
1. Create a separate Cloudflare D1 database, and a Turnstile widget restricted to the preview and eventual custom hostnames. Copy wrangler.example.toml to wrangler.toml, replace the database UUID and Turnstile public site key. Never commit secrets.
2. From first-second, run the SQL migration on the new database: npx wrangler d1 execute first-second-2027 --remote --file=schema.sql . Use an authenticated Cloudflare account with appropriate permissions.
3. Configure GIFT_ENCRYPTION_KEY as a cryptographically random 32-byte base64 secret (e.g. openssl rand -base64 32), and TURNSTILE_SECRET with wrangler secret put. Preserve the encryption key securely; changing it without migration makes existing gifts unreadable.
4. Deploy the isolated Worker with FREE_GIFTS_ENABLED=false. Check the generated preview URL. Once verified, add 2027.onehumanitybook.com as a custom domain if the zone is owned and available; do not modify apex or existing campaigns.
5. Test with fictional data in a separate test deployment/database before turning on free gift creation. Add Cloudflare rate limits and monitoring. Do not enable creation until privacy disclosures, abuse controls, storage expiry and deletion are tested.
6. Keep payments off until provider-specific integration and end-to-end testing. See PAYMENT.md.

## Implementation
Eight interface languages; responsive animated preview; encrypted gift content (AES-GCM), hashed random bearer links, server-side timezone release and expiration, private deletion link, Turnstile required for gift creation, no card processing. Gift holders can read the gift after release, not before. Free gift creation is disabled by default. Expiry February 1, 2027 UTC. Data is not end-to-end encrypted. Do not promise exact midnight network delivery; recipients must open the link, and network delays are possible.
## Verification
Browser script parsed successfully. Timezone calculations verified for six zones including half-hour and UTC+14 offsets. Run node --test tests/timezone.test.mjs locally. Full browser, D1, Turnstile, crypto, rate-limit and deployment tests remain outstanding. Translation review, cinematic design improvements, optional real aggregate participation map, payment integration and load tests remain outstanding.

## PWA update
Added standalone manifest, SVG icon, service worker and offline fallback; installation controls for supported browsers and iPhone guidance. Browser JavaScript and service worker syntax, manifest JSON and disabled-by-default config checked. Actual installability and iOS icon behavior require testing on real phones. Added bilingual preview privacy disclosure; not a final commercial policy. Before enabling any real data collection, confirm merchant identity and contact, production privacy and terms, configure rate limits, and run live tests. Cloudflare credentials and database provisioning are still required. No production deployment or payment processing has occurred.
