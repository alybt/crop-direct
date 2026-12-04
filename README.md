# Crop Direct

Crop Direct is a SE Project Proposal that got accepted in around October 2027.

Crop Direct is a mango trading workspace that connects producers/sellers with verified buyers. The system covers the full operation: production capital (`puhunan`), break-even computation, harvest and listing creation, private offers, deal handling, PayRex payments, delivery and inspection, refunds, analytics, and messaging.

- Backend: Laravel REST API
- Frontend: Next.js application
- Payments: PayRex hosted checkout, currently configured for test mode

See [`setup.md`](./setup.md) for local setup instructions.

---

## User roles

The application has five login roles:

| Role | UI label | Main responsibility |
| --- | --- | --- |
| `manager` | Manager / Seller | Manages production, publishes lots, evaluates offers, and fulfils deals; can lead one or more branches |
| `buyer` | Buyer / Bidder | Browses lots, submits offers, pays, confirms delivery, and inspects goods |
| `business_owner` | Business Owner | Signs up publicly, submits business documents for admin approval, then manages many branches and assigns one manager to each |
| `admin` | Administrator | Verifies buyers and businesses, manages users, and oversees marketplace, deals, and analytics |
| `assistant` | Admin Assistant | Delegated staff: reviews verification documents and cares for ordinary accounts, with admin-only limits |

Demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@cropdirect.ph` | `password123` |
| Admin Assistant | `assistant@cropdirect.ph` | `password123` |
| Manager | `manager@cropdirect.ph` | `password123` |
| Buyer | `buyer@cropdirect.ph` | `password123` |
| Business Owner | `owner@cropdirect.ph` | `password123` |

### Admin assistants

Assistants are a global staff role created only by an administrator in `/admin/users` (not available on public signup). They can review approval documents and edit ordinary buyers, sellers, and business owners, including verification status. They cannot create or delete users, change any role, edit or reset passwords for other users, touch staff accounts, delete documents, or make admin-only marketplace/payment decisions. The API enforces these limits as well as the UI.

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
| Authentication and users | `/login`, `/verify`, `/register`, `/profile`, `/admin/users` | Login with email/SMS verification or code-only sign-in, registration with phone verification, profile editing, admin user creation/editing, assistant account management, role assignment, and password changes |
| Buyer & business verification | `/profile`, `/admin/users` | Buyers and business owners submit document photos; admins review them with account management. Owners can manage branches only after approval |
| Branches | `/branches` | Business owners create many branches and assign one manager per branch; managers see their assigned branches; admins see all |
| Dashboard | `/dashboard` | Role-specific, cycle- and crop-scoped summary of cycles, listings, offers, deals, capital, and verification work |
| Crops and production cycles | `/puhunan` | Creates crop types and separate cycles per crop, shows a crop details table (category, scientific name, type, harvest model), records workers, and tracks itemized production expenses by farming stage |
| Break-even and cycle metrics | `/break-even` | Computes cost per plant, yield per plant, cost per kg, break-even price, ROI, and projected profit; includes an admin-controlled yield and profit forecast |
| Harvest and stock | `/harvest` | Records kg by grade per crop cycle, remaining stock, local sales, and marketplace listings |
| Marketplace | `/marketplace`, `/marketplace/[id]` | Displays available lots with filters, lot details, seller/buyer info, and price information |
| Offers / private bidding | `/offers`, `/marketplace/[id]` | Buyers submit private offers; sellers rank and accept/reject them |
| Deals | `/deals`, `/deals/[id]` | Tracks the accepted offer through payment, transit, arrival, checking, inspection, completion, cancellation, or a returned lot |
| Split deliveries | Deal detail | Splits one deal into vehicle-sized trips with per-trip quantity, vehicle/driver, dates, arrival, and inspection; the original single-delivery flow remains when no trips are used |
| Payments | Deal detail | Records manual payments with an optional receipt/photo upload, starts PayRex hosted checkout, and flags balances that pass their seller-set due date |
| Balance / installments (utang) | Deal detail | Records unpaid money as a balance, splits it into dated installments, tracks partial settlement, and can make the balance due when delivery is accepted |
| PayRex integration | Deal detail and webhook | Creates checkout sessions, confirms returns, verifies webhooks, and marks payments as paid or expired |
| Inspection and resolution | Deal detail | Records passed/partial/failed inspections; deducts sira (damaged) and kulang (missing) kg, recomputes the bill, and lets a shortfall be covered by another delivery |
| Sira / kulang deductions | Deal detail | Accepts a partially damaged or short delivery, subtracts the lost kg from the billable quantity, or schedules a replacement trip for the shortage |
| Refunds | Deal detail | Buyer requests a refund; seller/admin records the refund, including PayRex refunds |
| Deliver trips | Deal detail | Guided flow: Add location → Details → Calculate route; kg, fees, vehicle, driver, date, and notes are together in one Details step |
| Messaging | `/messages` | Chat between buyers, managers, and admins |
| Analytics and profit sharing | `/analytics` | Reviews farm/platform economics, deal status mix, verification counts, and profit-share distribution |

### Cycle-scoped dashboards and analytics

`/dashboard` and `/analytics` open with a **Cycle scope** selector. The currently ongoing cycle is selected automatically; if none exists, no cycle-linked figures are projected until a cycle is chosen explicitly. Every manager, buyer, business owner, and admin dashboard panel that depends on a cycle (puhunan, harvest, listings, offers, deals, revenue, expenses, and profit sharing) follows the selected scope. Choose **All cycles** to review historical activity across every cycle in view. Non-cycle data such as users, documents, and branch assignments remains visible in every scope. Cycle options are grouped by crop so a cycle is always identifiable even when several crops are running at once.

### Multiple crops per seller

A manager can run several crop types in the same farm group without mixing their records:

- `/puhunan` has a **Crop workspace** selector and a **Crop details** table. Add a crop type from **New crop** or directly inside the cycle form, review its category/scientific name/type/harvest model in the table, then create one or more cycles for it. Expenses always attach to the selected cycle, so puhunan and break-even stay per crop.
- `/harvest` uses the same crop workspace. It opens on the active cycle for that crop, records grade lots only against that cycle, and prevents a listing from being created from a lot with no remaining stock.
- `/dashboard` shows a **Crop portfolio** to managers and business owners. Cycles are grouped by crop with their own puhunan, harvested kilos, stock on hand, and listing counts. Business owners see the crops handled by managers assigned to their branches.
- **All crops** remains available as a workspace option for a combined view; choosing one crop narrows cycles, costs, and harvest to that crop only.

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
    A[Manager adds a crop, then creates its production cycle] --> B[Manager records puhunan and expenses]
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
    O -- No --> R{Resolution}
    R -- Lower price --> S[Discount adjustment recorded]
    S --> I
    R -- Cancel --> T[Deal cancelled]
    R -- Reject whole lot --> W[Lot returned: failed inspection and reason saved]
    W --> U
    T --> U[Buyer requests refund]
    U --> V[Seller/admin records refund]
```

A buyer may submit a new offer after a previous offer was rejected, withdrawn, expired, or cancelled. A buyer may also bid again when the deal created from an accepted offer was cancelled or its lot was returned. Pending offers and accepted offers with active deals still block duplicate bids.

Offline payments can include a JPG, PNG, WebP, or PDF receipt (up to 5 MB), and a receipt can be attached to an existing ledger entry. Sellers/managers can set a due date on an open deal; when that date passes while a balance is still outstanding, the deal is flagged **Overdue** in the deal list and detail. Fully paid, cancelled, returned, and completed deals are never flagged.

When the buyer cannot pay cash in full, the outstanding amount is recorded as **Balance** rather than treated as a received payment. For example, a ₱50,000 deal with ₱30,000 recorded leaves ₱20,000 of balance. The seller can set payment terms, record that balance, and split it into installments with their own due dates. Each installment tracks partial payments until it is fully settled; scheduled balance cannot exceed the deal's outstanding amount. If the terms say **collect on delivery**, pending installments without a deadline get today's due date as soon as all delivery trips are accepted (or the legacy whole-lot inspection passes). A passed installment deadline flags the deal as overdue just like the deal-wide due date.

