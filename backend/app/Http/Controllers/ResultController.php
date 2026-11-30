<?php

namespace App\Http\Controllers;

use App\Models\Result;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ResultController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Result::with('cycle');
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

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'total_revenue' => 'nullable|numeric|min:0',
            'total_transport_cost' => 'nullable|numeric|min:0',
            'final_net_profit' => 'nullable|numeric',
        ]);

        $result = Result::create($validated);

        return response()->json($result->load('cycle'), 201);
    }

    public function show(Result $result): JsonResponse
    {
        return response()->json($result->load('cycle'));
    }

    public function update(Request $request, Result $result): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'sometimes|required|exists:cycles,id',
            'total_revenue' => 'nullable|numeric|min:0',
            'total_transport_cost' => 'nullable|numeric|min:0',
            'final_net_profit' => 'nullable|numeric',
        ]);

        $result->update($validated);

        return response()->json($result->load('cycle'));
    }

    public function destroy(Result $result): JsonResponse
    {
        $result->delete();

        return response()->json(null, 204);
    }
}
