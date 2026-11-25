# Crop Direct

Crop Direct is a SE Project Proposal that got accepted in around October 2027.

Crop Direct is a mango trading workspace that connects producers/sellers with verified buyers. The system covers the full operation: production capital (`puhunan`), break-even computation, harvest and listing creation, private offers, deal handling, PayRex payments, delivery and inspection, refunds, analytics, and messaging.

- Backend: Laravel REST API
- Frontend: Next.js application
- Payments: PayRex hosted checkout, currently configured for test mode

See [`setup.md`](./setup.md) for local setup instructions.

---

## User roles

The application has four login roles:

| Role | UI label | Main responsibility |
| --- | --- | --- |
| `manager` | Manager / Seller | Manages production, publishes lots, evaluates offers, and fulfils deals; can lead one or more branches |
| `buyer` | Buyer / Bidder | Browses lots, submits offers, pays, confirms delivery, and inspects goods |
| `business_owner` | Business Owner | Signs up publicly, submits business documents for admin approval, then manages many branches and assigns one manager to each |
| `admin` | Administrator | Verifies buyers and businesses, manages users, and oversees marketplace, deals, and analytics |

Demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@cropdirect.ph` | `password123` |
| Manager | `manager@cropdirect.ph` | `password123` |
| Buyer | `buyer@cropdirect.ph` | `password123` |
| Business Owner | `owner@cropdirect.ph` | `password123` |

### Company / farm group details

Each account stores one company/farm group profile: company name, business type, TIN/DTI registration number, and a structured address (street, barangay, city/municipality, province, region, postal code). Sellers (`manager`) and business owners must complete the full set at registration; buyers and admins may leave it blank. Anyone can add or update the details later in `/profile`, and admins can edit them in `/admin/users`. Additional sites belong on branches, not on a second company for the same account.

### Non-login stakeholders

The tree owner and the combined spray team + financier are profit-share stakeholders, not login accounts. They appear in cycle profit sharing and analytics.

Default profit split:

| Stakeholder | Shares | Percentage |
| --- | ---: | ---: |
| Tree owner | 1 | 20% |
| Spray team + financier | 4 | 80% |

Daily-wage sprayers are recorded as production costs and do not receive a profit share. The tree owner absorbs any shortfall first.

---

## Core modules

| Module | Main pages | What it does |
| --- | --- | --- |
| Authentication and users | `/login`, `/verify`, `/register`, `/profile`, `/admin/users` | Login with email/SMS verification or code-only sign-in, registration with phone verification, profile editing, user creation/editing, role assignment, and password changes |
| Buyer & business verification | `/profile`, `/admin/verifications` | Buyers and business owners submit verification documents; admins approve, reject, or reset them. Owners can manage branches only after approval |
| Branches | `/branches` | Business owners create many branches and assign one manager per branch; managers see their assigned branches; admins see all |
| Dashboard | `/dashboard` | Role-specific summary of cycles, listings, offers, deals, capital, and verification work |
| Production cycles and puhunan | `/puhunan` | Creates crop cycles, records workers, and tracks itemized production expenses by farming stage |
| Break-even and cycle metrics | `/break-even` | Computes cost per tree, yield per tree, cost per kg, break-even price, ROI, and projected profit |
| Harvest and stock | `/harvest` | Records kg by grade, remaining stock, local sales, and marketplace listings |
| Marketplace | `/marketplace`, `/marketplace/[id]` | Displays available lots with filters, lot details, seller/buyer info, and price information |
| Offers / private bidding | `/offers`, `/marketplace/[id]` | Buyers submit private offers; sellers rank and accept/reject them |
| Deals | `/deals`, `/deals/[id]` | Tracks the accepted offer through payment, transit, arrival, checking, inspection, completion, or cancellation |
| Payments | Deal detail | Records manual payments or starts PayRex hosted checkout |
| PayRex integration | Deal detail and webhook | Creates checkout sessions, confirms returns, verifies webhooks, and marks payments as paid or expired |
| Inspection and resolution | Deal detail | Records passed/failed inspections; failed goods can be cancelled or priced lower |
| Refunds | Deal detail | Buyer requests a refund; seller/admin records the refund, including PayRex refunds |
| Delivery voucher | Deal detail | Generates route/location details and records transport cost as a deal adjustment |
| Messaging | `/messages` | Chat between buyers, managers, and admins |
| Analytics and profit sharing | `/analytics` | Reviews farm/platform economics, deal status mix, verification counts, and profit-share distribution |

### Sign-in verification

- **Password + 2FA:** `/login` checks the password first, then `/verify` requires both an email code and an SMS code before a Sanctum token is issued.
- **Code-only sign-in:** choose "Verification code" on `/login` and enter the registered email or mobile number; the single code sent to that channel signs you in.
- **Registration:** a Philippine mobile number is required; both codes must be entered on `/verify` before the account is usable.
- Existing accounts without a phone are prompted to add and verify one on their next sign-in.
- Codes expire after 10 minutes, are single-use, and are rate limited. Email uses Laravel Mail; SMS uses [SMSGate](https://sms-gate.app) by default and can be switched to Semaphore (PH) by editing `SMS_DRIVER` in `backend/.env` only. Without provider credentials, messages are logged locally. See `setup.md` for configuration.
- **Social sign-in:** "Log in / Sign up with Google" via Supabase Auth. Configure `SUPABASE_URL` / `SUPABASE_ANON_KEY` (backend) and `NEXT_PUBLIC_SUPABASE_*` (frontend) to enable it; new social accounts verify a mobile number on first sign-in. See `setup.md` §3f.

`verification` on a user remains the admin-reviewed **buyer document** status; email/phone verification uses separate `email_verified_at` and `phone_verified_at` fields.

---

## End-to-end workflow

```mermaid
flowchart TD
    A[Manager creates a production cycle] --> B[Manager records puhunan and expenses]
    B --> C[Manager computes break-even]
    C --> D[Manager records harvest and stock by grade]
    D --> E[Manager publishes an available lot]
    E --> F[Verified buyer submits a private offer]
    F --> G{Manager accepts the offer?}
    G -- No --> H[Offer rejected, withdrawn, expired, or cancelled]
    H --> F
    G -- Yes --> I[Deal created: pending downpayment]
    I --> J[Buyer pays manually or through PayRex]
    J --> K[Deal becomes locked]
    K --> L[Manager marks the goods in transit]
    L --> M[Buyer confirms arrival at center]
    M --> N[Buyer checks the goods]
    N --> O{Inspection passed?}
    O -- Yes --> P[Deal becomes inspected]
    P --> Q[Final payment and completion]
    O -- No --> R[Resolution: lower price or cancel]
    R -- Lower price --> S[Discount adjustment recorded]
    S --> I
    R -- Cancel --> T[Deal cancelled]
    T --> U[Buyer requests refund]
    U --> V[Seller/admin records refund]
