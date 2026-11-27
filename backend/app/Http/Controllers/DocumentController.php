<?php

namespace App\Http\Controllers;

use App\Models\Document;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DocumentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Document::with('user');
        if ($request->user()->activeRole() !== 'admin') {
            $query->where('user_id', $request->user()->id);
        }

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->user_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'user_id' => 'required|exists:users,id',
            'document_type' => 'required|string|max:100',
            'status' => 'nullable|string|max:50',
            'verified_at' => 'nullable|date',
        ]);

        if ($request->user()->activeRole() !== 'admin') {
            abort_unless((int) $validated['user_id'] === $request->user()->id, 403);
            $validated['status'] = 'pending';
            $validated['verified_at'] = null;
        }
        $document = Document::create($validated);

        return response()->json($document->load('user'), 201);
    }

    public function show(Request $request, Document $document): JsonResponse
    {
        abort_unless($request->user()->activeRole() === 'admin' || $document->user_id === $request->user()->id, 404);
        return response()->json($document->load('user'));
    }

    public function update(Request $request, Document $document): JsonResponse
    {
        abort_unless($request->user()->activeRole() === 'admin', 403);
        $validated = $request->validate([
            'user_id' => 'sometimes|required|exists:users,id',
            'document_type' => 'sometimes|required|string|max:100',
            'status' => 'nullable|string|max:50',
            'verified_at' => 'nullable|date',
        ]);

        $document->update($validated);

        return response()->json($document->load('user'));
    }

    public function destroy(Request $request, Document $document): JsonResponse
    {
        abort_unless($request->user()->activeRole() === 'admin' || $document->user_id === $request->user()->id, 404);
        $document->delete();

        return response()->json(null, 204);
    }
}
