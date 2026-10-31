<?php

namespace App\Http\Controllers;

use App\Models\Stock;
use Illuminate\Http\Request;

class StockController extends Controller
{
    public function index() { return response()->json(Stock::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'quantity_harvested_kg' => 'nullable|numeric',
            'quantity_remaining_kg' => 'nullable|numeric',
            'quality_grade' => 'nullable|string|max:50'
        ]);
        return response()->json(Stock::create($validated), 201);
    }
    public function show(Stock $stock) { return response()->json($stock); }
    public function update(Request $request, Stock $stock) { $stock->update($request->all()); return response()->json($stock); }
    public function destroy(Stock $stock) { $stock->delete(); return response()->json(null, 204); }
}

?>