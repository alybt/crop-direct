<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use App\Models\CycleProfitShare;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CycleProfitShareController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = CycleProfitShare::with('cycle');
        if ($sellerId = $request->attributes->get('seller_id')) {
            $query->whereHas('cycle', fn ($cycle) => $cycle->where('farmer_id', $sellerId));
        }

        if ($request->filled('cycle_id')) {
            $query->where('cycle_id', $request->cycle_id);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    /** Seed the interview-based 1 : 4 split when a cycle has no shares yet. */
    public function initialize(Cycle $cycle): JsonResponse
    {
        if ($cycle->profitShares()->exists()) {
            return response()->json($cycle->profitShares()->orderBy('id')->get());
        }

        $defaults = [
            [
                'stakeholder_role' => 'Tree owner',
                'share_count' => 1,
                'percentage' => 20.00,
                'description' => 'Owner of the tree. Absorbs the shortfall first if the season fails.',
            ],
            [
                'stakeholder_role' => 'Spray team + financier (combined)',
                'share_count' => 4,
                'percentage' => 80.00,
                'description' => 'Divided among booked shares. Sprayers on daily wages get no share.',
            ],
        ];

        foreach ($defaults as $share) {
            $cycle->profitShares()->create($share);
        }

        return response()->json($cycle->profitShares()->orderBy('id')->get(), 201);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'stakeholder_role' => 'required|string|max:150',
            'share_count' => 'nullable|integer|min:0',
            'percentage' => 'required|numeric|min:0|max:100',
            'description' => 'nullable|string',
        ]);

        $share = CycleProfitShare::create($validated);

        return response()->json($share->load('cycle'), 201);
    }

    public function show(CycleProfitShare $cycleProfitShare): JsonResponse
    {
        return response()->json($cycleProfitShare->load('cycle'));
    }

    public function update(Request $request, CycleProfitShare $cycleProfitShare): JsonResponse
    {
        $validated = $request->validate([
            'stakeholder_role' => 'sometimes|required|string|max:150',
            'share_count' => 'nullable|integer|min:0',
            'percentage' => 'sometimes|required|numeric|min:0|max:100',
            'description' => 'nullable|string',
        ]);

        $cycleProfitShare->update($validated);

        return response()->json($cycleProfitShare->load('cycle'));
    }

    public function destroy(CycleProfitShare $cycleProfitShare): JsonResponse
    {
        $cycleProfitShare->delete();

        return response()->json(null, 204);
    }
}
