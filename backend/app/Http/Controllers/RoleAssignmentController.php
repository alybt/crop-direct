<?php

namespace App\Http\Controllers;

use App\Models\FarmBusiness;
use App\Models\Role;
use App\Models\RoleUser;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class RoleAssignmentController extends Controller
{
    public function myRoles(Request $request)
    {
        $assignments = RoleUser::with(['role:id,name', 'business:id,business_name,referral_code'])
            ->where('user_id', $request->user()->id)
            ->latest()
            ->get();

        return response()->json(['data' => $assignments]);
    }

    public function applyBusinessOwner(Request $request)
    {
        $validated = $request->validate([
            'business_name' => ['required', 'string', 'max:255'],
            'municipality' => ['nullable', 'string', 'max:255'],
            'province' => ['nullable', 'string', 'max:255'],
        ]);

        $user = $request->user();
        $role = Role::firstOrCreate(['name' => 'business_owner']);

        $existing = RoleUser::where('user_id', $user->id)
            ->where('role_id', $role->id)
            ->whereIn('status', ['pending', 'approved'])
            ->first();

        if ($existing) {
            return response()->json(['message' => 'Business owner application already exists.', 'data' => $existing], 422);
        }

        $assignment = DB::transaction(function () use ($user, $role, $validated) {
            $business = FarmBusiness::create([
                'owner_user_id' => $user->id,
                'business_name' => $validated['business_name'],
                'municipality' => $validated['municipality'] ?? null,
                'province' => $validated['province'] ?? null,
            ]);

            return RoleUser::create([
                'user_id' => $user->id,
                'role_id' => $role->id,
                'status' => 'pending',
                'business_id' => $business->id,
            ]);
        });

        return response()->json(['message' => 'Business owner application submitted.', 'data' => $assignment->load('role', 'business')], 201);
    }

    public function index(Request $request)
    {
        $this->authorizeAdmin($request);
        $status = $request->query('status');
        $query = RoleUser::with(['user:id,first_name,middle_name,last_name,email,role', 'role:id,name', 'business:id,business_name,referral_code,owner_user_id'])
            ->whereHas('role', fn ($role) => $role->where('name', 'business_owner'))
            ->latest();
        if ($status) {
            $query->where('status', $status);
        }
        return response()->json(['data' => $query->get()]);
    }

    public function review(Request $request, RoleUser $roleUser)
    {
        $this->authorizeAdmin($request);
        abort_unless($roleUser->role?->name === 'business_owner', 404);
        $validated = $request->validate([
            'status' => ['required', Rule::in(['approved', 'rejected'])],
            'rejection_reason' => ['nullable', 'string', 'max:1000'],
        ]);

        $roleUser->update([
            'status' => $validated['status'],
            'rejection_reason' => $validated['status'] === 'rejected' ? ($validated['rejection_reason'] ?? null) : null,
            'reviewed_at' => now(),
            'reviewed_by' => $request->user()->id,
        ]);

        // Keep legacy user.role in sync for approved primary business roles.
        if ($validated['status'] === 'approved') {
            $roleName = $roleUser->role()->value('name');
            if ($roleName === 'business_owner') {
                $roleUser->user()->update(['role' => $roleName, 'verification' => 'verified']);
            }
        }

        return response()->json(['message' => 'Role assignment reviewed.', 'data' => $roleUser->fresh()->load('role', 'business', 'user')]);
    }

    private function authorizeAdmin(Request $request): void
    {
        $user = $request->user();
        $isAdmin = $user?->role === 'admin';
        abort_unless($isAdmin, 403, 'Admin access required.');
    }
}
