<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CycleController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Cycle::with(['crop', 'farmer', 'calculator']);
        if ($sellerId = $request->attributes->get('seller_id')) {
            $query->where('farmer_id', $sellerId);
        }

        if ($request->filled('farmer_id')) {
            $query->where('farmer_id', $request->farmer_id);
        }

        if ($request->filled('crop_id')) {
            $query->where('crop_id', $request->crop_id);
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
            'crop_id' => 'required|exists:crops,id',
            'farmer_id' => 'required|exists:users,id',
            'tree_count' => 'nullable|integer|min:1',
            'total_puhunan' => 'nullable|numeric|min:0',
            'status' => 'nullable|string|max:50',
            'target_profit' => 'nullable|numeric|min:0',
            'date_from' => 'nullable|date',
            'date_to' => 'nullable|date|after_or_equal:date_from',
        ]);

        $cycle = Cycle::create($validated);

        return response()->json($cycle->load(['crop', 'farmer']), 201);
    }

    public function show(Cycle $cycle): JsonResponse
    {
        return response()->json(
            $cycle->load([
                'crop',
                'farmer',
                'calculator',
                'expenses.worker',
                'results',
                'stocks.listings',
                'stocks.localBuys'
            ])
        );
    }

    public function update(Request $request, Cycle $cycle): JsonResponse
    {
        if ($request->has('farmer_id') && (string) $request->input('farmer_id') !== (string) $cycle->farmer_id) {
            abort_unless($request->user('sanctum')?->role === 'admin', 403);
        }

        $validated = $request->validate([
            'crop_id' => 'sometimes|required|exists:crops,id',
            'farmer_id' => 'sometimes|required|exists:users,id',
            'tree_count' => 'nullable|integer|min:1',
            'total_puhunan' => 'nullable|numeric|min:0',
            'status' => 'nullable|string|max:50',
            'target_profit' => 'nullable|numeric|min:0',
            'date_from' => 'nullable|date',
            'date_to' => 'nullable|date|after_or_equal:date_from',
        ]);

        $cycle->update($validated);

        return response()->json($cycle->load(['crop', 'farmer']));
    }

    public function destroy(Cycle $cycle): JsonResponse
    {
        try {
            $cycle->delete();
            return response()->json(['message' => 'Cycle soft-deleted successfully.'], 200);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete cycle because dependent records exist.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    public function trashed(): JsonResponse
    {
        return response()->json(Cycle::onlyTrashed()->with(['crop', 'farmer'])->get());
    }

    public function restore(int $id): JsonResponse
    {
        $cycle = Cycle::onlyTrashed()->findOrFail($id);
        $cycle->restore();

        return response()->json(['message' => 'Cycle restored successfully.', 'cycle' => $cycle]);
    }

    public function forceDelete(int $id): JsonResponse
    {
        try {
            $cycle = Cycle::withTrashed()->findOrFail($id);
            $cycle->forceDelete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot permanently delete cycle because dependent records exist.',
                'error' => $e->getMessage()
            ], 409);
        }
    }
}
