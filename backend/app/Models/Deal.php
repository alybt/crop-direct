<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Deal extends Model
{
    use HasFactory;

    protected $table = 'deals';

    public $timestamps = false;

    protected $fillable = [
        'offer_id',
        'agreed_price_per_kg',
        'agree_price_per_kg',
        'delivery_date',
        'status',
        'cancellation_reason',
        'return_reason',
        'due_date',
        'payment_terms',
        'collect_on_delivery',
    ];

    /** Overdue is derived so every API response carries the current flag. */
    protected $appends = ['is_overdue'];

    protected function casts(): array
    {
        return [
            'agreed_price_per_kg' => 'decimal:2',
            'agree_price_per_kg' => 'decimal:2',
            'delivery_date' => 'date',
            'due_date' => 'date',
            'collect_on_delivery' => 'boolean',
        ];
    }

    /**
     * A balance is overdue when a deal-wide or installment deadline has passed
     * and countable payments still fall short of the agreed lot value.
     */
    protected function isOverdue(): Attribute
    {
        return Attribute::get(function (): bool {
            if (in_array($this->status, ['completed', 'cancelled', 'returned'], true)) {
                return false;
            }

            $dealDeadlinePassed = $this->due_date && $this->due_date->lt(now()->startOfDay());
            $installmentDeadlinePassed = $this->installments()
                ->where('status', 'pending')
                ->whereNotNull('due_date')
                ->whereDate('due_date', '<', now()->toDateString())
                ->exists();

            if (! $dealDeadlinePassed && ! $installmentDeadlinePassed) {
                return false;
            }

            $price = (float) (
                $this->agreed_price_per_kg
                ?: $this->agree_price_per_kg
                ?: ($this->offer?->offered_price_per_kg ?? 0)
            );
            $quantity = (float) ($this->offer?->listing?->quantity_kg ?? 0);
            $gross = $price * $quantity;

            if ($gross <= 0) {
                return false;
            }

            return $this->countablePaidAmount() < $gross - 0.01;
        });
    }

    /** Money actually received; pending/failed checkouts do not count. */
    public function countablePaidAmount(): float
    {
        return (float) $this->payments()
            ->where(function ($query) {
                $query->whereNull('payment_status')
                    ->orWhereIn('payment_status', ['recorded', 'succeeded']);
            })
            ->sum('amount');
    }

    /** Gross lot value using the same price source as the payment flows. */
    public function grossValue(): float
    {
        $price = (float) (
            $this->agreed_price_per_kg
            ?: $this->agree_price_per_kg
            ?: ($this->offer?->offered_price_per_kg ?? 0)
        );

        return $price * (float) ($this->offer?->listing?->quantity_kg ?? 0);
    }

    /** A balance collected on delivery becomes due as soon as delivery is accepted. */
    public function activateDeliveryBalance(): void
    {
        if (! $this->collect_on_delivery) {
            return;
        }

        if (! $this->due_date) {
            $this->update(['due_date' => now()->toDateString()]);
        }

        $this->installments()
            ->where('status', 'pending')
            ->whereNull('due_date')
            ->update([
                'due_date' => now()->toDateString(),
                'updated_at' => now(),
            ]);
    }

    public function offer(): BelongsTo
    {
        return $this->belongsTo(Offer::class, 'offer_id');
    }

    public function adjustments(): HasMany
    {
        return $this->hasMany(Adjustment::class, 'deal_id');
    }

    public function dealInspections(): HasMany
    {
        return $this->hasMany(DealInspection::class, 'deal_id');
    }

    public function deliveries(): HasMany
    {
        return $this->hasMany(DealDelivery::class, 'deal_id')->orderBy('trip_number');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class, 'deal_id_local_id');
    }

    public function installments(): HasMany
    {
        return $this->hasMany(DealInstallment::class, 'deal_id')->orderBy('installment_number');
    }

    public function refund(): HasOne
    {
        return $this->hasOne(Refund::class, 'deal_id');
    }
}
