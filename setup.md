# Crop Direct — Setup Guide (New Device)

This project has two parts that run separately:

| Part | Stack | Default URL |
| --- | --- | --- |
| `backend/` | Laravel 13 (PHP API, Sanctum auth) | http://localhost:8000 |
| `frontend/` | Next.js 16 + React 19 + Tailwind CSS 4 | http://localhost:3000 |

The frontend calls the backend through `NEXT_PUBLIC_API_URL`, so both servers must be running at the same time.

---

## 1. Prerequisites

Install these before cloning:

| Tool | Minimum version | Check with |
| --- | --- | --- |
| PHP | 8.3 | `php -v` |
| Composer | 2.x | `composer -V` |
| Node.js | 20.9 (Next.js 16 requires it) | `node -v` |
| npm | 10.x | `npm -v` |
| PostgreSQL | 14+ (only if not using SQLite) | `psql --version` |
| Git | any recent | `git --version` |

Required PHP extensions: `pdo_pgsql` (PostgreSQL) **or** `pdo_sqlite`, plus `mbstring`, `openssl`, `curl`, `dom`, `fileinfo`, `xml`.

On Ubuntu/Debian:

```bash
sudo apt install php8.3-cli php8.3-mbstring php8.3-xml php8.3-curl \
  php8.3-pgsql php8.3-sqlite3 composer
```

---

## 2. Clone the Repository

```bash
git clone <repository-url> crop-direct
cd crop-direct
```

The repo already contains `backend/` and `frontend/`. A root-level `npm install` is **not** needed.

---

## 3. Backend Setup (Laravel)

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

### 3a. Choose a database

**Option A — SQLite (fastest, no server needed)**

The committed `.env.example` already defaults to SQLite.

```bash
# From backend/
touch database/database.sqlite
```

Make sure `.env` has:

```env
DB_CONNECTION=sqlite
```

(Leave `DB_HOST`, `DB_PORT`, etc. commented out.)

