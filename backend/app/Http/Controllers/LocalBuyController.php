<?php

namespace App\Http\Controllers;

use App\Models\LocalBuy;
use Illuminate\Http\Request;

class LocalBuyController extends Controller
{
    public function index() { return response()->json(LocalBuy::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'stock_id' => 'required|exists:stocks,id',
            'quantity' => 'nullable|numeric',
            'price_per_kg' => 'nullable|numeric'
        ]);
        return response()->json(LocalBuy::create($validated), 201);
    }
    public function show(LocalBuy $localBuy) { return response()->json($localBuy); }
    public function update(Request $request, LocalBuy $localBuy) { $localBuy->update($request->all()); return response()->json($localBuy); }
    public function destroy(LocalBuy $localBuy) { $localBuy->delete(); return response()->json(null, 204); }
}

?>