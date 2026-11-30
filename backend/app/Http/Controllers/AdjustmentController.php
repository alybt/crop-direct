<?php

namespace App\Http\Controllers;

use App\Models\Adjustment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdjustmentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Adjustment::with('deal');
        $query->whereHas('deal.offer', fn ($offer) => $offer->forParticipant($request->user()));

        if ($request->filled('deal_id')) {
            $query->where('deal_id', $request->deal_id);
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
            'original_price' => 'nullable|numeric|min:0',
            'revised_price' => 'nullable|numeric|min:0',
            'reason' => 'nullable|string',
        ]);

        $adjustment = Adjustment::create($validated);

        return response()->json($adjustment->load('deal'), 201);
    }

    public function show(Adjustment $adjustment): JsonResponse
    {
        return response()->json($adjustment->load('deal'));
    }

    public function update(Request $request, Adjustment $adjustment): JsonResponse
    {
        $validated = $request->validate([
            'deal_id' => 'sometimes|required|exists:deals,id',
            'original_price' => 'nullable|numeric|min:0',
            'revised_price' => 'nullable|numeric|min:0',
            'reason' => 'nullable|string',
        ]);

        $adjustment->update($validated);

        return response()->json($adjustment->load('deal'));
    }

    public function destroy(Adjustment $adjustment): JsonResponse
    {
        $adjustment->delete();

        return response()->json(null, 204);
    }
}
