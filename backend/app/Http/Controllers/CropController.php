<?php

namespace App\Http\Controllers;

use App\Models\Crop;
use Illuminate\Http\Request;

class CropController extends Controller
{
    public function index() { return response()->json(Crop::all()); }
    public function store(Request $request) {
        $validated = $request->validate(['crop_name' => 'required|string|max:100']);
        return response()->json(Crop::create($validated), 201);
    }
    public function show(Crop $crop) { return response()->json($crop); }
    public function update(Request $request, Crop $crop) { $crop->update($request->all()); return response()->json($crop); }
    public function destroy(Crop $crop) { $crop->delete(); return response()->json(null, 204); }
}

?>