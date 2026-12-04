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

    protected $hidden = ['estimated_net_profit'];

    public function exposeListingFinancialsTo(?User $viewer): void
    {
        $listing = $this->offer?->listing;
        $listing?->exposePuhunanTo($viewer);
        if ($listing?->visibleToSeller($viewer)) {
            $this->makeVisible('estimated_net_profit');
        }
    }

    protected $fillable = [
        'offer_id',
        'awarded_quantity_kg',
        'released_quantity_kg',
        'estimated_net_profit',
        'agreed_price_per_kg',
        'agree_price_per_kg',
        'delivery_date',
        'status',
        'cancellation_reason',
        'return_reason',
        'due_date',
        'payment_terms',
        'installment_start_date',
        'installment_months',
        'interest_rate',
        'collect_on_delivery',
    ];

    /** Derived values are appended so every consumer sees the same bill. */
    protected $appends = ['is_overdue', 'billable_kg', 'deducted_kg', 'bill_total'];

    protected function casts(): array
    {
        return [
            'awarded_quantity_kg' => 'decimal:2',
            'released_quantity_kg' => 'decimal:2',
            'estimated_net_profit' => 'decimal:2',
            'agreed_price_per_kg' => 'decimal:2',
            'agree_price_per_kg' => 'decimal:2',
            'delivery_date' => 'date',
            'due_date' => 'date',
            'installment_start_date' => 'date',
            'installment_months' => 'integer',
            'interest_rate' => 'decimal:2',
            'collect_on_delivery' => 'boolean',
        ];
    }

    /**
     * A balance is overdue when a deal-wide or installment deadline has passed
     * and countable payments still fall short of the agreed billable value.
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

            if ($this->bill_total <= 0) {
                return false;
            }

            return $this->countablePaidAmount() < $this->bill_total - 0.01;
        });
    }

    /** Ordered kilograms before any inspection shortfall. */
    public function orderQuantity(): float
    {
        return (float) (
            $this->awarded_quantity_kg
            ?? $this->offer?->requested_quantity_kg
            ?? $this->offer?->listing?->quantity_kg
            ?? 0
        );
    }

    /** Agreed price per kilo, using the same fallback as the payment flows. */
    public function agreedPrice(): float
    {
        return (float) (
            $this->agreed_price_per_kg
            ?: $this->agree_price_per_kg
            ?: ($this->offer?->offered_price_per_kg ?? 0)
        );
    }

    /**
     * Kilograms eligible for billing. Split trips contribute their received
     * quantity minus sira/kulang; rejected and returned trips contribute zero
     * so a replacement trip can cover the shortfall. Whole-lot deals use the
     * latest accepted inspection instead.
     */
    protected function billableKg(): Attribute
    {
        return Attribute::get(function (): float {
            $order = $this->orderQuantity();
            if ($order <= 0) {
                return 0.0;
            }

            $deliveries = $this->deliveries()->get();
            if ($deliveries->isEmpty()) {
                $inspection = $this->dealInspections()
                    ->where('accepted', true)
                    ->orderByDesc('id')
                    ->first();

                if (! $inspection) {
                    return $order;
                }

                return round(max(0, $order - $inspection->deductedKg()), 2);
            }

            $billable = 0.0;
            foreach ($deliveries as $delivery) {
                $status = strtolower((string) $delivery->status);
                if ($status === 'returned' || ($status === 'inspected' && $delivery->accepted === false)) {
                    continue;
                }

                $billable += $delivery->billableKg();
            }

            return round(min($order, $billable), 2);
        });
    }

    /** Total sira + kulang deducted from this deal's billable quantity. */
    protected function deductedKg(): Attribute
    {
        return Attribute::get(function (): float {
            $deliveries = $this->deliveries()->get();
            if ($deliveries->isNotEmpty()) {
                return round($deliveries->sum(fn (DealDelivery $delivery) => $delivery->deductedKg()), 2);
            }

            $inspection = $this->dealInspections()
                ->where('accepted', true)
                ->orderByDesc('id')
                ->first();

            return $inspection ? $inspection->deductedKg() : 0.0;
        });
    }

    /** The bill is always recomputed from the billable kilograms. */
    protected function billTotal(): Attribute
    {
        return Attribute::get(function (): float {
            return round($this->agreedPrice() * $this->billable_kg, 2);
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
            ->where(function ($query) {
                $query->whereNull('payment_type')
                    ->orWhereRaw('LOWER(payment_type) <> ?', ['interest']);
            })
            ->sum('amount');
    }

    public function readyForCompletion(): bool
    {
        if ($this->status !== 'inspected' || $this->orderQuantity() <= 0) {
            return false;
        }

        $deliveries = $this->deliveries()->get();
        if ($deliveries->isNotEmpty()) {
            if ($deliveries->contains(fn (DealDelivery $trip) => ! in_array($trip->status, ['inspected', 'returned'], true))) {
                return false;
            }

            $acceptedQuantity = $deliveries->filter(fn (DealDelivery $trip) => $trip->status === 'inspected' && $trip->accepted === true)
                ->sum('quantity_kg');
            if (round((float) $acceptedQuantity, 2) < round($this->orderQuantity(), 2)) {
                return false;
            }
        } elseif (! $this->dealInspections()->latest('id')->first()?->accepted) {
            return false;
        }

        $transport = $this->adjustments()->get()
            ->filter(fn (Adjustment $adjustment) => str_starts_with(strtolower(trim((string) $adjustment->reason)), '[transport]'))
            ->sum('revised_price');
        $interest = $this->payments()->whereRaw('LOWER(payment_type) = ?', ['interest'])->sum('amount');

        return round($this->countablePaidAmount(), 2) >= round($this->grossValue() + $transport + $interest, 2);
    }

    /** Gross bill after inspection deductions, using the price source as payment flows. */
    public function grossValue(): float
    {
        return $this->bill_total;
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
