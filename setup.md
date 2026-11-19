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

### 3c. Confirm the required `.env` values

```env
APP_URL=http://localhost:8000
FRONTEND_URL=http://localhost:3000
SANCTUM_STATEFUL_DOMAINS=localhost:3000,127.0.0.1:3000,localhost,127.0.0.1
```

These are needed for CORS and Sanctum cookie auth. `APP_KEY` must not be empty.

### 3d. Start the backend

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
```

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

---

## 6. Verify Everything Works

1. Backend health: <http://localhost:8000/up>
2. Public API: <http://localhost:8000/api/crops> returns JSON
3. Frontend connection test: <http://localhost:3000/test-connection>
4. Login with `manager@cropdirect.ph` / `password123`
5. Legacy PHP pages are also served by Laravel at <http://localhost:8000/login.php>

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
