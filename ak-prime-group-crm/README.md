# AK PRIME GROUP – Stock Market CRM

PHP 8.1+ / MySQL starter project with authentication, role-based dashboards, user administration, calling CRM foundations, and safe trading integration boundaries.

## Included in this package
- Login/logout with password hashing and CSRF tokens
- One-time installer and MySQL schema
- Super Admin, Admin, Manager, Telecaller, Trader and Client roles
- Admin user creation/listing starter page
- Role-specific dashboard entry points
- Calling, client, lead, watchlist and trading module placeholders
- Trading API stubs that deliberately do not place live orders
- Android Kotlin project scaffold
- Basic responsive UI

## Installation
1. Upload the `ak-prime-group-crm` folder to PHP hosting with PHP 8.1+ and MySQL 8.
2. Create an empty MySQL database and database user.
3. Copy `.env.example` to `.env` and enter database credentials.
4. Run `composer install` on your server or locally, then upload the generated `vendor/` folder if Composer is unavailable on hosting.
5. Visit `https://your-domain.com/install.php`, create the first Super Admin, and wait for success.
6. Delete `install.php` immediately.
7. Open `https://your-domain.com/login.php`.

If your hosting document root can be configured, point it to this project's `public/` directory and adjust routing accordingly. This starter currently expects the project root to be the web root; protect private folders with `.htaccess`.

## Important production work still required
This is a secure foundation/scaffold, not a finished broker-connected trading platform. Before production:
- Complete all CRUD screens, validation, pagination and audit logging.
- Configure HTTPS, backups, mail, monitoring and server permissions.
- Add 2FA, account lockout and security review.
- Implement consent capture, DND/telecom compliance and call recording policy.
- Integrate only an officially supported broker API using each account holder's authorization.
- Test broker order lifecycle, idempotency, reconciliation and kill switch in sandbox first.

The CRM must not collect broker passwords/OTPs or silently execute trades in client accounts. Each client account remains separate and each order must have the authorization required for the applicable business model and regulations. This software is not a broker or a SEBI registration.
