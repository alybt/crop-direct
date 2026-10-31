<?php

namespace App\Http\Controllers;

use App\Models\Document;
use Illuminate\Http\Request;

class DocumentController extends Controller
{
    public function index() { return response()->json(Document::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'user_id' => 'required|exists:users,id',
            'document_type' => 'required|string|max:100',
            'status' => 'nullable|string|max:50',
            'verified_at' => 'nullable|date'
        ]);
        return response()->json(Document::create($validated), 201);
    }
    public function show(Document $document) { return response()->json($document); }
    public function update(Request $request, Document $document) { $document->update($request->all()); return response()->json($document); }
    public function destroy(Document $document) { $document->delete(); return response()->json(null, 204); }
}

?>