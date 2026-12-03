<?php

namespace App\Http\Controllers;

use App\Models\DiscountVerification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DiscountVerificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $q = DiscountVerification::with(['user:id,first_name,middle_name,last_name,email', 'reviewer:id,first_name,middle_name,last_name,email']);
        if (! $this->isStaff($user)) {
            $q->where('user_id', $user->id);
        }
        if ($request->filled('status')) $q->where('status', $request->string('status'));
        if ($request->filled('user_id') && $this->isStaff($user)) $q->where('user_id', (int) $request->user_id);
        $q->orderByDesc('created_at');
        return $request->has('per_page') ? response()->json($q->paginate((int) $request->per_page)) : response()->json($q->get());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'discount_type' => ['required', 'string', 'max:100'],
            'reference_number' => ['nullable', 'string', 'max:255'],
            'document_path' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string'],
        ]);
        $data['user_id'] = $request->user()->id;
        $data['status'] = 'pending';
        $item = DiscountVerification::create($data);
        return response()->json($item->load('user:id,first_name,middle_name,last_name,email'), 201);
    }

    public function show(Request $request, DiscountVerification $discountVerification): JsonResponse
    {
        $user = $request->user();
        abort_unless($this->isStaff($user) || $discountVerification->user_id === $user->id, 403);
        return response()->json($discountVerification->load(['user:id,first_name,middle_name,last_name,email', 'reviewer:id,first_name,middle_name,last_name,email']));
    }

    public function review(Request $request, DiscountVerification $discountVerification): JsonResponse
    {
        $user = $request->user();
        abort_unless($this->isStaff($user), 403, 'Staff access required.');
        $data = $request->validate([
            'status' => ['required', 'in:approved,rejected'],
            'rejection_reason' => ['nullable', 'string'],
            'notes' => ['nullable', 'string'],
        ]);
        $discountVerification->update([
            'status' => $data['status'],
            'reviewed_by' => $user->id,
            'reviewed_at' => now(),
            'rejection_reason' => $data['status'] === 'rejected' ? ($data['rejection_reason'] ?? null) : null,
            'notes' => $data['notes'] ?? $discountVerification->notes,
        ]);
        return response()->json($discountVerification->fresh(['user:id,first_name,middle_name,last_name,email', 'reviewer:id,first_name,middle_name,last_name,email']));
    }

    public function destroy(Request $request, DiscountVerification $discountVerification): JsonResponse
    {
        $user = $request->user();
        abort_unless($this->isStaff($user) || $discountVerification->user_id === $user->id, 403);
        $discountVerification->delete();
        return response()->json(null, 204);
    }

    private function isStaff($user): bool
    {
        return $user && ($user->role === 'admin' || $user->role === 'assistant' || (method_exists($user, 'hasApprovedRole') && ($user->hasApprovedRole('admin') || $user->hasApprovedRole('assistant'))));
    }
}
