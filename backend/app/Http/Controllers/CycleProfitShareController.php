<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use App\Models\CycleProfitShare;
use App\Models\CycleProfitShareEdit;
use Illuminate\Support\Facades\DB;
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

    public function editHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'cycle_ids' => 'required|array|min:1',
            'cycle_ids.*' => 'required|integer|distinct',
        ]);

        $history = CycleProfitShareEdit::with([
            'editor:id,first_name,middle_name,last_name,email',
        ])
            ->whereIn('cycle_id', $validated['cycle_ids'])
            ->orderByDesc('created_at')
            ->get();

        return response()->json($history);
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

        $fields = ['stakeholder_role', 'share_count', 'percentage', 'description'];
        $oldValues = $cycleProfitShare->only($fields);
        $cycleProfitShare->fill($validated);

        if ($cycleProfitShare->isDirty()) {
            $newValues = $cycleProfitShare->only($fields);
            DB::transaction(function () use ($cycleProfitShare, $request, $oldValues, $newValues): void {
                $cycleProfitShare->save();
                CycleProfitShareEdit::create([
                    'cycle_profit_share_id' => $cycleProfitShare->id,
                    'cycle_id' => $cycleProfitShare->cycle_id,
                    'edited_by' => $request->user()->id,
                    'old_values' => $oldValues,
                    'new_values' => $newValues,
                ]);
            });
        }

        return response()->json($cycleProfitShare->refresh()->load('cycle'));
    }

    public function destroy(Request $request, CycleProfitShare $cycleProfitShare): JsonResponse
    {
        $oldValues = $cycleProfitShare->only([
            'stakeholder_role',
            'share_count',
            'percentage',
            'description',
        ]);

        DB::transaction(function () use ($request, $cycleProfitShare, $oldValues): void {
            CycleProfitShareEdit::create([
                'cycle_profit_share_id' => $cycleProfitShare->id,
                'cycle_id' => $cycleProfitShare->cycle_id,
                'edited_by' => $request->user()->id,
                'old_values' => $oldValues,
                'new_values' => ['deleted' => true],
            ]);
            $cycleProfitShare->delete();
        });

        return response()->json(null, 204);
    }
}
