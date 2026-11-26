<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Support\Roles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DocumentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Document::with('user');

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

        $document = Document::create($validated);

        return response()->json($document->load('user'), 201);
    }

    public function show(Document $document): JsonResponse
    {
        return response()->json($document->load('user'));
    }

    public function update(Request $request, Document $document): JsonResponse
    {
        /** @var \App\Models\User $actor */
        $actor = $request->user();
        abort_unless(Roles::isAdmin($actor->role) || Roles::isAssistant($actor->role), 403, 'Only staff can review documents.');

        if (Roles::isAssistant($actor->role)) {
            abort_if(Roles::isProtected($document->user?->role), 403, 'Assistants cannot review staff documents.');
            abort_if(
                array_diff(array_keys($request->all()), ['status', 'verified_at']),
                403,
                'Assistants can only change review status.',
            );
        }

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
        abort_unless(Roles::isAdmin($request->user()?->role), 403, 'Only administrators can delete documents.');

        $document->delete();

        return response()->json(null, 204);
    }
}