```

A buyer may submit a new offer after a previous offer was rejected, withdrawn, expired, or cancelled. A buyer may also bid again when the deal created from an accepted offer was cancelled. Pending offers and accepted offers with active deals still block duplicate bids.

---

## Flow per user

### 1. Administrator

1. **Sign in** at `/login`.
2. **Review the platform** from `/dashboard`.
   - See users, documents, deals, and listings across the whole system.
   - Get shortcuts to verification and user management.
3. **Verify buyers** at `/admin/verifications`.
   - Review submitted verification documents.
   - Approve: document becomes `approved` and user becomes `verified`.
   - Reject: document becomes `rejected` and user becomes `rejected`.
   - Reset: document and user return to `pending`.
4. **Manage users** at `/admin/users`.
   - Create or edit users.
   - Change role and verification status.
   - Quick-verify accounts.
5. **Oversee trading**.
   - `/marketplace` and `/marketplace/[id]` show all listings and offers.
   - `/deals` and `/deals/[id]` allow both buyer-side and seller-side actions:
     - record payment or PayRex checkout;
     - confirm arrival, checking, and inspection;
     - mark goods in transit;
     - cancel a deal or record a refund;
     - request a refund on a cancelled deal.
6. **Review performance** at `/analytics`.
   - Platform-wide economics, deal status mix, verification counts, and profit-share display.
7. **Coordinate and maintain profile**.
   - `/messages` for conversations.
   - `/profile` for account details.

### 2. Manager / Seller

1. **Register or sign in**.
   - Managers are marked `verified` on registration.
2. **Review the workspace** at `/dashboard`.
   - See own puhunan, break-even values, open offers, listings, and projected profit.
3. **Set up production** at `/puhunan`.
   - Create a crop cycle.
   - Add workers.
   - Record itemized expenses by stage such as planning, flowering, fruit development, bagging, maintenance, and harvest.
   - Expense totals update the cycle’s total puhunan.
4. **Compute pricing** at `/break-even`.
   - Save expected yield, desired profit, target selling price, and projected ROI.
   - Recalculate per-tree and per-kilogram metrics.
5. **Record harvest** at `/harvest`.
   - Enter harvested kilograms by grade.
   - Track remaining stock.
   - Record local sales.
   - Publish a listing with status `available`.
6. **Review offers** at `/offers`.
   - Compare private offers by true net profit.
   - Accept an offer, which creates a deal with status `pending_downpayment`, marks the offer `accepted`, and rejects other pending offers on the listing.
   - Reject unsuitable offers.
7. **Fulfil the deal** at `/deals/[id]`.
   - Wait for the buyer’s downpayment.
   - Once the deal is `locked`, mark the goods `in_transit`.
   - Generate/save the delivery voucher and transport cost.
   - If inspection fails, cancel the deal or record a lower price.
   - After cancellation, record the refund.
8. **Analyze results** at `/analytics`.
   - Review crop profitability, deal outcomes, expenses, and profit shares.
9. **Coordinate and maintain profile**.
   - `/messages` for buyer/admin conversations.
   - `/profile` for account details and documents.

### 3. Buyer / Bidder

1. **Register or sign in**.
   - New buyers start with verification `pending`.
2. **Complete verification**.
   - Submit verification details at `/profile`.
   - Wait for admin approval.
3. **Browse the marketplace** at `/marketplace`.
   - Pending buyers can browse available lots.
   - Only verified buyers can submit offers.
4. **Inspect a lot** at `/marketplace/[id]`.
   - Review crop, grade, quantity, asking price, seller, and break-even-related information.
   - Submit or update a private offer with a price and validity date.
5. **Track bids** at `/offers`.
   - Follow offer statuses: `pending`, `accepted`, `rejected`, `withdrawn`, `expired`, or `cancelled`.
   - If the seller rejects or cancels the offer, or cancels the resulting deal, open the lot again and submit a new offer.
6. **Pay for an accepted offer**.
   - Open `/deals/[id]`.
   - Pay through PayRex hosted checkout or record a manual payment.
   - A successful downpayment moves the deal from `pending_downpayment` to `locked`.
7. **Follow delivery**.
   - After the seller marks the goods `in_transit`, confirm `at_center`.
   - Move to `checking` and record the inspection result.
8. **Resolve inspection issues**.
   - If the goods pass, continue to `inspected` and complete payment.
   - If the goods fail, request a lower price or cancellation.
   - If cancelled, request a refund from the deal page.
9. **Coordinate and maintain profile**.
   - `/messages` for seller/admin conversations.
   - `/profile` for account details and documents.

---

## Status vocabulary

### Buyer verification

`pending` → `verified` or `rejected`

### Offers

`pending`, `accepted`, `rejected`, `withdrawn`, `expired`, `cancelled`

### Deals

Main path:

`pending_downpayment` → `locked` → `in_transit` → `at_center` → `checking` → `inspected` → `completed`

Side paths:

- Failed goods: `checking` → `cancelled`
- Lower-price resolution: `checking` → `discount_pending`
- Cancelled deal: `cancelled` → refund `requested` → `refunded`

### Payments

- Manual/legacy records: no gateway status
- PayRex: `pending`, `succeeded`, `expired`, or `failed`

Only successful PayRex payments count as received gateway money. Pending, failed, and expired gateway payments do not.

### Refunds

`requested` → `refunded`

---

## Current implementation notes

- The frontend filters navigation and actions by role; most backend resource endpoints are generic and do not enforce role-based authorization. Branch endpoints are the exception: they require a Sanctum token and are scoped to the owner, manager, or admin making the request.
- The frontend requires buyers to be `verified` before submitting offers, and branch management requires a `verified` business owner (or an admin).
- Registration requires a birthdate. Buyers and business owners start with `pending` verification and submit a document at signup; an admin approves it from `/admin/verifications`.
- Company/farm group details are stored directly on `users` and required at signup for sellers and business owners; other roles can add them later from `/profile`.
- Offer ranking, true-net-profit calculations, delivery-map generation, and some deal status transitions are computed or triggered in the frontend.
- PayRex checkout and webhooks update payment and deal status on the server. Manual payments are recorded first, then the deal status is updated by the frontend.
- Delivery route details are stored in browser `localStorage`; only the transport cost is persisted as a deal adjustment.
- `discount_approved` and `discount_rejected` exist as recognized deal statuses, but the current lower-price flow applies the revised price directly.
