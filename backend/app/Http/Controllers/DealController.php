<?php

namespace App\Http\Controllers;

use App\Models\Adjustment;
use App\Models\Deal;
use App\Models\DealInspection;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use App\Services\InstallmentInterestService;

class DealController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Deal::with(['offer.buyer', 'offer.listing.stock.cycle.crop']);

        if ($request->filled('offer_id')) {
            $query->where('offer_id', $request->offer_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'offer_id' => 'required|exists:offers,id',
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

        if (isset($validated['agreed_price_per_kg']) && !isset($validated['agree_price_per_kg'])) {
            $validated['agree_price_per_kg'] = $validated['agreed_price_per_kg'];
        }

        $deal = Deal::create($validated);

        return response()->json($deal->load('offer'), 201);
    }

    public function show(Deal $deal): JsonResponse
    {
        return response()->json(
            $deal->load([
                'offer.buyer',
                'offer.listing.stock.cycle.crop',
                'adjustments',
                'dealInspections',
                'deliveries',
                'payments',
                'installments.payment',
                'refund'
            ])
        );
    }

    public function update(Request $request, Deal $deal): JsonResponse
    {
        $validated = $request->validate([
            'offer_id' => 'sometimes|required|exists:offers,id',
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

        $previousStatus = $deal->status;
        $deal->update($validated);

        if ($previousStatus !== 'inspected' && $deal->status === 'inspected') {
            $deal->activateDeliveryBalance();
        }

        return response()->json($deal->load('offer'));
    }

    /** Reconcile Interest rows after the installment plan changes. */
    public function syncInterest(Deal $deal, InstallmentInterestService $interest): JsonResponse
    {
        $interest->syncDeal($deal);

        return response()->json(
            $deal->load([
                'offer.buyer',
                'offer.listing.stock.cycle.crop',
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

        return response()->json($deal->load([
            'offer.buyer',
            'offer.listing.stock.cycle.crop',
            'adjustments',
            'dealInspections',
            'payments',
            'refund',
        ]));
    }

    public function destroy(Deal $deal): JsonResponse
    {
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
}
