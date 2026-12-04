<?php

namespace App\Services;

use App\Models\DiscountVerification;
use App\Models\Listing;
use App\Models\Offer;
use App\Models\User;
use Illuminate\Support\Collection;

class OfferMatchmakerService
{
    /**
     * Compute the backend-authoritative True-Profit Matchmaker breakdown for
     * a single offer. Never exposes seller financial records to buyers.
     *
     * @return array<string, mixed>
     */
    public function evaluate(Offer $offer, ?Listing $listing = null, bool $includeApprovedDiscounts = true): array
    {
        $listing ??= $offer->listing;
        if (! $listing) {
            return $this->emptyEvaluation($offer);
        }

        $listing->loadMissing([
            'stock.cycle.expenses',
            'stock.cycle.stocks',
            'stock.cycle.calculator',
            'components.stock.cycle',
            'activeWinningOffers',
        ]);

        $listingQty = round((float) ($listing->quantity_kg ?? 0), 2);
        $hasExplicitQty = $offer->requested_quantity_kg !== null;
        $requestedQty = $hasExplicitQty
            ? round((float) $offer->requested_quantity_kg, 2)
            : $listingQty;
        $evaluatedQty = $listingQty > 0 ? min($requestedQty, $listingQty) : $requestedQty;

        $pricePerKg = round((float) ($offer->offered_price_per_kg ?? 0), 2);
        $grossValue = round($pricePerKg * $evaluatedQty, 2);
        $puhunanPerKg = $this->puhunanPerKg($listing);
        $allocatedCost = round($puhunanPerKg * $evaluatedQty, 2);

        $discountAmount = round(max(0, (float) ($offer->applicable_discount_amount ?? 0)), 2);
        $transportCost = round(max(0, (float) ($offer->estimated_transport_cost ?? 0)), 2);
        $otherExpenses = round(max(0, (float) ($offer->other_selling_expenses ?? 0)), 2);

        // Deduct each cost component exactly once.
        $estimatedTrueNetProfit = round(
            $grossValue - $discountAmount - $allocatedCost - $transportCost - $otherExpenses,
            2,
        );
        $marginPct = $grossValue > 0 ? round(($estimatedTrueNetProfit / $grossValue) * 100, 2) : 0.0;
        $breakEvenPerKg = $evaluatedQty > 0 ? round($allocatedCost / $evaluatedQty, 2) : 0.0;
        $effectiveNetPricePerKg = $evaluatedQty > 0
            ? round(($grossValue - $discountAmount - $transportCost - $otherExpenses) / $evaluatedQty, 2)
            : 0.0;

        $belowMinimum = $listing->minimum_bid_per_kg !== null
            && round($pricePerKg, 2) < round((float) $listing->minimum_bid_per_kg, 2);
        $belowBreakEven = $breakEvenPerKg > 0 && $pricePerKg < $breakEvenPerKg;
        $hasHarvestedStock = $listing->stock && (float) $listing->stock->quantity_harvested_kg > 0;
        $listingOpen = ($listing->status ?? 'available') === 'available' && ! $listing->hasAwardedOffer();
        $qtyValid = $evaluatedQty > 0 && $evaluatedQty <= $listingQty;
        $isEligible = $offer->status === Offer::PENDING
            && ! $belowMinimum
            && $listingOpen
            && $hasHarvestedStock
            && $qtyValid;

        $approvedDiscounts = [];
        if ($includeApprovedDiscounts && $offer->buyer_id) {
            $approvedDiscounts = DiscountVerification::query()
                ->where('user_id', $offer->buyer_id)
                ->where('status', 'approved')
                ->pluck('discount_type')
                ->values()
                ->all();
        }

        return [
            'profit_basis' => 'estimated_pre_award',
            'requested_quantity_kg' => $requestedQty,
            'quantity_specified' => $hasExplicitQty,
            'listing_quantity_kg' => $listingQty,
            'remaining_to_release_kg' => round(max(0, $listingQty - $evaluatedQty), 2),
            'offered_price_per_kg' => $pricePerKg,
            'gross_offer_value' => $grossValue,
            'allocated_production_cost' => $allocatedCost,
            'applicable_discount_amount' => $discountAmount,
            'seller_paid_transport' => $transportCost,
            'other_selling_expenses' => $otherExpenses,
            'estimated_true_net_profit' => $estimatedTrueNetProfit,
            'estimated_profit_margin_pct' => $marginPct,
            'break_even_price_per_kg' => $breakEvenPerKg,
            'effective_net_price_per_kg' => $effectiveNetPricePerKg,
            'price_gap_over_break_even' => round($pricePerKg - $breakEvenPerKg, 2),
            'below_break_even' => $belowBreakEven,
            'below_confirmed_minimum' => $belowMinimum,
            'is_eligible_for_award' => $isEligible,
            'buyer_approved_discounts' => $approvedDiscounts,
            'is_recommended' => false,
            'rank' => null,
        ];
    }

