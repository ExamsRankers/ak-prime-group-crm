# Security checklist
- HTTPS only; secure cookies; strong admin passwords; 2FA.
- Never store broker passwords or OTPs.
- Encrypt broker tokens using a managed secret/key strategy.
- Enforce per-user account ownership and per-order authorization.
- Apply CSRF protection to every state-changing web form.
- Add rate limits, audit events, backups and monitoring before production.
