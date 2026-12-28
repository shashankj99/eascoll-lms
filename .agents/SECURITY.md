# Security measures

Protect college member records, borrowing history, fines, credentials, audit events, and exports. Treat browsers, barcode values, uploaded imports, external metadata, and email boundaries as untrusted. Review controls against the production build before launch and when access or integrations change.

## Identity and authorization

- Use a maintained authentication library or college identity provider. Provision accounts through authorized staff and require MFA for administrators. If using local passwords, use a library with a supported password-hashing algorithm, such as Argon2id. Use short-lived, single-use invitation and reset tokens, generic authentication responses, and throttling.
- Use secure, HttpOnly, host-scoped session cookies with an appropriate SameSite policy. Enforce idle and absolute expiration and rotate sessions on authentication or privilege elevation. Revoke sessions on sign-out, deactivation, and changes that invalidate access. Keep session credentials out of browser storage and logs.
- Deny access by default. Enforce capabilities and resource scope on every read, mutation, export, lookup, and Server Action. Use the authenticated member ID for self-service and check department scope where assigned. Recheck access when an asynchronous export is generated and downloaded. Review privileged grants and audit role changes. [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- Keep database and secret access in server-only modules and project only required fields into client payloads. Exclude authenticated pages, API responses, and exports from shared and service-worker caches. Clear account-specific client state on sign-out or account change.

## Input, integration and browser controls

- Validate schemas, formats, lengths, dates and domain invariants on the server. Bind query parameters and allowlist sort fields. Enforce request, lookup, import and export limits before expensive work. For CSV, validate headers and rows, handle partial failures explicitly, and neutralize formula-leading cells in spreadsheet exports.
- Apply CSRF controls to cookie-authenticated mutations. Use trusted-origin checks and equivalent protection for custom endpoints. Keep GET reads free of mutations. Configure the trusted proxy and allowed origins explicitly.
- Decode camera frames on the device. Request camera access only where needed and disable microphone and unrelated permissions. Keep images and frames out of uploads, logs and caches. Use a fixed, approved HTTPS book metadata endpoint with timeouts. Send only ISBN data, render provider content as text, and allowlist any remote image hosts.
- Enforce HTTPS and HSTS once production TLS is verified. Use a tested Content Security Policy, anti-framing controls, `nosniff`, and a restrictive referrer policy. Keep SQLite, imports, exports, and backups outside served directories. Expose only the reverse proxy and scope internal health and management access.

## Data, audit and release

- Use a non-root runtime identity and restrictive filesystem permissions on the database, WAL, and auxiliary files. Inject SMTP and app credentials at runtime. Keep secrets out of commits, client-exposed environment variables, build artifacts, and diagnostics. Encrypt backups and restrict and review access.
- Record actor, action, target, timestamp, outcome, and reason where applicable for permission and policy changes, circulation exceptions, fine adjustments, exports, and sensitive admin operations. Restrict audit access and prevent edits through application flows. Exclude passwords, tokens, raw bodies and unnecessary member data from logs. Use general user-facing errors and protected diagnostics.
- Agree with the college on retention for member information, loan histories, exports, logs, and backups. Minimize email content and link to authenticated details. Document incident ownership, session revocation, credential rotation, release rollback, and restore steps.
- Check patched runtime and locked dependencies before release. Test signed-out access, teacher/student ownership, staff scopes, direct action calls, role revocation, duplicate checkout and retry, protection of CSV exports, production cache and header behavior, and backup restoration. Repeat access checks after permission, data, or service worker changes.
