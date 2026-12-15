# FIRST SECOND 2027

This folder contains a self-contained static prototype. Existing main-branch projects are not modified.

## Cloudflare Pages preview
Create a separate Pages project, select the existing repository and `first-second-2027` as its production branch, use framework preset None, leave the build command empty, and set build output directory to `first-second`. Do not replace the existing book-of-humanity Worker or change the apex DNS. Verify the independent pages.dev preview before adding `2027.onehumanitybook.com` as a custom domain. DNS availability and account permissions must be checked in Cloudflare.

## Current features
Responsive midnight/gold UI; eight built-in interface languages; IANA time-zone selector; local-midnight countdown; gift creation, immediate preview and demonstration share link. No external runtime dependencies. Demo link contents are readable by anyone who holds the link; use fictional data only. Client time is not a trusted source of time. The demo does not collect or confirm payments or reservations.

## Before commercial launch
Implement server-side gift storage and access controls, trusted UTC release times, expiry/retention controls, privacy terms, rate limiting and abuse reporting, verified payment-provider checkout and signed/idempotent webhooks, refund policies, confirmed purchase state, real opt-in aggregated global participation metrics, and load/accessibility/security testing. Do not accept money until the acquiring provider approves the business and the end-to-end order flow is tested. Never display invented participation counts. Review translations with native speakers before production use.
