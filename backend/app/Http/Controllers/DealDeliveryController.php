<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use App\Models\DealDelivery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class DealDeliveryController extends Controller
{
    private const STATUSES = 'in:planned,in_transit,arrived,inspected,returned';

    public function index(Request $request): JsonResponse
    {
        $query = DealDelivery::query()->with('deal');
        $query->whereHas('deal.offer', fn ($offer) => $offer->forParticipant($request->user()));

        if ($request->filled('deal_id')) {
            $query->where('deal_id', $request->deal_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        $query->orderBy('deal_id')->orderBy('trip_number');

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate($this->rules());

        $deal = Deal::findOrFail($validated['deal_id']);
        $this->ensureDeductionsFit($validated, null);
        $this->ensureReplacementBelongsToDeal($validated, $deal);
        $this->ensureCapacity($deal, (float) $validated['quantity_kg']);

        $validated['trip_number'] = $validated['trip_number'] ?? ((int) $deal->deliveries()->max('trip_number') + 1);
        $validated['status'] = $validated['status'] ?? 'planned';
        $this->applyDateDefaults($validated, null);

        $delivery = DealDelivery::create($validated);
        $this->syncDealStatus($deal);

        return response()->json($delivery->load('deal'), 201);
    }

    public function show(DealDelivery $dealDelivery): JsonResponse
    {
        return response()->json($dealDelivery->load('deal'));
    }

    public function update(Request $request, DealDelivery $dealDelivery): JsonResponse
    {
        $validated = $request->validate($this->rules(true));

        $previousDeal = $dealDelivery->deal;
        $targetDeal = array_key_exists('deal_id', $validated)
            ? Deal::findOrFail($validated['deal_id'])
            : $previousDeal;

        $this->ensureDeductionsFit($validated, $dealDelivery);
        $this->ensureReplacementBelongsToDeal($validated, $targetDeal, $dealDelivery->id);

        if (array_key_exists('quantity_kg', $validated) || $targetDeal->id !== $previousDeal->id) {
            $quantity = array_key_exists('quantity_kg', $validated)
                ? (float) $validated['quantity_kg']
                : (float) $dealDelivery->quantity_kg;
            $this->ensureCapacity($targetDeal, $quantity, $dealDelivery->id);
        }

        $this->applyDateDefaults($validated, $dealDelivery);

        $dealDelivery->update($validated);
        $this->syncDealStatus($previousDeal);
        if ($targetDeal->id !== $previousDeal->id) {
            $this->syncDealStatus($targetDeal->fresh());
        }

        return response()->json($dealDelivery->load('deal'));
    }

    public function destroy(DealDelivery $dealDelivery): JsonResponse
    {
        $deal = $dealDelivery->deal;
        $dealDelivery->delete();
        $this->syncDealStatus($deal);

        return response()->json(null, 204);
    }

    /** Fill the dates implied by a transit/arrival status when omitted. */
    private function applyDateDefaults(array &$validated, ?DealDelivery $delivery): void
    {
        $status = $validated['status'] ?? null;
        if (! $status) {
            return;
        }

        $hasDeparture = array_key_exists('departure_date', $validated)
            || (bool) $delivery?->departure_date;
        if (! $hasDeparture && in_array($status, ['in_transit', 'arrived', 'inspected', 'returned'], true)) {
            $validated['departure_date'] = now()->toDateString();
        }

        $hasArrival = array_key_exists('arrival_date', $validated)
            || (bool) $delivery?->arrival_date;
        if (! $hasArrival && in_array($status, ['arrived', 'inspected', 'returned'], true)) {
            $validated['arrival_date'] = now()->toDateString();
        }
    }

    /** Validation shared by create and update; `partial` makes fields optional. */
    private function rules(bool $partial = false): array
    {
        $prefix = fn (string $rule) => $partial ? "sometimes|{$rule}" : $rule;

        return [
            'deal_id' => $partial ? 'sometimes|required|exists:deals,id' : 'required|exists:deals,id',
            'trip_number' => $prefix('nullable|integer|min:1'),
            'quantity_kg' => $prefix('required|numeric|min:0.01'),
            'vehicle' => $prefix('nullable|string|max:100'),
            'driver' => $prefix('nullable|string|max:100'),
            'departure_date' => $prefix('nullable|date'),
            'arrival_date' => $prefix('nullable|date'),
            'status' => $prefix("nullable|".self::STATUSES),
            'inspection_status' => $prefix('nullable|string|max:50'),
            'accepted' => $prefix('nullable|boolean'),
            'reason' => $prefix('nullable|string|max:2000'),
            'notes' => $prefix('nullable|string|max:2000'),
            'damaged_kg' => $prefix('nullable|numeric|min:0'),
            'missing_kg' => $prefix('nullable|numeric|min:0'),
            'deduction_reason' => $prefix('nullable|string|max:2000'),
            'replaces_delivery_id' => $prefix('nullable|exists:deal_deliveries,id'),
        ];
    }

    /** Sira + kulang can never be more than the quantity that actually arrived. */
    private function ensureDeductionsFit(array $validated, ?DealDelivery $delivery): void
    {
        $quantity = array_key_exists('quantity_kg', $validated)
            ? (float) $validated['quantity_kg']
            : (float) ($delivery?->quantity_kg ?? 0);
        $damaged = array_key_exists('damaged_kg', $validated)
            ? (float) $validated['damaged_kg']
            : (float) ($delivery?->damaged_kg ?? 0);
        $missing = array_key_exists('missing_kg', $validated)
            ? (float) $validated['missing_kg']
            : (float) ($delivery?->missing_kg ?? 0);

        if ($damaged + $missing > $quantity + 0.01) {
            throw ValidationException::withMessages([
                'damaged_kg' => ['Sira and kulang cannot exceed the quantity of this trip.'],
            ]);
        }
    }

    private function ensureReplacementBelongsToDeal(array $validated, Deal $deal, ?int $exceptId = null): void
    {
        if (! array_key_exists('replaces_delivery_id', $validated) || ! $validated['replaces_delivery_id']) {
            return;
        }

        $replaced = DealDelivery::findOrFail($validated['replaces_delivery_id']);
        if ((int) $replaced->deal_id !== (int) $deal->id || (int) $replaced->id === $exceptId) {
            throw ValidationException::withMessages([
                'replaces_delivery_id' => ['The replacement must point to another trip in this deal.'],
            ]);
        }
    }

    /** Kilograms this trip still consumes from the ordered quantity. */
    private function contributionKg(DealDelivery $delivery): float
    {
        $status = strtolower((string) $delivery->status);
        if ($status === 'returned' || ($status === 'inspected' && $delivery->accepted === false)) {
            return 0.0;
        }

        return $delivery->billableKg();
    }

    /**
     * Trips may cover the order, but never schedule more than it. Deducted and
     * returned kilograms free up capacity for a replacement delivery.
     */
    private function ensureCapacity(Deal $deal, float $quantity, ?int $exceptId = null): void
    {
        $order = $deal->orderQuantity();
        if ($order <= 0) {
            return;
        }

        $query = $deal->deliveries();
        if ($exceptId) {
            $query->where('id', '!=', $exceptId);
        }

        $used = (float) $query->get()->sum(fn (DealDelivery $delivery) => $this->contributionKg($delivery));
        if ($used + $quantity <= $order + 0.01) {
            return;
        }

        $remaining = round(max(0, $order - $used), 2);
        throw ValidationException::withMessages([
            'quantity_kg' => ["Only {$remaining} kg can still be scheduled for this deal."],
        ]);
    }

    /**
     * Keep the deal status useful while trips move independently: partial trips
     * keep it in transit and a fully inspected, accepted lot moves to inspected
     * even when sira/kulang reduced the billable quantity.
     */
    private function syncDealStatus(Deal $deal): void
    {
        if (in_array($deal->status, ['completed', 'cancelled', 'returned'], true)) {
            return;
        }

        $deliveries = $deal->deliveries()->orderBy('trip_number')->get();
        if ($deliveries->isEmpty()) {
            return;
        }

        $resolved = $deliveries->filter(
            fn (DealDelivery $delivery) => in_array($delivery->status, ['inspected', 'returned'], true)
        );
        $hasAccepted = $resolved->contains(fn (DealDelivery $delivery) => $delivery->accepted === true);
        $allResolved = $resolved->count() === $deliveries->count();
        $anyStarted = $deliveries->contains(
            fn (DealDelivery $delivery) => $delivery->status !== 'planned'
        );

        if ($allResolved && $hasAccepted) {
            $status = 'inspected';
        } elseif ($allResolved) {
            $status = 'checking';
        } elseif ($anyStarted && in_array($deal->status, [
            'pending_downpayment',
            'buyer_confirmed',
            'locked',
            'discount_approved',
            'discount_rejected',
        ], true)) {
            $status = 'in_transit';
        } else {
            return;
        }

        if ($status !== $deal->status) {
            $deal->update(['status' => $status]);
        }

        if ($status === 'inspected') {
            $deal->activateDeliveryBalance();
        }
    }
}
