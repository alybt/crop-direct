<?php

namespace App\Http\Controllers;

use App\Models\Adjustment;
use App\Models\Deal;
use App\Models\DealInspection;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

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
            'status' => 'nullable|string|max:50',
            'cancellation_reason' => 'nullable|string|max:2000',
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
                'payments',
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
            'status' => 'nullable|string|max:50',
            'cancellation_reason' => 'nullable|string|max:2000',
        ]);

        $deal->update($validated);

        return response()->json($deal->load('offer'));
    }

    /**
     * Resolve a deal that is being cancelled or whose goods were not accepted.
     * The seller can instead lower the price, which keeps the deal alive and
     * records the decision in the adjustment history.
     */
    public function resolve(Request $request, Deal $deal): JsonResponse
    {
        $currentPrice = (float) ($deal->agreed_price_per_kg ?: $deal->agree_price_per_kg ?: 0);

        $validator = Validator::make($request->all(), [
            'action' => 'required|in:cancel,lower_price',
            'reason' => 'required|string|max:2000',
            'revised_price_per_kg' => 'required_if:action,lower_price|nullable|numeric|min:0.01',
            'record_inspection' => 'nullable|boolean',
            'arrival_date' => 'nullable|date',
            'inspection_status' => 'nullable|string|max:50',
            'accepted' => 'nullable|boolean',
        ]);

        $validator->after(function ($validator) use ($request, $currentPrice) {
            if (trim((string) $request->input('reason', '')) === '') {
                $validator->errors()->add('reason', 'Explain why the deal was cancelled or the goods were not accepted.');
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
        } else {
            $deal->update([
                'status' => 'cancelled',
                'cancellation_reason' => $reason,
            ]);
        }

        if (! empty($validated['record_inspection'])) {
            DealInspection::create([
                'deal_id' => $deal->id,
                'arrival_date' => $validated['arrival_date'] ?? null,
                'inspection_status' => $validated['inspection_status'] ?? 'failed',
                'accepted' => $validated['accepted'] ?? false,
                'status' => 'rejected',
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
                'message' => 'Cannot delete deal because inspections or adjustments reference it.',
                'error' => $e->getMessage()
            ], 409);
        }
    }
}