When one vehicle cannot carry an order, the manager can split it into **delivery trips**. Each trip stores its own quantity, vehicle, driver, departure/arrival dates, and inspection result; the scheduled total cannot exceed the deal quantity. Partially delivered trips keep the deal open, full acceptance of every trip moves it to `inspected`, and an unresolved trip leaves it in `checking` for resolution. Deals without trips keep the original single-delivery buttons.

At inspection the buyer can accept a trip or the whole lot with **sira** (damaged kg) and **kulang** (missing kg) deductions. The agreed price per kg does not change; instead the bill is recomputed from `billable kg = ordered kg − deductions` (returned or rejected trips contribute zero). A shortfall also frees capacity so the manager can schedule another delivery for the lost kg, which restores the original bill when that replacement is accepted. Both the API and the UI expose the derived `billable_kg`, `deducted_kg`, and `bill_total`, and unpaid balances are capped at the recomputed total.

---

## Flow per user

### 1. Administrator

1. **Sign in** at `/login`.
2. **Review the platform** from `/dashboard`.
   - See users, documents, deals, and listings across the whole system.
   - Use the cycle selector to scope deals and listings to the active cycle, one historical cycle, or all cycles.
   - Open the unified User Management page.
3. **Manage users and verification** at `/admin/users`.
   - Filter accounts by status, role, and company.
   - Review submitted document photos.
   - Approve: document becomes `approved` and user becomes `verified`.
   - Reject: document becomes `rejected` and user becomes `rejected`.
   - Reset: document and user return to `pending`.
   - Create or edit users.
   - Change role and verification status.
   - Quick-verify accounts.
4. **Oversee trading**.
   - `/marketplace` and `/marketplace/[id]` show all listings and offers.
   - `/deals` and `/deals/[id]` allow both buyer-side and seller-side actions:
     - record payment or PayRex checkout;
     - confirm arrival, checking, and inspection;
     - schedule, edit, and remove delivery trips, then mark each trip in transit or arrived;
     - mark goods in transit when no trips are used;
     - cancel a deal or record a refund;
     - request a refund on a cancelled deal.
6. **Review performance** at `/analytics`.
   - Cycle-scoped economics, deal status mix, and profit-share display; platform-wide verification counts stay visible.
7. **Manage yield forecasting** at `/admin/yield-references`.
   - Enable or disable the forecast and set how many completed harvest records are needed before the trend model is used.
   - Add and validate general (no region/season) crop references in `kg/tree`, `kg/plant`, `kg/plant/year`, `kg/plant/cycle`, or `kg/ha`. Validated references sync into the matching crop variety's agronomy profile (`yield_reference_summary`), which is the source of truth for both yield prediction and manager forecasts. Prediction prefers per-cycle, then per-plant, then per-plant/year references; per-hectare references are converted using the profile's plants-per-hectare. The profile's own min/max yield fields remain a fallback until references are validated.
8. **Coordinate and maintain profile**.
   - `/messages` for conversations.
   - `/profile` for account details.

### 2. Manager / Seller

1. **Register or sign in**.
   - Managers are marked `verified` on registration.
2. **Review the workspace** at `/dashboard`.
   - See puhunan, break-even values, open offers, listings, and projected profit for the selected cycle; open **All cycles** to compare historical cycles.
   - Use **Crop portfolio** to compare every crop type running under the farm group.
3. **Set up production** at `/puhunan`.
   - Add a crop type, or pick an existing one from **Crop workspace**.
   - Create one or more cycles for that crop. Each crop keeps separate cycles, expenses, and harvest.
   - Add workers.
   - Record itemized expenses by stage such as planning, flowering, fruit development, bagging, maintenance, and harvest.
   - Expense totals update that cycle’s total puhunan, not another crop’s total.
4. **Compute pricing** at `/break-even`.
   - Save expected yield, desired profit, target selling price, and projected ROI.
   - Recalculate per-plant and per-kilogram metrics.
5. **Record harvest** at `/harvest`.
   - Choose the crop workspace; the page opens on that crop’s active cycle.
   - Enter harvested kilograms by grade.
   - Track remaining stock.
   - Record local sales.
   - Publish a listing with status `available`.