    /**
     * Rank all offers for a listing by eligibility and highest estimated True Net Profit.
     *
     * @param  iterable<int, Offer>  $offers
     * @return array<int, array<string, mixed>> Map of offer_id => matchmaker evaluation
     */
    public function rankForListing(Listing $listing, iterable $offers): array
    {
        $offerCollection = $offers instanceof Collection ? $offers : collect($offers);
        if ($offerCollection->isEmpty()) {
            return [];
        }

        $buyerIds = $offerCollection->pluck('buyer_id')->filter()->unique()->values();
        $discountsByUser = $buyerIds->isNotEmpty()
            ? DiscountVerification::query()
                ->whereIn('user_id', $buyerIds)
                ->where('status', 'approved')
                ->get(['user_id', 'discount_type'])
                ->groupBy('user_id')
                ->map(fn (Collection $rows) => $rows->pluck('discount_type')->values()->all())
            : collect();

        $evaluated = $offerCollection->map(function (Offer $offer) use ($listing, $discountsByUser) {
            $eval = $this->evaluate($offer, $listing, includeApprovedDiscounts: false);
            $eval['buyer_approved_discounts'] = $discountsByUser->get($offer->buyer_id, []);

            return ['offer' => $offer, 'eval' => $eval];
        });

        $sorted = $evaluated->sort(function (array $a, array $b) {
            $eligibleCmp = (int) $b['eval']['is_eligible_for_award'] <=> (int) $a['eval']['is_eligible_for_award'];
            if ($eligibleCmp !== 0) {
                return $eligibleCmp;
            }

            $netCmp = $b['eval']['estimated_true_net_profit'] <=> $a['eval']['estimated_true_net_profit'];
            if ($netCmp !== 0) {
                return $netCmp;
            }

            $priceCmp = $b['eval']['effective_net_price_per_kg'] <=> $a['eval']['effective_net_price_per_kg'];
            if ($priceCmp !== 0) {
                return $priceCmp;
            }

            return $a['offer']->id <=> $b['offer']->id;
        })->values();

        $byOfferId = [];
        $recommendedAssigned = false;
        foreach ($sorted as $index => $row) {
            $eval = $row['eval'];
            $eval['rank'] = $index + 1;
            if (! $recommendedAssigned && $eval['is_eligible_for_award']) {
                $eval['is_recommended'] = true;
                $recommendedAssigned = true;
            }
            $byOfferId[$row['offer']->id] = $eval;
        }

        return $byOfferId;
    }

