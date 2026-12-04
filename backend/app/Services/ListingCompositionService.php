<?php

namespace App\Services;

use App\Models\Listing;
use App\Models\ListingStockComponent;
use App\Models\Stock;
use App\Models\User;
use App\Support\BranchAccess;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ListingCompositionService
{
    /**
     * Create a listing from one or more stock lots and reserve their quantities.
     *
     * @param  array<int, array{stock_id: int, quantity_kg: float|int|string, puhunan_per_kg: float|int|string}>  $components
     * @param  array{asking_price_per_kg: float|int|string, is_transportation_avail?: bool, status?: string}  $listingData
     */
    public function create(int $managerId, array $components, array $listingData, ?int $branchId = null): Listing
    {
        if ($components === []) {
            throw ValidationException::withMessages([
                'components' => ['Choose at least one available stock lot.'],
            ]);
        }

        if (! isset($listingData['asking_price_per_kg'])
            || ! is_numeric($listingData['asking_price_per_kg'])
            || ! is_finite((float) $listingData['asking_price_per_kg'])
            || (float) $listingData['asking_price_per_kg'] <= 0) {
            throw ValidationException::withMessages([
                'asking_price_per_kg' => ['Enter an asking price greater than zero.'],
            ]);
        }

        $status = $listingData['status'] ?? 'available';
        if (! in_array($status, ['available', 'active', 'paused'], true)) {
            throw ValidationException::withMessages([
                'status' => ['A new listing must be available, active, or paused.'],
            ]);
        }

        $listingData['status'] = $status;
        $stockIds = [];
        foreach ($components as $component) {
            $stockId = is_array($component)
                ? filter_var($component['stock_id'] ?? null, FILTER_VALIDATE_INT)
                : false;
            if ($stockId === false || $stockId < 1) {
                throw ValidationException::withMessages([
                    'components' => ['Choose a valid stock lot for every listing component.'],
                ]);
            }
            $stockIds[] = $stockId;
        }

        if (count($stockIds) !== count(array_unique($stockIds))) {
            throw ValidationException::withMessages([
                'components' => ['A stock lot can only be included once in a listing.'],
            ]);
        }

        return DB::transaction(function () use ($managerId, $components, $listingData, $stockIds, $branchId) {
            if ($branchId) {
                BranchAccess::requireSeller(User::query()->findOrFail($managerId), $branchId, lock: true);
            }
            $stocks = Stock::with(['cycle.crop', 'cycle.farmPlanting'])
                ->whereIn('id', $stockIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            if ($stocks->count() !== count($stockIds)) {
                throw ValidationException::withMessages([
                    'components' => ['One or more selected stock lots no longer exist.'],
                ]);
            }

            $cropId = null;
            $totalQuantity = 0.0;
            $normalized = [];

            foreach ($components as $component) {
                $stock = $stocks->get((int) $component['stock_id']);
                if (! is_numeric($component['quantity_kg'] ?? null)
                    || ! is_finite((float) $component['quantity_kg'])
                    || ! is_numeric($component['puhunan_per_kg'] ?? null)
                    || ! is_finite((float) $component['puhunan_per_kg'])) {
                    throw ValidationException::withMessages([
                        'components' => ['Enter a valid quantity and puhunan per kg for every source lot.'],
                    ]);
                }

                $quantity = round((float) $component['quantity_kg'], 2);
                $puhunanPerKg = round((float) $component['puhunan_per_kg'], 2);

                if ($quantity <= 0 || $puhunanPerKg < 0) {
                    throw ValidationException::withMessages([
                        'components' => ['Each selected lot needs a positive quantity and a non-negative puhunan per kg.'],
                    ]);
                }

                $stockBranch = $stock->cycle?->branch_id ?? $stock->cycle?->farmPlanting?->branch_id;
                if (($branchId && (int) $stockBranch !== $branchId)
                    || (! $branchId && (int) $stock->cycle?->farmer_id !== $managerId)) {
                    throw ValidationException::withMessages([
                        'components' => ['You can only list stock from your own farming cycles.'],
                    ]);
                }

                $sourceCropId = (int) ($stock->cycle?->crop_id ?? 0);
                if ($sourceCropId === 0 || ($cropId !== null && $sourceCropId !== $cropId)) {
                    throw ValidationException::withMessages([
                        'components' => ['A mixed listing can only combine stock lots from the same crop.'],
                    ]);
                }
                $cropId = $sourceCropId;

                $remaining = (float) ($stock->quantity_remaining_kg ?? 0);
                if ($quantity > $remaining) {
                    throw ValidationException::withMessages([
                        'components' => ["Lot #{$stock->id} only has ".number_format($remaining, 2).' kg available.'],
                    ]);
                }

                $normalized[] = [
                    'stock' => $stock,
                    'quantity_kg' => $quantity,
                    'puhunan_per_kg' => $puhunanPerKg,
                ];
                $totalQuantity += $quantity;
            }

            if ($totalQuantity > 99999999.99) {
                throw ValidationException::withMessages([
                    'components' => ['The combined listing quantity exceeds the maximum supported amount.'],
                ]);
            }

            $primaryStock = $normalized[0]['stock'];
            Listing::query()->where('forecast_cycle_id', $primaryStock->cycle_id)->where('status', 'available')
                ->update(['status' => 'completed']);
            $listing = Listing::create([
                'stock_id' => $primaryStock->id,
                'quantity_kg' => round($totalQuantity, 2),
                'asking_price_per_kg' => $listingData['asking_price_per_kg'],
                'minimum_bid_per_kg' => $listingData['minimum_bid_per_kg'] ?? null,
                'is_transportation_avail' => $listingData['is_transportation_avail'] ?? false,
                'status' => $listingData['status'] ?? 'available',
            ]);

            foreach ($normalized as $component) {
                $stock = $component['stock'];
                $stock->quantity_remaining_kg = round(
                    (float) $stock->quantity_remaining_kg - $component['quantity_kg'],
                    2,
                );
                $stock->save();

                ListingStockComponent::create([
                    'listing_id' => $listing->id,
                    'stock_id' => $stock->id,
                    'quantity_kg' => $component['quantity_kg'],
                    'puhunan_per_kg' => $component['puhunan_per_kg'],
                ]);
            }

            return $listing->load([
                'stock.cycle.crop',
                'stock.cycle.farmer',
                'components.stock.cycle.crop',
            ]);
        });
    }

    public function estimatePuhunanPerKg(Stock $stock): float
    {
        $cycle = $stock->cycle()->with('expenses')->first();
        if (! $cycle) {
            return 0.0;
        }

        $puhunan = (float) $cycle->expenses->sum('amount');
        if ($puhunan <= 0) {
            $puhunan = (float) $cycle->total_puhunan;
        }

        $harvested = (float) $cycle->stocks()->sum('quantity_harvested_kg');

        return $harvested > 0 ? round($puhunan / $harvested, 2) : 0.0;
    }

    public function cancel(Listing $listing, int $managerId): Listing
    {
        return DB::transaction(function () use ($listing, $managerId) {
            $listing = Listing::with(['stock.cycle', 'components'])
                ->lockForUpdate()
                ->findOrFail($listing->id);

            if ((int) $listing->stock?->cycle?->farmer_id !== $managerId) {
                abort(403, 'You can only cancel your own listings.');
            }

            if ($listing->status === 'cancelled') {
                return $listing->load(['stock.cycle.crop', 'stock.cycle.farmer', 'components.stock.cycle.crop']);
            }

            if (! in_array($listing->status ?? 'available', ['available', 'active', 'paused'], true)) {
                throw ValidationException::withMessages([
                    'status' => ['Only an active or paused listing can be cancelled.'],
                ]);
            }

            $hasOngoingDeal = $listing->offers()
                ->where('status', 'accepted')
                ->with('deals:id,offer_id,status')
                ->get()
                ->contains(function ($offer) {
                    if ($offer->deals->isEmpty()) {
                        return true;
                    }

                    return $offer->deals->contains(
                        fn ($deal) => ! in_array(strtolower((string) $deal->status), ['cancelled', 'returned'], true),
                    );
                });

            if ($hasOngoingDeal) {
                throw ValidationException::withMessages([
                    'status' => ['Resolve the accepted offer deal before cancelling this listing.'],
                ]);
            }

            $components = $listing->components;
            foreach ($components->sortBy('stock_id') as $component) {
                $stock = Stock::whereKey($component->stock_id)->lockForUpdate()->firstOrFail();
                if ((int) $stock->cycle()->value('farmer_id') !== $managerId) {
                    abort(403, 'A listing component belongs to a different manager.');
                }

                $current = (float) ($stock->quantity_remaining_kg ?? 0);
                $harvested = (float) ($stock->quantity_harvested_kg ?? ($current + (float) $component->quantity_kg));
                $stock->quantity_remaining_kg = min(
                    $harvested,
                    round($current + (float) $component->quantity_kg, 2),
                );
                $stock->save();
            }

            $listing->status = 'cancelled';
            $listing->save();

            return $listing->load(['stock.cycle.crop', 'stock.cycle.farmer', 'components.stock.cycle.crop']);
        });
    }
}
