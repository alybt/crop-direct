<?php

namespace App\Http\Controllers;

use App\Models\Result;
use Illuminate\Http\Request;

class ResultController extends Controller
{
    public function index() { return response()->json(Result::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'total_revenue' => 'nullable|numeric',
            'total_transport_cost' => 'nullable|numeric',
            'final_net_profit' => 'nullable|numeric'
        ]);
        return response()->json(Result::create($validated), 201);
    }
    public function show(Result $result) { return response()->json($result); }
    public function update(Request $request, Result $result) { $result->update($request->all()); return response()->json($result); }
    public function destroy(Result $result) { $result->delete(); return response()->json(null, 204); }
}

?>