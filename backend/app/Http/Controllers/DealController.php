<?php

namespace App\Http\Controllers;

use App\Models\Adjustment;
use App\Models\Deal;
use App\Models\DealInspection;
use App\Models\Listing;
use App\Models\Offer;
use App\Models\Stock;
use App\Services\OfferMatchmakerService;
use App\Support\BranchAccess;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use App\Services\InstallmentInterestService;

class DealController extends Controller
{
    public function __construct(private OfferMatchmakerService $matchmaker) {}
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = Deal::with([
            'offer.buyer',
            'offer.listing.stock.cycle.crop',
            'offer.listing.stock.cycle.crops',
            'offer.listing.stock.cycle.farmer',
            'offer.listing.stock.cycle.farmPlanting:id,branch_id,business_id',
            'offer.listing.yieldLog:id,planting_id,cycle_id',
            'offer.listing.yieldLog.planting:id,branch_id,business_id',
            'offer.listing.yieldLog.cycle:id,crop_id,farmer_id,farm_planting_id',
            'offer.listing.yieldLog.cycle.crop',
            'offer.listing.yieldLog.cycle.crops',
            'offer.listing.yieldLog.cycle.farmer',
            'offer.listing.components.stock.cycle.crop',
            'offer.listing.components.stock.cycle.crops',
        ]);
        if ($user) {
            $query->whereHas('offer', fn ($offers) => $offers->forParticipant($user));
        }

        if ($request->filled('offer_id')) {
            $query->where('offer_id', $request->offer_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->has('per_page')) {
            $deals = $query->paginate((int) $request->per_page);
            $this->exposeListingPuhunan($deals, $request);

            return response()->json($deals);
        }

        $deals = $query->get();
        $this->exposeListingPuhunan($deals, $request);

        return response()->json($deals);
    }

