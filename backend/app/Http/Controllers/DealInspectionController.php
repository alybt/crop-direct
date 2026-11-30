<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use App\Models\DealInspection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class DealInspectionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = DealInspection::with('deal');
        $query->whereHas('deal.offer', fn ($offer) => $offer->forParticipant($request->user()));

        if ($request->filled('deal_id')) {
            $query->where('deal_id', $request->deal_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->has('accepted')) {
            $query->where('accepted', $request->boolean('accepted'));
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'deal_id' => 'required|exists:deals,id',
            'arrival_date' => 'nullable|date',
            'inspection_status' => 'nullable|string|max:50',
            'accepted' => 'nullable|boolean',
            'status' => 'nullable|string|max:50',
            'reason' => 'nullable|string|max:2000',
            'damaged_kg' => 'nullable|numeric|min:0',
            'missing_kg' => 'nullable|numeric|min:0',
            'deduction_reason' => 'nullable|string|max:2000',
        ]);

        $this->ensureDeductionsFit($validated);

        $inspection = DealInspection::create($validated);

        return response()->json($inspection->load('deal'), 201);
    }

    public function show(DealInspection $dealInspection): JsonResponse
    {
        return response()->json($dealInspection->load('deal'));
    }

    public function update(Request $request, DealInspection $dealInspection): JsonResponse
    {
        $validated = $request->validate([
            'deal_id' => 'sometimes|required|exists:deals,id',
            'arrival_date' => 'nullable|date',
            'inspection_status' => 'nullable|string|max:50',
            'accepted' => 'nullable|boolean',
            'status' => 'nullable|string|max:50',
            'reason' => 'nullable|string|max:2000',
            'damaged_kg' => 'nullable|numeric|min:0',
            'missing_kg' => 'nullable|numeric|min:0',
            'deduction_reason' => 'nullable|string|max:2000',
        ]);

        $this->ensureDeductionsFit($validated, $dealInspection);

        $dealInspection->update($validated);

        return response()->json($dealInspection->load('deal'));
    }

    public function destroy(DealInspection $dealInspection): JsonResponse
    {
        $dealInspection->delete();

        return response()->json(null, 204);
    }

    /** Sira + kulang on a whole lot cannot exceed the ordered quantity. */
    private function ensureDeductionsFit(array $validated, ?DealInspection $inspection = null): void
    {
        $damaged = (float) ($validated['damaged_kg'] ?? $inspection?->damaged_kg ?? 0);
        $missing = (float) ($validated['missing_kg'] ?? $inspection?->missing_kg ?? 0);
        if ($damaged + $missing <= 0) {
            return;
        }

        $dealId = $validated['deal_id'] ?? $inspection?->deal_id;
        $deal = $dealId ? Deal::find($dealId) : null;
        $order = $deal?->orderQuantity() ?? 0;

        if ($order > 0 && $damaged + $missing > $order + 0.01) {
            throw ValidationException::withMessages([
                'damaged_kg' => ['Sira and kulang cannot exceed the ordered quantity.'],
            ]);
        }
    }
}