6. **Review offers** at `/offers`.
   - Compare private offers by true net profit.
   - Accept an offer, which creates a deal with status `pending_downpayment`, marks the offer `accepted`, and rejects other pending offers on the listing.
   - Reject unsuitable offers.
7. **Fulfil the deal** at `/deals/[id]`.
   - Wait for the buyer’s downpayment; set payment terms and a balance due date when payment will be spread out.
   - Record the unpaid amount as balance, then split it into installments with their own deadlines if needed.
   - Once the deal is `locked`, mark the goods `in_transit`, or add separate delivery trips when one vehicle cannot carry the order.
   - For split deliveries, set each trip's kg, vehicle, and driver; mark each trip in transit and arrived as it moves.
   - Use the Deliver trips guided flow: Add location → Details → Calculate route; the Details step holds the delivery kg, fees, vehicle, driver, date, and notes.
   - If inspection fails, cancel the deal, record a lower price, or reject and return the whole lot.
   - After cancellation or a returned lot, record the refund.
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
   - Pay through PayRex hosted checkout or record a manual payment with a photo/receipt.
   - A successful downpayment moves the deal from `pending_downpayment` to `locked`.
   - Settle recorded balance/installments before their due dates to avoid an overdue flag; partial payments are tracked on the installment.
7. **Follow delivery**.
   - After the seller marks the goods `in_transit`, confirm `at_center`.
   - For split deliveries, inspect or return each arrived trip separately; the whole lot can still be rejected at once.
   - Move to `checking` and record the inspection result.
8. **Resolve inspection issues**.
   - If the goods pass, continue to `inspected` and complete payment.
   - If the goods fail, request a lower price, cancellation, or reject and return the whole lot.
   - If the deal was cancelled or the lot returned, request a refund from the deal page.
9. **Coordinate and maintain profile**.
   - `/messages` for seller/admin conversations.
   - `/profile` for account details and documents.

### 4. Business Owner / Farm Group

1. **Register, verify, and sign in**.
   - Business documents start as `pending` until an admin approves them.
2. **Review the grouped operation** at `/dashboard`.
   - **Crop portfolio** groups the cycles of every assigned manager by crop, with puhunan, harvest, stock, and listing counts for each crop.
   - The cycle selector still scopes deals, listings, and marketplace figures; **All cycles** compares the whole history.
3. **Build the branch network** at `/branches`.
   - Create sites and assign one manager per branch. A manager’s cycles become visible in the owner’s dashboard scope.
4. **Coordinate with managers**.
   - Crop types, cycles, expenses, and harvest entries are recorded by the manager in `/puhunan` and `/harvest`; the owner tracks the combined results by crop without mixing records.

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
- Rejected / returned lot: `checking` → `returned` (failed inspection and `return_reason` recorded)
- Refund path: `cancelled` or `returned` → refund `requested` → `refunded`
- Overdue flag: any open deal with an outstanding balance and a past deal or installment `due_date` shows as `Overdue` (not a separate status)

### Split delivery trips

`planned` → `in_transit` → `arrived` → `inspected` or `returned`

Trip quantities are capped at the deal quantity. Partial trips keep the deal in transit; once all trips are resolved and at least one is accepted the deal becomes `inspected` (even if sira/kulang reduced the billable quantity), while an unresolved trip keeps it in `checking`. Deals with no delivery trips keep the legacy single-delivery flow. A trip can be accepted with `sira`/`kulang` kg deducted, returned, or covered by a linked replacement trip.

### Payments

- Manual/legacy records: no gateway status
- PayRex: `pending`, `succeeded`, `expired`, or `failed`

Only successful PayRex payments count as received gateway money. Pending, failed, and expired gateway payments do not.

### Balance installments

`pending` → `paid` (or `cancelled`)

An installment starts as a recorded **Balance**. Payments linked to it increase `paid_amount` while keeping the entry pending until the full amount is recorded; scheduled installments cannot exceed the deal's outstanding amount. With `collect_on_delivery`, pending entries without a deadline become due when delivery is accepted.

### Refunds

`requested` → `refunded`

---

## Current implementation notes