**Option B — PostgreSQL (matches the team's current `.env`)**

Create the database:

```bash
sudo -u postgres psql -c "CREATE DATABASE crop_direct;"
```

Then set these values in `backend/.env`:

```env
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=crop_direct
DB_USERNAME=postgres
DB_PASSWORD=your_postgres_password
```

> If your Postgres user requires a password, set `DB_PASSWORD`. On Linux, peer authentication may require using the `postgres` OS user instead.

### 3b. Run migrations and seed demo data

```bash
php artisan migrate --seed
```

If the database already has data and you want a clean reset:

```bash
php artisan migrate:fresh --seed
```

The latest migrations create `deal_deliveries` for split/partial deliveries (one row per vehicle trip) and `deal_installments` for unpaid balances, with `payment_terms`/`collect_on_delivery` on `deals`. No extra configuration is needed; `sql/1_Tables.sql` mirrors both tables for raw schema reference.

### 3b-1. Enable public storage for payment receipts

```bash
php artisan storage:link
```

Payment proof photos/receipts are stored on Laravel's `public` disk and opened from `/storage/payment-proofs/...`. Without this symlink the files are saved but cannot be viewed from the deal ledger.

### 3c. Confirm the required `.env` values

```env
APP_URL=http://localhost:8000
FRONTEND_URL=http://localhost:3000
SANCTUM_STATEFUL_DOMAINS=localhost:3000,127.0.0.1:3000,localhost,127.0.0.1
```

These are needed for CORS and Sanctum cookie auth. `APP_KEY` must not be empty.

### 3d. Login verification (email + SMS)

Sign-in is protected by one-time codes. Add these to `backend/.env`:

```env
OTP_EXPIRY_MINUTES=10
OTP_CHALLENGE_EXPIRY_MINUTES=10
OTP_MAX_ATTEMPTS=5
OTP_RESEND_SECONDS=60
OTP_EXPOSE_CODES=true      # local demos only; set false in production
SMS_DRIVER=smsgate

# SMSGate (https://sms-gate.app) — default provider
SMSGATE_URL=https://api.sms-gate.app/3rdparty/v1/messages
SMSGATE_USERNAME=
SMSGATE_PASSWORD=
SMSGATE_TOKEN=             # optional JWT instead of username/password
SMSGATE_DEVICE_ID=         # optional: target a specific device
SMSGATE_SIM_NUMBER=        # optional: 1 or 2 on dual-SIM phones

# Semaphore PH — used only when SMS_DRIVER=semaphore
SEMAPHORE_API_KEY=
SEMAPHORE_SENDER_NAME=CROPDR
```

- **Switching SMS providers only requires editing `.env`** — set `SMS_DRIVER` to `smsgate`, `semaphore`, or `log`. If the selected provider has no credentials configured, messages fall back to `backend/storage/logs/laravel.log` so development keeps working.
- **SMSGate (default):** install the [Android app](https://sms-gate.app), then copy the username/password from its API settings into `SMSGATE_USERNAME` / `SMSGATE_PASSWORD`. Codes are sent via `POST https://api.sms-gate.app/3rdparty/v1/messages` (cloud mode) using your phone as the gateway. For local mode (no cloud), point `SMSGATE_URL` at `http://<device-ip>:8080/message` on the same network.
- **Semaphore:** set `SMS_DRIVER=semaphore` and fill `SEMAPHORE_API_KEY`. Codes go through Semaphore's PH API (`POST https://api.semaphore.co/api/v4/messages`); `SEMAPHORE_SENDER_NAME` must be registered in your Semaphore account.
- Email codes use Laravel mail. The default `MAIL_MAILER=log` also writes them to `laravel.log`.
- `OTP_EXPOSE_CODES=true` additionally returns the codes in the API response so the demo can be completed without an inbox or phone. **Never enable this in production.**
- Run `php artisan migrate` after pulling this change: it adds `phone`, `email_verified_at`, and `phone_verified_at` to `users`.

Sign-in flows:

1. **Password + 2FA:** enter email/password → enter **either** the email code **or** the SMS code on `/verify` (your choice) → session token is issued. Accounts without a mobile number can optionally add one to receive SMS codes.
2. **Code only:** choose "Verification code" on `/login`, enter your email or mobile number → enter that single code on `/verify`.
3. **Registration:** supply a mobile number → verify both codes on `/verify` before entering the app.
4. **Social (Google):** "Log in / Sign up with Google" → Supabase Auth handles the OAuth redirect → new accounts add a mobile number + SMS code on `/verify`; returning accounts go straight in. See 3f.

### 3f. Social sign-in with Supabase Auth (Google, etc.)

Social buttons are optional — they stay hidden until Supabase is configured.

1. Create a free project at [supabase.com](https://supabase.com).
2. In the Supabase dashboard: **Authentication → Providers → Google** — enable it and paste a Google OAuth client ID/secret (create one in [Google Cloud Console](https://console.cloud.google.com/apis/credentials) with authorized redirect URI `https://<your-project>.supabase.co/auth/v1/callback`).
3. **Authentication → URL Configuration:** set Site URL to `http://localhost:3000` and add `http://localhost:3000/auth/callback` to the redirect allow-list (add your production URL too when deploying).
4. Copy the project URL and anon key from **Settings → API** into both env files:

```env
# backend/.env
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_ANON_KEY=<anon public key>

# frontend/.env.local
NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
```

How it works: the frontend starts the OAuth redirect with Supabase (`@supabase/supabase-js`), Supabase returns the user to `/auth/callback`, and the page exchanges the Supabase access token at `POST /api/auth/social`. Laravel verifies the token server-to-server with Supabase, matches or creates the account by email, and issues the usual Sanctum token. New social accounts default to the **buyer** role (the register page passes its selected role), have their email pre-verified, and finish the phone + SMS step on `/verify`.

Supported providers include Google, GitHub, Facebook, Apple, Azure, Discord, and more — enable them in the Supabase dashboard, then add a button in `frontend/features/auth/components/social-sign-in.tsx`. **Yahoo is not supported by Supabase Auth** (it has no modern OAuth login API).

### 3e. Start the backend

```bash
php artisan serve
```

API is now at **http://localhost:8000** (health check: http://localhost:8000/up).

---

## 4. Frontend Setup (Next.js)

Open a **new terminal**:

```bash
cd frontend
npm install
```

Create `frontend/.env.local` (it is gitignored, so it does not come with the clone):

```env
NEXT_PUBLIC_API_URL=http://localhost:8000

# Optional — social sign-in (see 3f). Leave blank to hide the Google buttons.
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=

# Optional — server-only Geoapify key for Deliver trips location search, road
# distance, and route map. Leave blank to keep the offline straight-line estimate.
GEOAPIFY_API_KEY=
```

To enable Geoapify, create a free key at <https://myprojects.geoapify.com/>, put it in `GEOAPIFY_API_KEY`, and restart `next dev`. The guided Deliver trips flow runs Add location → Details → Calculate, with kg, fees, vehicle, driver, date, and notes together in the Details step, and calls `/api/geoapify/autocomplete` for location search, `/api/geoapify/reverse` for map/GPS point labels, `/api/geoapify/distance` for road distance, and `/api/geoapify/tile/...` for interactive map tiles; the key stays on the server. Without a key, the flow still shows the Haversine straight-line estimate. The Details step records the delivery kg, a per-kg or flat fee, and gas fee; adding the trip saves the computed total as the deal's transport adjustment and uses the fee/gas for the cycle expense.

Start the dev server:

```bash
npm run dev
```

Open **http://localhost:3000**.

---

## 5. Demo Accounts

`php artisan migrate --seed` creates these accounts (all use password `password123`):

| Role | Email |
| --- | --- |
| Admin | `admin@cropdirect.ph` |
| Manager | `manager@cropdirect.ph` |
| Buyer | `buyer@cropdirect.ph` |

The seeder also creates sample crops, cycles, expenses, stocks, listings, deals, payments, and chats.

Demo accounts have no phone number yet. On their first password sign-in, `/verify` lets you verify with the email code right away, or optionally add a Philippine mobile number and verify by SMS instead. Set `OTP_EXPOSE_CODES=true` locally to see those codes without a real inbox or SIM.

---

## 6. Verify Everything Works

1. Backend health: <http://localhost:8000/up>
2. Public API: <http://localhost:8000/api/crops> returns JSON
3. Frontend connection test: <http://localhost:3000/test-connection>
4. Login with `manager@cropdirect.ph` / `password123`, add a mobile number when asked, then enter the email and SMS codes on `/verify`
5. Legacy PHP pages are also served by Laravel at <http://localhost:8000/login.php> (these legacy pages do not use the new OTP flow)

---

## 7. Day-to-Day Commands

Run each from the folder shown.

**Backend (`backend/`)**

```bash
php artisan serve              # start API on :8000
php artisan migrate --seed     # apply migrations + seed
php artisan migrate:fresh --seed  # wipe and reseed
php artisan route:list         # list API routes
php artisan tinker             # interactive shell
php artisan test               # run PHPUnit tests
composer test                  # clear config + run tests
```

**Frontend (`frontend/`)**

```bash
npm run dev      # dev server on :3000
npm run build    # production build
npm start        # serve production build
npm run lint     # ESLint (enforces app/feature/shared boundaries)
```

---

## 8. Common Problems

**`SQLSTATE[08006]` / could not connect to server**
PostgreSQL is not running or `.env` credentials are wrong. Start it with `sudo systemctl start postgresql` and re-check `DB_*` values. Or switch to SQLite (`Option A`).

**`could not find driver`**
Install the matching PHP PDO extension: `php8.3-pgsql` (Postgres) or `php8.3-sqlite3` (SQLite).

**CORS error or `419 CSRF token mismatch`**
- `FRONTEND_URL` must be `http://localhost:3000`.
- `SANCTUM_STATEFUL_DOMAINS` must include `localhost:3000`.
- Use the same host in the browser (`localhost`, not `127.0.0.1`) for both apps.
- Clear cached config after editing `.env`:

```bash
php artisan config:clear
```

**Frontend gets `Network Error` or 401 on every request**
- Confirm the backend is running on port 8000.
- Confirm `frontend/.env.local` has `NEXT_PUBLIC_API_URL=http://localhost:8000`.
- Restart `npm run dev` after changing `.env.local` (Next.js only reads env at startup).

**`Vite manifest not found`**
The Laravel blade/Vite assets were not built. Only needed for backend-rendered pages:

```bash
cd backend
npm install
npm run build
```

**`Permission denied` writing logs/cache**

```bash
cd backend
chmod -R ug+rwx storage bootstrap/cache
```

**Port already in use**

```bash
php artisan serve --port=8001     # then update NEXT_PUBLIC_API_URL
npm run dev -- -p 3001            # then update FRONTEND_URL and SANCTUM_STATEFUL_DOMAINS
```

**Wrong Node version**
Next.js 16 requires Node >= 20.9. Use `nvm install 20 && nvm use 20` if needed.

---

## 9. Project Layout

```
crop-direct/
├── backend/                  # Laravel API
│   ├── app/Http/Controllers/ # API controllers
│   ├── app/Models/           # Eloquent models
│   ├── database/migrations/  # Schema
│   ├── database/seeders/     # Demo data
│   ├── routes/api.php        # API endpoints
│   └── public/*.php          # Legacy PHP pages (login.php, payment.php, etc.)
├── frontend/                 # Next.js app
│   ├── app/                  # Routes/layouts
│   ├── features/             # Feature modules (marketplace, deals, harvest, ...)
│   ├── shared/               # Shared API client, hooks, UI, types
│   └── components/           # Legacy components/axios helper
├── 1_Tables.sql              # Raw reference schema
└── setup.md                  # This file
```

Frontend import rules (enforced by ESLint): `app` → `features`/`shared`, `features` → `shared` (and its own feature), `shared` → `shared` only.

ngrok http 8080 --url https://laborer-briar-negation.ngrok-free.dev
