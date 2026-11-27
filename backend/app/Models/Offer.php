<?php

namespace App\Models;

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
            'manager' => $user->actingAsSeller()
                ? $query->whereHas('listing.stock.cycle', fn (Builder $cycle) => $cycle->where('farmer_id', $user->id))
                : $query->whereRaw('1 = 0'),
            default => $query->whereRaw('1 = 0'),
        };
    }

    public function scopeForParticipant(Builder $query, User $user): Builder
    {
        if ($user->activeRole() === 'business_owner') {
            $managerIds = $user->ownedBranches()->whereNotNull('manager_id')->select('manager_id')->getQuery();

            return $query->whereHas('listing.stock.cycle', fn (Builder $cycle) => $cycle->withTrashed()->whereIn('farmer_id', $managerIds));
        }
        return $user->activeRole() === 'admin' ? $query : $query->where(fn (Builder $offer) => $offer
            ->where('buyer_id', $user->id)
            ->orWhereHas('listing.stock.cycle', fn (Builder $cycle) => $cycle->withTrashed()->where('farmer_id', $user->id)));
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
}