- The frontend filters navigation and actions by role; most backend resource endpoints are generic and do not enforce role-based authorization. Branch endpoints are scoped by actor, and user/document staff actions now require a Sanctum token: only admins may create/delete users or delete documents; assistants may review ordinary users' documents and update ordinary accounts.
- The frontend requires buyers to be `verified` before submitting offers, and branch management requires a `verified` business owner (or an admin).
- Registration requires a birthdate. Buyers and business owners start with `pending` verification and upload a document photo at signup or from `/profile`; staff review the private image from `/admin/users`. The former `/admin/verifications` route redirects to User Management.
- Company/farm group details are stored directly on `users` and required at signup for sellers and business owners; other roles can add them later from `/profile`.
- Crops are shared catalogue entries for any harvestable produce: each has a category, scientific name, produce type, and harvest model (`periodic_harvest`, `continuous_harvest`, or `one_time`). Cycles carry `crop_id` and `farmer_id`, while expenses and stocks attach to `cycle_id`. This keeps each seller’s crop records separate without duplicating crop names per branch.
- Offer ranking, true-net-profit calculations, delivery-map generation, and some deal status transitions are computed or triggered in the frontend.
- PayRex checkout and webhooks update payment and deal status on the server. Manual payments are recorded first, then the deal status is updated by the frontend.
- Split deliveries are persisted in `deal_deliveries`; the deal detail API includes `deliveries`, and the frontend hides the legacy single-delivery buttons whenever a deal has trips.
- Unpaid balance is persisted in `deal_installments`; the deal detail API includes `installments` and `payment_terms`/`collect_on_delivery`. Installment payments are recorded manually and linked to the `payments` ledger; PayRex checkout remains for general deal payments.
- Delivery route details are stored in browser `localStorage`; only the transport cost is persisted as a deal adjustment.
- `discount_approved` and `discount_rejected` exist as recognized deal statuses, but the current lower-price flow applies the revised price directly.

## Production stage dates

In the Manager workspace, open **Puhunan Tracker**, select a crop cycle, and use **Production timeline & expense records**. Cycle-level `starting_date`, `end_date`, `date_from`, `date_to`, and `length_days` continue to describe the whole-cycle plan. Stage records are stored separately in `production_stages`, with one row per cycle and stage.

New cycles require both planned dates. The planned length counts the start and end dates, so a same-day cycle lasts one day. Schedule edits recalculate the planned length. Existing lengths are retained until the schedule is edited, and actual harvest completion can occur after the planned cycle end.

- **Start Stage** records the actual start and a crop-appropriate estimate in whole days. For Planning, the cycle's planned start is suggested when it is on or before today. Each following stage suggests the preceding stage's actual completion date. Maintenance can start once Bagging has started and can overlap it. Other recorded predecessors must finish by the following stage's start. Same-day transitions are allowed.
- **Edit Schedule** updates the start date or estimate. The expected end date is the start plus the estimate minus one day. A stage without a recorded start is **Not Started**. A started stage becomes **Overdue** the day after its expected end if it still has no actual end.
- **Mark as Completed** defaults to today in Philippine time. The actual end must be between the start date and today. Actual duration counts both endpoints, and schedule variance is the signed difference between actual and expected end dates. Completion retains the estimate. **Correct Dates** validates the revised dates against adjacent and other recorded stages. Changed dates and estimates are retained with the editor and edit timestamp in the stage's revision history.
- **Harvest** records the first actual harvest day and the final harvest day, even when harvesting spans multiple days. Enter the yield and grades through **Harvest & Stock**. Completion requires at least one stock record for that cycle, including a zero-yield record where applicable. The cycle becomes **Ended** after all six stages have actual ends and harvest has been recorded. An archived cycle retains its archived status.
- Existing cycles begin with empty stage histories. Managers can explicitly enter known dates at or before the legacy stage marker if the preceding stage has no record. To close a tracked cycle through the timeline, record the actual dates for each required stage. Historical dates are never inferred from the whole-cycle plan.

The stage API uses the existing Seller workspace access rules. Cycle details include `production_stages`, with expected dates, durations, variance, and overdue status calculated from the stored dates. Stage actions post to `/api/cycles/{cycle}/production-stages/{stage}` using `start`, `schedule`, `complete`, or `correct`. Stock, expenses, calculations, and whole-cycle dates retain their existing data and API fields.
