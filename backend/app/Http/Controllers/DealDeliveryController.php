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
        ];
    }

    /** A deal's trips may cover the order, but never schedule more than it. */
    private function ensureCapacity(Deal $deal, float $quantity, ?int $exceptId = null): void
    {
        $order = (float) ($deal->offer?->listing?->quantity_kg ?? 0);
        if ($order <= 0) {
            return;
        }

        $query = $deal->deliveries();
        if ($exceptId) {
            $query->where('id', '!=', $exceptId);
        }

        $used = (float) $query->sum('quantity_kg');
        if ($used + $quantity <= $order + 0.01) {
            return;
        }

        $remaining = round(max(0, $order - $used), 2);
        throw ValidationException::withMessages([
            'quantity_kg' => ["Only {$remaining} kg can still be scheduled for this deal."],
        ]);
    }

    /**
     * Keep the deal status useful while trips move independently:
     * partial trips keep it in transit, full acceptance moves it to inspected.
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
        $accepted = (float) $resolved->where('accepted', true)->sum('quantity_kg');
        $order = (float) ($deal->offer?->listing?->quantity_kg ?? 0);
        $allResolved = $resolved->count() === $deliveries->count();
        $anyStarted = $deliveries->contains(
            fn (DealDelivery $delivery) => $delivery->status !== 'planned'
        );

        if ($allResolved && $accepted > 0 && ($order <= 0 || $accepted >= $order - 0.01)) {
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
