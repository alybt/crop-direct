<?php

namespace App\Http\Controllers;

use App\Models\DealInspection;
use Illuminate\Http\Request;

class DealInspectionController extends Controller
{
    public function index() { return response()->json(DealInspection::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'deal_id' => 'required|exists:deals,id',
            'arrival_date' => 'nullable|date',
            'inspection_status' => 'nullable|string|max:50',
            'accepted' => 'nullable|boolean',
            'status' => 'nullable|string|max:50'
        ]);
        return response()->json(DealInspection::create($validated), 201);
    }
    public function show(DealInspection $dealInspection) { return response()->json($dealInspection); }
    public function update(Request $request, DealInspection $dealInspection) { $dealInspection->update($request->all()); return response()->json($dealInspection); }
    public function destroy(DealInspection $dealInspection) { $dealInspection->delete(); return response()->json(null, 204); }
}

?>