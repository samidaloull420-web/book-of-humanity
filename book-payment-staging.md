# Book of Humanity — separated commercial receipt staging

Scope: a buyer purchases a personalized digital page. The solidarity campaign,
its wallet, and its records are not part of this sale. No public checkout,
registration, exchange review, receipt intake, or fulfillment switch was opened.

Deployment input: `HUMANITY_BOOK_TRON_ADDRESS` is the approved receive-only
TRON mainnet address for this book. Do not commit the environment's value or
request a private key or recovery phrase. The code refuses the former campaign
address and validates the checksum. Existing shared order/receipt/scan records
without a binding require review; do not delete or reinterpret them.

Before release:
1. Verify the commercial wallet's ownership and reconcile the scope of the
   regulator's reply and any required seller identification with the actual
   seller. Do not expose any personal identifier in public marketing or files.
2. Finalize the page offer and legal copy in both languages. Keep purchase
   separate from optional consent to publish a buyer's message. Confirm the day
   one date, invoice expiry, exact net amount, promised delivery, and refunds.
3. Set up the receiver on staging; inspect registration, invoice, chain match,
   duplicate or wrong-wallet rejection, support sender/reply routing, holder-only
   PDF delivery and recovery. Reuse a valid previous result only for the
   old-wallet owner diagnostic, not as proof of a new receiver or public workflow.
4. Enable public acquisition only after a separate successful production
   acceptance check. Reconciliation and private delivery must remain available
   for already paid orders when selling is closed. Announce only after verifying
   purchase from the ordinary visitor's entry point. Do not use the solidarity
   donation campaign or the retired provider as a fallback.

## Commercial switch follow-up
The entry point is /buy when the launch window is current, the final bilingual
terms are configured, and the book-specific receiver, merchant evidence and
delivery stack are separately verified. No launch flags were set in production.
The staged initial release is for verified personal wallets only; exchange
withdrawals are not shown as a valid payment method. Stopping new sales does
not stop service for already-paid orders.

A simulated server journey verifies email OTP, invoice issuance, signed payer
ownership, receipt credit and submission of one branded PDF email. External
services are fixtures in that test; it does not prove a real payment or actual
mailbox delivery. Check the live seller details, buyer terms and provider
behavior before opening the public payment flow.
