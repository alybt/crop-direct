<?php

namespace App\Http\Controllers;

use App\Models\Listing;
use Illuminate\Http\Request;

class ListingController extends Controller
{
    public function index() { return response()->json(Listing::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'stock_id' => 'required|exists:stocks,id',
            'quantity_kg' => 'nullable|numeric',
            'asking_price_per_kg' => 'nullable|numeric',
            'is_transportation_avail' => 'nullable|boolean',
            'status' => 'nullable|string|max:50'
        ]);
        return response()->json(Listing::create($validated), 201);
    }
    public function show(Listing $listing) { return response()->json($listing); }
    public function update(Request $request, Listing $listing) { $listing->update($request->all()); return response()->json($listing); }
    public function destroy(Listing $listing) { $listing->delete(); return response()->json(null, 204); }
}

?>