    /**
     * Attach backend-authoritative matchmaker evaluations to offers ONLY when
     * the viewer is authorized to see the seller's financial records.
     *
     * @param  iterable<int, Offer>  $offers
     */
    public function attachToOffers(iterable $offers, ?User $viewer): void
    {
        $collection = $offers instanceof Collection ? $offers : collect($offers);
        if ($collection->isEmpty()) {
            return;
        }

        $byListing = $collection->groupBy('listing_id');
        foreach ($byListing as $listingOffers) {
            $listing = $listingOffers->first()?->listing;
            if (! $listing || ! $listing->visibleToSeller($viewer)) {
                foreach ($listingOffers as $offer) {
                    $offer->hideMatchmakerForBuyer();
                }
                continue;
            }

            $ranked = $this->rankForListing($listing, $listing->offers()->with('deals:id,offer_id,status')->get());
            foreach ($listingOffers as $offer) {
                if ($offer->relationLoaded('deals')) {
                    $offer->deals->each->makeVisible('estimated_net_profit');
                }
                $offer->setAttribute('matchmaker', $ranked[$offer->id] ?? $this->evaluate($offer, $listing));
            }
        }
    }

    public function attachToListing(Listing $listing, ?User $viewer): void
    {
        if (! $listing->relationLoaded('offers')) {
            return;
        }

        if (! $listing->visibleToSeller($viewer)) {
            $listing->offers->each->hideMatchmakerForBuyer();

            return;
        }

        $ranked = $this->rankForListing($listing, $listing->offers);
        foreach ($listing->offers as $offer) {
            if ($offer->relationLoaded('deals')) {
                $offer->deals->each->makeVisible('estimated_net_profit');
            }
            $offer->setAttribute('matchmaker', $ranked[$offer->id] ?? $this->evaluate($offer, $listing));
        }
    }

    public function puhunanPerKg(Listing $listing): float
    {
        $listing->loadMissing(['components', 'stock.cycle.expenses', 'stock.cycle.stocks', 'stock.cycle.calculator']);

        $components = $listing->components;
        if ($components->isNotEmpty()) {
            $totalKg = (float) $components->sum('quantity_kg');
            if ($totalKg > 0) {
                $totalCost = $components->sum(
                    fn ($component) => (float) $component->quantity_kg * (float) $component->puhunan_per_kg
                );

                return $totalCost / $totalKg;
            }
        }

        $cycle = $listing->stock?->cycle;
        if (! $cycle) {
            return 0.0;
        }

        $cyclePuhunan = (float) $cycle->expenses->sum('amount');
        if ($cyclePuhunan <= 0) {
            $cyclePuhunan = (float) $cycle->total_puhunan;
        }

        $harvested = (float) $cycle->stocks->sum('quantity_harvested_kg');
        $yieldKg = $harvested > 0 ? $harvested : (float) ($cycle->calculator?->expected_yield_kg ?? 0);

        return $yieldKg > 0 ? $cyclePuhunan / $yieldKg : 0.0;
    }

    /** @return array<string, mixed> */
    private function emptyEvaluation(Offer $offer): array
    {
        $price = round((float) ($offer->offered_price_per_kg ?? 0), 2);
        $qty = round((float) ($offer->requested_quantity_kg ?? 0), 2);

        return [
            'profit_basis' => 'estimated_pre_award',
            'requested_quantity_kg' => $qty,
            'quantity_specified' => $offer->requested_quantity_kg !== null,
            'listing_quantity_kg' => 0.0,
            'remaining_to_release_kg' => 0.0,
            'offered_price_per_kg' => $price,
            'gross_offer_value' => round($price * $qty, 2),
            'allocated_production_cost' => 0.0,
            'applicable_discount_amount' => round(max(0, (float) ($offer->applicable_discount_amount ?? 0)), 2),
            'seller_paid_transport' => round(max(0, (float) ($offer->estimated_transport_cost ?? 0)), 2),
            'other_selling_expenses' => round(max(0, (float) ($offer->other_selling_expenses ?? 0)), 2),
            'estimated_true_net_profit' => 0.0,
            'estimated_profit_margin_pct' => 0.0,
            'break_even_price_per_kg' => 0.0,
            'effective_net_price_per_kg' => $price,
            'price_gap_over_break_even' => 0.0,
            'below_break_even' => false,
            'below_confirmed_minimum' => false,
            'is_eligible_for_award' => false,
            'buyer_approved_discounts' => [],
            'is_recommended' => false,
            'rank' => null,
        ];
    }
}
