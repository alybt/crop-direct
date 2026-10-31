<?php

namespace App\Http\Controllers;

use App\Models\Offer;
use Illuminate\Http\Request;

class OfferController extends Controller
{
    public function index() { return response()->json(Offer::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'buyer_id' => 'required|exists:users,id',
            'listing_id' => 'required|exists:listings,id',
            'offered_price_per_kg' => 'nullable|numeric',
            'valid_until' => 'nullable|date',
            'password' => 'nullable|string|max:255',
            'role' => 'nullable|in:admin,manager,buyer',
            'status' => 'nullable|string|max:50',
            'verification' => 'nullable|string|max:50'
        ]);
        return response()->json(Offer::create($validated), 201);
    }
    public function show(Offer $offer) { return response()->json($offer); }
    public function update(Request $request, Offer $offer) { $offer->update($request->all()); return response()->json($offer); }
    public function destroy(Offer $offer) { $offer->delete(); return response()->json(null, 204); }
}

?>