    public function store(Request $request): JsonResponse
    {
        $seller = $request->user();
        abort_unless($seller, 401);
        abort_unless($seller->actingAsSeller() || ($seller->role === 'business_owner' && $seller->sellerApproved()), 403);

        $validated = $request->validate([
            'offer_id' => 'required|exists:offers,id',
            'awarded_quantity_kg' => 'sometimes|nullable|numeric|decimal:0,2|min:0.01|max:99999999.99',
            'delivery_date' => 'nullable|date',
            'due_date' => 'nullable|date',
            'payment_terms' => 'nullable|string|max:2000',
            'installment_start_date' => 'nullable|date',
            'installment_months' => 'nullable|integer|min:1|max:120',
            'interest_rate' => 'nullable|numeric|min:0|max:100',
            'collect_on_delivery' => 'nullable|boolean',
        ]);

        $candidate = Offer::visibleTo($seller)->findOrFail($validated['offer_id']);
        $deal = DB::transaction(function () use ($seller, $candidate, $validated) {
            // Serialize each award and bid change on the listing row.
            $listing = Listing::with(['stock', 'components.stock.cycle.farmPlanting'])->lockForUpdate()->findOrFail($candidate->listing_id);
            $branch = $listing->branch();
            abort_unless($branch, 403, 'An authorized branch is required to award an offer.');
            BranchAccess::requireSeller($seller, $branch->id, lock: true);
            foreach ($listing->components as $component) {
                $cycle = $component->stock?->cycle;
                abort_unless((int) ($cycle?->branch_id ?? $cycle?->farmPlanting?->branch_id) === $branch->id,
                    403, 'Every lot component must belong to the authorized branch.');
            }
            $offer = $listing->offers()->visibleTo($seller)->findOrFail($candidate->id);
            abort_if($offer->buyer_id === $seller->id, 403, 'You cannot award your own offer.');
            abort_unless($listing->stock && (float) $listing->stock->quantity_harvested_kg > 0, 409, 'Actual harvested stock is required before awarding.');
            abort_if($listing->minimum_bid_per_kg !== null
                && (float) $offer->offered_price_per_kg < (float) $listing->minimum_bid_per_kg,
                422, 'The offer is below the confirmed minimum price.');
            $now = now();
            abort_if(
                ($listing->status ?? 'available') !== 'available' || $listing->hasAwardedOffer(),
                409,
                'Bidding is closed for this listing.',
            );
            abort_unless(
                $listing->offers()->pendingAt($now)->whereKey($offer->id)->exists(),
                409,
                'This offer is no longer eligible to be awarded.',
            );

            $listedKg = round((float) ($listing->quantity_kg ?? 0), 2);
            $requestedKg = $offer->requested_quantity_kg !== null
                ? round((float) $offer->requested_quantity_kg, 2)
                : $listedKg;
            $maxAwardableKg = min($listedKg, $requestedKg);
            $awardedKg = array_key_exists('awarded_quantity_kg', $validated) && $validated['awarded_quantity_kg'] !== null
                ? round((float) $validated['awarded_quantity_kg'], 2)
                : $maxAwardableKg;
            if ($awardedKg <= 0 || $awardedKg > $maxAwardableKg) {
                throw ValidationException::withMessages([
                    'awarded_quantity_kg' => ["Enter an awarded quantity between 0.01 kg and {$maxAwardableKg} kg."],
                ]);
            }

            $unAwardedKg = round(max(0, $listedKg - $awardedKg), 2);
            $evaluation = $this->matchmaker->evaluate(
                $awardedKg === $requestedKg
                    ? $offer
                    : $offer->replicate()->forceFill(['requested_quantity_kg' => $awardedKg]),
                $listing,
                includeApprovedDiscounts: false,
            );

            $deal = $offer->deals()->create([
                'awarded_quantity_kg' => $awardedKg,
                'released_quantity_kg' => $unAwardedKg,
                'estimated_net_profit' => $evaluation['estimated_true_net_profit'],
                'agreed_price_per_kg' => $offer->offered_price_per_kg,
                'agree_price_per_kg' => $offer->offered_price_per_kg,
                'delivery_date' => $validated['delivery_date'] ?? null,
                'due_date' => $validated['due_date'] ?? null,
                'payment_terms' => $validated['payment_terms'] ?? null,
                'collect_on_delivery' => $validated['collect_on_delivery'] ?? false,
                'status' => 'pending_downpayment',
            ]);

            if ($unAwardedKg > 0) {
                $this->releaseUnawardedStock($listing, $unAwardedKg);
            }

            $listing->update(['status' => 'completed']);
            $offer->update(['status' => Offer::AWARDED]);
            $listing->offers()->pendingAt($now)->update(['status' => Offer::LOST]);

            return $deal->setRelation('offer', $offer);
        }, 3);

        $deal->load([
            'offer.buyer',
            'offer.listing.stock.cycle.farmer',
            'offer.listing.stock.cycle.crops',
            'offer.listing.components.stock.cycle.crop',
            'offer.listing.components.stock.cycle.crops',
        ]);
        $deal->exposeListingFinancialsTo($request->user('sanctum'));

        return response()->json($deal, 201);
    }

    public function show(Request $request, Deal $deal): JsonResponse
    {
        $user = $request->user();
        if ($user) {
            abort_unless($deal->offer()->forParticipant($user)->exists(), 404);
        }
        $deal->setAttribute('can_manage_fulfillment', $user && $user->activeRole() !== 'admin'
            && $deal->offer()->where('buyer_id', '!=', $user->id)->forFulfillment($user)->exists());
        $deal->load([
                'offer.buyer',
                'offer.listing.stock.cycle.crop',
                'offer.listing.stock.cycle.crops',
                'offer.listing.stock.cycle.farmer',
                'offer.listing.components.stock.cycle.crop',
                'offer.listing.components.stock.cycle.crops',
                'adjustments',
                'dealInspections',
                'deliveries',
                'payments',
                'installments.payment',
                'refund'
            ]);
        $deal->exposeListingFinancialsTo($request->user('sanctum'));

        return response()->json($deal);
    }

