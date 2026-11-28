# V68 annual customer removal

User authorized complete annual customer removal and full guide update.

## Implemented
- Berlin local anniversary of actual access closure; leap day maps to February 28 next year. No early deletion.
- Requires completed V67 external handover, source/package verification, completed operational clearing and no unresolved hold.
- Private service-only RPCs, leases and retry states. Remaining Storage objects are removed through Storage API before database completion.
- Customer dossier, mandate/deletion proof, customer-linked journals and Auth identity removed. Journal exception is transaction-scoped, DELETE-only and limited to the exact due customer. No foreign-key or blanket audit disable.
- Official Auth Admin API removes identity; completion rechecks absence. Final Auth/profile audit event is removed as well. Anonymous general success event remains.
- Existing 15-minute worker; seven-day advance notice and completion mail to BO and confirmed active admins. Temporary mail/job identity is cleared after SMTP acceptance. Ambiguous mail delivery stays reviewable.
- New customer/BO wording explains annual live-app scope, external retention and separate download expiry. Legacy SMTP payload compatibility retained.
- UI displays annual due date and outstanding Auth/mail processing.

## Verification
- 27 targeted automated cases passed, including final identity cleanup and exact status-column privilege regression.
- Real-schema synthetic transaction: passed (2026-10-16). Includes Auth/profile cascade, remaining identity rejection, customer journal cleanup, foreign log preservation, queued-only completion notice and RPC privilege checks. All changes rolled back. No real customer test deletion or test email.
- Production build passed.
- Native migrations annual_customer_purge_v68 and annual_identity_cleanup_v68 applied successfully; Edge customer-offboarding v16 ACTIVE.
- Security advisor: no annual RPC exposed to anon/authenticated. Private gate deliberately has RLS/no client policies. Existing unrelated advisor findings (pg_net placement, legacy checked RPCs, leaked-password protection) were not altered by this release.
- Browser QA not available in this environment; no browser end-to-end claim.

## Scope
External legally required records remain under BO responsibility after explicitly confirmed archive storage. The app does not assert that every historic audit event must be externally retained. Provider backups/logs and external copies require their own retention controls. No blanket GDPR/ISO certification claim.

## Operational verification
First annual worker run verified at 2026-10-16T06:26:18.124Z (08:26 Europe/Berlin), enabled=true, last_error=null. No annual customers due; no real customer purged. Existing cron remains active every 15 minutes. Migration annual_worker_status_grant_v68 grants only the new timestamp column to service_role.
