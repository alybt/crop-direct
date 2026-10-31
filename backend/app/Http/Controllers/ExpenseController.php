<?php

namespace App\Http\Controllers;

use App\Models\Expense;
use Illuminate\Http\Request;

class ExpenseController extends Controller
{
    public function index() { return response()->json(Expense::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'category' => 'nullable|string|max:100',
            'worker_id' => 'nullable|exists:workers,id',
            'amount' => 'required|numeric',
            'expense_date' => 'nullable|date'
        ]);
        return response()->json(Expense::create($validated), 201);
    }
    public function show(Expense $expense) { return response()->json($expense); }
    public function update(Request $request, Expense $expense) { $expense->update($request->all()); return response()->json($expense); }
    public function destroy(Expense $expense) { $expense->delete(); return response()->json(null, 204); }
}

?>