    public function update(Request $request, Deal $deal): JsonResponse
    {
        $this->requireDealAccess($request, $deal);
        $validated = $request->validate([
            'offer_id' => 'prohibited',
            'agreed_price_per_kg' => 'nullable|numeric|min:0',
            'agree_price_per_kg' => 'nullable|numeric|min:0',
            'delivery_date' => 'nullable|date',
            'due_date' => 'nullable|date',
            'payment_terms' => 'nullable|string|max:2000',
            'installment_start_date' => 'nullable|date',
            'installment_months' => 'nullable|integer|min:1|max:120',
            'interest_rate' => 'nullable|numeric|min:0|max:100',
            'collect_on_delivery' => 'nullable|boolean',
            'status' => 'nullable|string|max:50',
            'cancellation_reason' => 'nullable|string|max:2000',
            'return_reason' => 'nullable|string|max:2000',
        ]);

        $deal = DB::transaction(function () use ($request, $deal, $validated) {
            $deal = Deal::query()->lockForUpdate()->findOrFail($deal->id);
            $this->requireDealAccess($request, $deal);

            if (($validated['status'] ?? null) === 'completed') {
                abort_unless(count($validated) === 1, 422, 'Complete the deal in a separate request.');
                abort_unless($deal->status === 'completed' || $deal->readyForCompletion(),
                    409, 'Confirm fulfillment and settle the adjusted balance before completing this deal.');
            }

            $previousStatus = $deal->status;
            $deal->update($validated);
            if ($previousStatus !== 'inspected' && $deal->status === 'inspected') {
                $deal->activateDeliveryBalance();
            }

            return $deal;
        }, 3);

        $deal->load([
            'offer.buyer',
            'offer.listing.stock.cycle.farmer',
            'offer.listing.stock.cycle.crops',
            'offer.listing.components.stock.cycle.crop',
            'offer.listing.components.stock.cycle.crops',
        ]);
        $deal->exposeListingFinancialsTo($request->user('sanctum'));

        return response()->json($deal);
    }

    /** Reconcile Interest rows after the installment plan changes. */
    public function syncInterest(Deal $deal, InstallmentInterestService $interest): JsonResponse
    {
        $interest->syncDeal($deal);

        return response()->json(
            $deal->load([
                'offer.buyer',
                'offer.listing.stock.cycle.crop',
                'offer.listing.stock.cycle.crops',
                'adjustments',
                'dealInspections',
                'deliveries',
                'payments',
                'installments.payment',
                'refund'
            ])
        );
    }

    /**
     * Resolve a deal that is being cancelled, whose goods were not accepted,
     * or whose whole lot was refused and returned by the buyer. The seller can
     * instead lower the price, which keeps the deal alive and records the
     * decision in the adjustment history.
     */
    public function resolve(Request $request, Deal $deal): JsonResponse
    {
        $this->requireDealAccess($request, $deal);
        $currentPrice = (float) ($deal->agreed_price_per_kg ?: $deal->agree_price_per_kg ?: 0);

        $validator = Validator::make($request->all(), [
            'action' => 'required|in:cancel,lower_price,return_lot',
            'reason' => 'required|string|max:2000',
            'revised_price_per_kg' => 'required_if:action,lower_price|nullable|numeric|min:0.01',
            'record_inspection' => 'nullable|boolean',
            'arrival_date' => 'nullable|date',
            'inspection_status' => 'nullable|string|max:50',
            'accepted' => 'nullable|boolean',
        ]);

        $validator->after(function ($validator) use ($request, $currentPrice) {
            if (trim((string) $request->input('reason', '')) === '') {
                $validator->errors()->add('reason', 'Explain why the lot was returned or why the deal ended.');
            }

            if ($request->input('action') !== 'lower_price') {
                return;
            }

            if ($currentPrice <= 0) {
                $validator->errors()->add('revised_price_per_kg', 'This deal does not have an agreed price to lower.');

                return;
            }

            if ((float) $request->input('revised_price_per_kg') >= $currentPrice) {
                $validator->errors()->add(
                    'revised_price_per_kg',
                    'The revised price must be lower than the current agreed price.',
                );
            }
        });

        $validated = $validator->validate();
        $reason = trim($validated['reason']);
        $isReturn = $validated['action'] === 'return_lot';

        if ($validated['action'] === 'lower_price') {
            $revised = (float) $validated['revised_price_per_kg'];

            Adjustment::create([
                'deal_id' => $deal->id,
                'original_price' => $currentPrice,
                'revised_price' => $revised,
                'reason' => $reason,
            ]);

            $deal->update([
                'agreed_price_per_kg' => $revised,
                'agree_price_per_kg' => $revised,
                'status' => 'discount_pending',
            ]);
        } elseif ($isReturn) {
            $deal->update([
                'status' => 'returned',
                'return_reason' => $reason,
            ]);
        } else {
            $deal->update([
                'status' => 'cancelled',
                'cancellation_reason' => $reason,
            ]);
        }

        // A returned lot always leaves an inspection record, even if the caller
        // did not explicitly ask for one through `record_inspection`.
        if (! empty($validated['record_inspection']) || $isReturn) {
            DealInspection::create([
                'deal_id' => $deal->id,
                'arrival_date' => $validated['arrival_date'] ?? null,
                'inspection_status' => $isReturn ? 'failed' : ($validated['inspection_status'] ?? 'failed'),
                'accepted' => $isReturn ? false : ($validated['accepted'] ?? false),
                'status' => $isReturn ? 'returned' : 'rejected',
                'reason' => $reason,
            ]);
        }

        $deal->load([
            'offer.buyer',
            'offer.listing.stock.cycle.crop',
            'offer.listing.stock.cycle.crops',
            'offer.listing.stock.cycle.farmer',
            'offer.listing.components.stock.cycle.crop',
            'offer.listing.components.stock.cycle.crops',
            'adjustments',
            'dealInspections',
            'payments',
            'refund',
        ]);
        $deal->exposeListingFinancialsTo($request->user('sanctum'));

        return response()->json($deal);
    }

