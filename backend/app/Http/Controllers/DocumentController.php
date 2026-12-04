<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Services\VerificationService;
use App\Support\Roles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class DocumentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Document::with('user');
        $actor = $request->user();

        if (Roles::isAssistant($actor->role)) {
            $query->whereHas('user', fn ($user) => $user->whereNotIn('role', Roles::PROTECTED));
        } elseif (! Roles::isAdmin($actor->role)) {
            $query->where('user_id', $actor->id);
        }

        if ($request->filled('user_id') && (Roles::isAdmin($actor->role) || Roles::isAssistant($actor->role))) {
            $query->where('user_id', $request->user_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->filled('document_category')) {
            $query->where('document_category', $request->document_category);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request, VerificationService $verification): JsonResponse
    {
        $actor = $request->user('sanctum');

        if (! $request->filled('user_id') && $actor) {
            $request->merge(['user_id' => $actor->id]);
        }

        $validated = $request->validate([
            'user_id' => ['required', 'exists:users,id'],
            'document_type' => ['required', 'string', 'max:100'],
            'document_category' => ['nullable', 'in:valid_id,backup_proof,business_paper,alternative_proof'],
            'notes' => ['nullable', 'string', 'max:255'],
            'file' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:5120'],
            'image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'status' => ['nullable', 'string', 'max:50'],
            'verified_at' => ['nullable', 'date'],
            'challenge_token' => ['nullable', 'string'],
        ], [
            'file.mimes' => 'Upload a JPG, PNG, WebP, or PDF file.',
            'file.max' => 'Each document must be 5 MB or smaller.',
            'image.image' => 'Upload a JPG, PNG, or WebP image.',
            'image.max' => 'Each document must be 5 MB or smaller.',
        ]);

        if (! Roles::isAdmin($actor?->role)) {
            $challenge = isset($validated['challenge_token'])
                ? $verification->getChallenge($validated['challenge_token'])
                : null;
            $signup = ($challenge['purpose'] ?? null) === 'register'
                && (int) ($challenge['user_id'] ?? 0) === (int) $validated['user_id'];

            abort_unless(($actor && $actor->id === (int) $validated['user_id']) || $signup, 403);
            $validated['status'] = 'pending';
            $validated['verified_at'] = null;
        }
        if ($request->hasFile('file')) {
            $file = $request->file('file');
            $userId = (int) $validated['user_id'];
            $storedPath = $file->store("private/documents/{$userId}", 'local');

            $validated['file_path'] = $storedPath;
            $validated['original_name'] = $file->getClientOriginalName();
            $validated['mime_type'] = $file->getClientMimeType();
            $validated['file_size'] = $file->getSize();
            $validated['uploaded_at'] = now();
        } else {
            $validated['uploaded_at'] = now();
        }

        unset($validated['challenge_token'], $validated['file'], $validated['image']);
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

        $response = response()->file($disk->path($path), [
            'Content-Type' => $disk->mimeType($path) ?: 'application/octet-stream',
            'X-Content-Type-Options' => 'nosniff',
        ]);
        $response->setPrivate();
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    public function show(Request $request, Document $document): JsonResponse
    {
        $this->authorizeDocumentAccess($request, $document);

        return response()->json($document->load('user'));
    }

    /**
     * Private file download/preview endpoint (Section 5.6 Privacy).
     * Accessible only to Admin, Admin Assistant (non-staff docs), or the document owner.
     */
    public function download(Request $request, Document $document): StreamedResponse
    {
        $this->authorizeDocumentAccess($request, $document);

        abort_unless(
            $document->file_path && Storage::disk('local')->exists($document->file_path),
            404,
            'Document file not found.',
        );

        /** @var \Illuminate\Filesystem\FilesystemAdapter $disk */
        $disk = Storage::disk('local');

        return $disk->response(
            $document->file_path,
            $document->original_name ?: basename($document->file_path),
        );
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
            'user_id' => ['sometimes', 'required', 'exists:users,id'],
            'document_type' => ['sometimes', 'required', 'string', 'max:100'],
            'document_category' => ['nullable', 'in:valid_id,backup_proof,business_paper,alternative_proof'],
            'notes' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'string', 'max:50'],
            'verified_at' => ['nullable', 'date'],
        ]);

        $document->update($validated);

        return response()->json($document->load('user'));
    }

    public function destroy(Request $request, Document $document): JsonResponse
    {
        $actor = $request->user();
        $isOwnerReplacingDraft = $actor
            && $document->user_id === $actor->id
            && in_array($actor->verification, ['unverified', 'rejected'], true)
            && $document->status !== 'approved';

        abort_unless(
            Roles::isAdmin($actor?->role) || $isOwnerReplacingDraft,
            403,
            'Only administrators can delete submitted documents.',
        );

        if ($document->file_path && Storage::disk('local')->exists($document->file_path)) {
            Storage::disk('local')->delete($document->file_path);
        }

        if ($document->document_path && Storage::disk('local')->exists($document->document_path)) {
            Storage::disk('local')->delete($document->document_path);
        }
        $document->delete();

        return response()->json(null, 204);
    }

    private function authorizeDocumentAccess(Request $request, Document $document): void
    {
        $actor = $request->user();
        $allowed = Roles::isAdmin($actor->role)
            || $document->user_id === $actor->id
            || (Roles::isAssistant($actor->role) && ! Roles::isProtected($document->user?->role));

        abort_unless($allowed, 404);
    }
}
