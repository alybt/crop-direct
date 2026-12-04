<?php

namespace App\Models;

use App\Support\BranchAccess;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Offer extends Model
{
    public const PENDING = 'pending';

    public const AWARDED = 'accepted';

    public const LOST = 'lost';

    use HasFactory;

    protected $table = 'offers';

    public $timestamps = false;

    protected $fillable = [
        'buyer_id',
        'listing_id',
        'offered_price_per_kg',
        'requested_quantity_kg',
        'estimated_transport_cost',
        'applicable_discount_amount',
        'other_selling_expenses',
        'valid_until',
        'password',
        'role',
        'status',
        'verification',
    ];

    protected $hidden = [
        'password',
    ];

    protected function casts(): array
    {
        return [
            'offered_price_per_kg' => 'decimal:2',
            'requested_quantity_kg' => 'decimal:2',
            'estimated_transport_cost' => 'decimal:2',
            'applicable_discount_amount' => 'decimal:2',
            'other_selling_expenses' => 'decimal:2',
            'valid_until' => 'datetime',
        ];
    }

    protected function status(): Attribute
    {
        return Attribute::get(
            fn (?string $status): ?string => $status === self::PENDING && $this->valid_until?->lessThanOrEqualTo(now())
                ? 'expired'
                : $status,
        );
    }

    public function buyer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'buyer_id');
    }

    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return match ($user->activeRole()) {
            'admin' => $query,
            'buyer' => $query->where('buyer_id', $user->id),
            'farmer', 'manager', 'business_owner' => $this->sellerSide($query, $user),
            default => $query->whereRaw('1 = 0'),
        };
    }

    public function scopeForParticipant(Builder $query, User $user): Builder
    {
        if ($user->activeRole() === 'admin') {
            return $query;
        }

        return $query->where(fn (Builder $offer) => $offer->where('buyer_id', $user->id)
            ->orWhere(fn (Builder $seller) => $this->sellerSide($seller, $user, fulfillment: true, history: true)));
    }

    public function scopeForFulfillment(Builder $query, User $user): Builder
    {
        return match ($user->activeRole()) {
            'admin' => $query,
            'buyer' => $query->where(function (Builder $participant) use ($user) {
                $participant->where('buyer_id', $user->id);
                if ($user->sellerApplication?->status === 'revoked' && ! $user->hasActiveManagedBranch()) {
                    // Revoked legacy Sellers may still fulfill their own already-awarded branchless deals.
                    $participant->orWhere(fn (Builder $legacy) => $legacy->whereHas('deals')
                        ->whereHas('listing.stock.cycle', fn (Builder $cycle) => $cycle->withTrashed()
                            ->whereNull('branch_id')->whereNull('farm_planting_id')->where('farmer_id', $user->id)));
                }
            }),
            'farmer', 'manager', 'business_owner' => $this->sellerSide($query, $user, fulfillment: true),
            default => $query->whereRaw('1 = 0'),
        };
    }

    private function sellerSide(Builder $query, User $user, bool $fulfillment = false, bool $history = false): Builder
    {
        $branchIds = Branch::with(['owner', 'farmBusiness'])
            ->where(fn ($branches) => $branches->where('owner_id', $user->id)->orWhere('manager_id', $user->id))
            ->get()
            ->filter(fn (Branch $branch) => BranchAccess::canSell($user, $branch)
                || ($fulfillment && BranchAccess::canFulfill($user, $branch)))
            ->modelKeys();

        return $query->whereHas('listing', function (Builder $listing) use ($user, $branchIds, $history, $fulfillment) {
            $listing->where(function (Builder $sources) use ($user, $branchIds, $history, $fulfillment) {
                $sources->whereHas('stock.cycle', function (Builder $cycle) use ($user, $branchIds, $history, $fulfillment) {
                    $cycle->withTrashed()->where(function (Builder $scope) use ($user, $branchIds, $history, $fulfillment) {
                        $scope->whereIn('branch_id', $branchIds)
                            ->orWhere(fn (Builder $planting) => $planting->whereNull('branch_id')
                                ->whereHas('farmPlanting', fn (Builder $farm) => $farm->whereIn('branch_id', $branchIds)));
                        if ($history || ($fulfillment && $user->role === 'manager' && $user->sellerApplication?->status === 'revoked')
                            || $user->actingAsSeller() || ($user->activeRole() === 'farmer' && $user->isApproved())) {
                            $scope->orWhere(fn (Builder $legacy) => $legacy->whereNull('branch_id')
                                ->whereNull('farm_planting_id')->where('farmer_id', $user->id));
                        }
                    });
                })->orWhere(fn (Builder $stockless) => $stockless->whereNull('stock_id')
                    ->whereHas('yieldLog.planting', fn (Builder $planting) => $planting->whereIn('branch_id', $branchIds)));
            });
        });
    }

    public function scopePendingAt(Builder $query, \DateTimeInterface $time): Builder
    {
        return $query->where('status', self::PENDING)
            ->where(fn (Builder $offer) => $offer->whereNull('valid_until')->orWhere('valid_until', '>', $time));
    }

    public function listing(): BelongsTo
    {
        return $this->belongsTo(Listing::class, 'listing_id');
    }

    public function deals(): HasMany
    {
        return $this->hasMany(Deal::class, 'offer_id');
    }

    public function hideFinancialsFor(User $viewer): self
    {
        $this->listing?->hideFinancialsFor($viewer);

        return $this;
    }

    public function hideMatchmakerForBuyer(): self
    {
        unset($this->attributes['matchmaker']);
        unset($this->attributes['estimated_transport_cost']);
        unset($this->attributes['applicable_discount_amount']);
        unset($this->attributes['other_selling_expenses']);
        $this->makeHidden([
            'estimated_transport_cost',
            'applicable_discount_amount',
            'other_selling_expenses',
            'matchmaker',
        ]);

        return $this;
    }
}