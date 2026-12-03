<?php

namespace App\Models;

use App\Support\BranchAccess;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Listing extends Model
{
    use HasFactory;

    protected $table = 'listings';

    public $timestamps = false;

    protected $hidden = ['crop_photo_path'];

    protected $appends = ['has_crop_photo'];

    protected $fillable = [
        'forecast_cycle_id',
        'expected_harvest_on',
        'crop_photo_path',
        'stock_id',
        'yield_log_id',
        'quantity_kg',
        'asking_price_per_kg',
        'minimum_bid_per_kg',
        'is_transportation_avail',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'quantity_kg' => 'decimal:2',
            'asking_price_per_kg' => 'decimal:2',
            'minimum_bid_per_kg' => 'decimal:2',
            'is_transportation_avail' => 'boolean',
        ];
    }

    public function getHasCropPhotoAttribute(): bool
    {
        return filled($this->crop_photo_path);
    }

    public function forecastCycle(): BelongsTo
    {
        return $this->belongsTo(Cycle::class, 'forecast_cycle_id')->withTrashed();
    }

    public function stock(): BelongsTo
    {
        return $this->belongsTo(Stock::class, 'stock_id');
    }

    public function yieldLog(): BelongsTo
    {
        return $this->belongsTo(FarmPlantingYieldLog::class, 'yield_log_id');
    }

    public function offers(): HasMany
    {
        return $this->hasMany(Offer::class, 'listing_id');
    }

    public function components(): HasMany
    {
        return $this->hasMany(ListingStockComponent::class, 'listing_id');
    }

    /**
     * Bidding stays closed while an awarded offer still has a live deal. A
     * cancelled or returned deal releases the lot for another round of bids,
     * even though the historical offer keeps its accepted status.
     */
    public function hasAwardedOffer(): bool
    {
        return $this->activeWinningOffers()->exists();
    }

    public function activeWinningOffers(): HasMany
    {
        return $this->offers()
            ->where('status', Offer::AWARDED)
            ->where(function ($query) {
                $query->doesntHave('deals')
                    ->orWhereHas('deals', fn ($deals) => $deals
                        ->whereNotIn('status', ['cancelled', 'returned']));
            });
    }

    public function branch(): ?Branch
    {
        $cycle = $this->stock?->cycle;
        $branchId = $cycle?->branch_id ?? $cycle?->farmPlanting?->branch_id
            ?? $this->yieldLog?->planting?->branch_id ?? $this->forecastCycle?->branch_id;

        return $branchId ? Branch::query()->find($branchId) : null;
    }

    public function visibleToSeller(?User $viewer): bool
    {
        if (! $viewer) {
            return false;
        }
        if ($viewer->role === 'admin') {
            return true;
        }
        $branch = $this->branch();
        if ($branch) {
            return BranchAccess::canSell($viewer, $branch);
        }

        return $viewer->actingAsSeller() && (int) $this->stock?->cycle?->farmer_id === $viewer->id;
    }

    public function exposePuhunanTo(?User $viewer): self
    {
        $this->loadMissing('stock.cycle');
        if ($this->visibleToSeller($viewer)) {
            if ($this->relationLoaded('components')) {
                $this->components->each->makeVisible('puhunan_per_kg');
            }
        } else {
            $this->hideFinancialsFor($viewer);
        }

        return $this;
    }

    public function hideFinancialsFor(?User $viewer): self
    {
        if ($viewer?->activeRole() !== 'admin' && !($viewer?->actingAsSeller() && $this->visibleToSeller($viewer))) {
            $this->stock?->cycle?->makeHidden(['total_puhunan', 'target_profit', 'calculator', 'expenses']);
            if ($this->relationLoaded('components')) {
                foreach ($this->components as $component) {
                    $component->stock?->cycle?->makeHidden(['total_puhunan', 'target_profit', 'calculator', 'expenses']);
                }
            }
            if ($this->relationLoaded('yieldLog')) {
                $this->yieldLog?->cycle?->makeHidden(['total_puhunan', 'target_profit', 'calculator', 'expenses']);
            }
        }

        return $this;
    }
}
