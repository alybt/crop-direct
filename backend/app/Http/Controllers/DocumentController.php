<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Services\VerificationService;
use App\Support\Roles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class DocumentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Document::with('user');
        $actor = $request->user();
        if (Roles::isAssistant($actor->role)) {
            $query->whereHas('user', fn ($user) => $user->whereNotIn('role', Roles::PROTECTED));
        } elseif (!Roles::isAdmin($actor->role)) {
            $query->where('user_id', $actor->id);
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

    public function store(Request $request, VerificationService $verification): JsonResponse
    {
        $validated = $request->validate([
            'user_id' => 'required|exists:users,id',
            'document_type' => 'required|string|max:100',
            'status' => 'nullable|string|max:50',
            'verified_at' => 'nullable|date',
            'challenge_token' => 'nullable|string',
            'image' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:5120',
        ]);

        $actor = $request->user('sanctum');
        if (!Roles::isAdmin($actor?->role)) {
            $challenge = isset($validated['challenge_token']) ? $verification->getChallenge($validated['challenge_token']) : null;
            $signup = ($challenge['purpose'] ?? null) === 'register'
                && (int) ($challenge['user_id'] ?? 0) === (int) $validated['user_id'];
            abort_unless(($actor && $actor->id === (int) $validated['user_id']) || $signup, 403);
            $validated['status'] = 'pending';
            $validated['verified_at'] = null;
        }
        unset($validated['challenge_token']);
        unset($validated['image']);
        if ($request->hasFile('image')) {
            $path = $request->file('image')->store(
                'verification-documents/'.$validated['user_id'],
                'local',
            );
            abort_unless(is_string($path), 500, 'The verification image could not be stored.');
            $validated['document_path'] = $path;
        }
        $document = Document::create($validated);

        return response()->json($document->load('user'), 201);
    }

    public function image(Request $request, Document $document): BinaryFileResponse
    {
        $actor = $request->user();
        $canView = $actor && (
            Roles::isAdmin($actor->role)
            || $document->user_id === $actor->id
            || (Roles::isAssistant($actor->role) && ! Roles::isProtected($document->user?->role))
        );
        abort_unless($canView, 404);

        $disk = Storage::disk('local');
        $path = $document->document_path;
        abort_unless($path && $disk->exists($path), 404);

        return response()->file($disk->path($path), [
            'Content-Type' => $disk->mimeType($path) ?: 'application/octet-stream',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function show(Request $request, Document $document): JsonResponse
    {
        $actor = $request->user();
        abort_unless(Roles::isAdmin($actor->role) || $document->user_id === $actor->id
            || (Roles::isAssistant($actor->role) && !Roles::isProtected($document->user?->role)), 404);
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

        if ($document->document_path) {
            Storage::disk('local')->delete($document->document_path);
        }
        $document->delete();

        return response()->json(null, 204);
    }
}
