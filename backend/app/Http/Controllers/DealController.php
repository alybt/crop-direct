<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use Illuminate\Http\Request;

class DealController extends Controller
{
    public function index() { return response()->json(Deal::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'offer_id' => 'required|exists:offers,id',
            'agreed_price_per_kg' => 'nullable|numeric',
            'agree_price_per_kg' => 'nullable|numeric',
            'delivery_date' => 'nullable|date',
            'status' => 'nullable|string|max:50'
        ]);
        return response()->json(Deal::create($validated), 201);
    }
    public function show(Deal $deal) { return response()->json($deal); }
    public function update(Request $request, Deal $deal) { $deal->update($request->all()); return response()->json($deal); }
    public function destroy(Deal $deal) { $deal->delete(); return response()->json(null, 204); }
}

?>