    public function destroy(Request $request, Deal $deal): JsonResponse
    {
        $this->requireDealAccess($request, $deal);
        abort_unless($request->user()->actingAsSeller() || $request->user()->activeRole() === 'admin', 403);
        try {
            $deal->delete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete deal because deliveries, inspections, or adjustments reference it.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    /**
     * Only a deal participant may act on the deal in their current role. Buyers
     * can confirm their own deals, sellers can manage deals on their lots, and
     * admins retain full access.
     */
    private function requireDealAccess(Request $request, Deal $deal): void
    {
        $user = $request->user();
        abort_unless($user, 401);
        if ($user->activeRole() === 'admin') {
            return;
        }

        abort_unless($deal->offer()->forFulfillment($user)->exists(), 404);
    }

    private function exposeListingPuhunan($deals, Request $request): void
    {
        $items = $deals instanceof LengthAwarePaginator ? $deals->getCollection() : $deals;
        $items->each(fn (Deal $deal) => $deal->exposeListingFinancialsTo($request->user('sanctum')));
    }

    /**
     * Return unawarded listing stock back to source inventory without ever
     * exceeding harvested stock or double-releasing legacy listings.
     */
    private function releaseUnawardedStock(Listing $listing, float $unAwardedKg): void
    {
        $components = $listing->components()->orderByDesc('id')->get();
        if ($components->isNotEmpty()) {
            $stockIds = $components->pluck('stock_id')->unique()->sort()->values();
            $stocks = Stock::query()->whereIn('id', $stockIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $remainingToRelease = round($unAwardedKg, 2);

            foreach ($components as $component) {
                if ($remainingToRelease <= 0) {
                    break;
                }
                $componentKg = round((float) $component->quantity_kg, 2);
                $release = min($componentKg, $remainingToRelease);
                if ($release <= 0) {
                    continue;
                }

                $stock = $stocks->get($component->stock_id);
                if ($stock) {
                    $current = (float) ($stock->quantity_remaining_kg ?? 0);
                    $harvested = (float) ($stock->quantity_harvested_kg ?? ($current + $release));
                    $stock->quantity_remaining_kg = min($harvested, round($current + $release, 2));
                    $stock->save();
                }

                $component->quantity_kg = round($componentKg - $release, 2);
                $component->save();
                $remainingToRelease = round($remainingToRelease - $release, 2);
            }

            return;
        }

        if ($listing->stock_id) {
            $stock = Stock::query()->lockForUpdate()->find($listing->stock_id);
            if ($stock && $stock->quantity_remaining_kg !== null && $stock->quantity_harvested_kg !== null) {
                $maxReleasable = max(0, round((float) $stock->quantity_harvested_kg - (float) $stock->quantity_remaining_kg, 2));
                $release = min(round($unAwardedKg, 2), $maxReleasable);
                if ($release > 0) {
                    $stock->quantity_remaining_kg = round((float) $stock->quantity_remaining_kg + $release, 2);
                    $stock->save();
                }
            }
        }
    }
}
