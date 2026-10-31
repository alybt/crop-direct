<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use App\Models\Expense;
use Illuminate\Http\Request;

class CycleController extends Controller
{
    public function index()
    {
        return response()->json(Cycle::with(['crop', 'farmer', 'calculator', 'result', 'stocks'])->paginate(15));
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'crop_id' => 'required|exists:crops,id',
            'farmer_id' => 'required|exists:users,id',
            'total_puhunan' => 'nullable|numeric',
            'status' => 'nullable|string|max:50',
            'target_profit' => 'nullable|numeric',
        ]);

        $cycle = Cycle::create($validated);
        return response()->json(['message' => 'Cycle created successfully', 'data' => $cycle], 201);
    }

    public function show(Cycle $cycle)
    {
        return response()->json($cycle->load(['crop', 'farmer', 'calculator', 'expenses', 'result', 'stocks']));
    }

    public function update(Request $request, Cycle $cycle)
    {
        $validated = $request->validate([
            'total_puhunan' => 'nullable|numeric',
            'status' => 'nullable|string|max:50',
            'target_profit' => 'nullable|numeric',
        ]);

        $cycle->update($validated);
        return response()->json(['message' => 'Cycle updated successfully', 'data' => $cycle]);
    }

    public function addExpense(Request $request, Cycle $cycle)
    {
        $validated = $request->validate([
            'category' => 'nullable|string|max:100',
            'worker_id' => 'nullable|exists:workers,id',
            'amount' => 'required|numeric',
            'expense_date' => 'nullable|date',
        ]);

        $expense = $cycle->expenses()->create($validated);
        return response()->json(['message' => 'Expense added', 'data' => $expense], 201);
    }

    public function destroy(Cycle $cycle)
    {
        $cycle->delete();
        return response()->json(['message' => 'Cycle deleted successfully']);
    }
}

?>