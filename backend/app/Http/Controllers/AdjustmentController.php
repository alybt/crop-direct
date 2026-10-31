<?php

namespace App\Http\Controllers;

use App\Models\Adjustment;
use Illuminate\Http\Request;

class AdjustmentController extends Controller
{
    public function index() { return response()->json(Adjustment::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'deal_id' => 'required|exists:deals,id',
            'original_price' => 'nullable|numeric',
            'revised_price' => 'nullable|numeric',
            'reason' => 'nullable|string'
        ]);
        return response()->json(Adjustment::create($validated), 201);
    }
    public function show(Adjustment $adjustment) { return response()->json($adjustment); }
    public function update(Request $request, Adjustment $adjustment) { $adjustment->update($request->all()); return response()->json($adjustment); }
    public function destroy(Adjustment $adjustment) { $adjustment->delete(); return response()->json(null, 204); }
}

?>