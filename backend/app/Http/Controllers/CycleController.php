<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use Illuminate\Http\Request;

class CycleController extends Controller
{
    public function index() { return response()->json(Cycle::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'crop_id' => 'required|exists:crops,id',
            'farmer_id' => 'required|exists:users,id',
            'total_puhunan' => 'nullable|numeric',
            'status' => 'nullable|string|max:50',
            'target_profit' => 'nullable|numeric'
        ]);
        return response()->json(Cycle::create($validated), 201);
    }
    public function show(Cycle $cycle) { return response()->json($cycle); }
    public function update(Request $request, Cycle $cycle) { $cycle->update($request->all()); return response()->json($cycle); }
    public function destroy(Cycle $cycle) { $cycle->delete(); return response()->json(null, 204); }
}

?>