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
            $business = $user->company;
            if (! $business || ($business->owner_user_id && (int) $business->owner_user_id !== (int) $user->id)) {
                $business = FarmBusiness::create([
                    'owner_user_id' => null,
                    'business_name' => $validated['business_name'],
                    'municipality' => $validated['municipality'] ?? null,
                    'province' => $validated['province'] ?? null,
                ]);
                $user->company()->associate($business);
                $user->save();
            } else {
                $business->update([
                    'business_name' => $validated['business_name'],
                    'municipality' => $validated['municipality'] ?? $business->municipality,
                    'province' => $validated['province'] ?? $business->province,
                ]);
            }

            return RoleUser::create([
                'user_id' => $user->id,
                'role_id' => $role->id,
                'status' => 'pending',
                'business_id' => $business->id,
            ]);
        });

        return response()->json(['message' => 'Business owner application submitted.', 'data' => $assignment->load('role', 'business')], 201);
    }

    public function applyManager(Request $request)
    {
        $validated = $request->validate([
            'referral_code' => ['required', 'string', 'max:32'],
        ]);

        $user = $request->user();
        $business = FarmBusiness::where('referral_code', $validated['referral_code'])->first();
        if (!$business) {
            return response()->json(['message' => 'Invalid referral code.'], 422);
        }

        $role = Role::firstOrCreate(['name' => 'manager']);

        $existing = RoleUser::where('user_id', $user->id)
            ->where('role_id', $role->id)
            ->where('business_id', $business->id)
            ->whereIn('status', ['pending', 'approved'])
            ->first();

        if ($existing) {
            return response()->json(['message' => 'Manager application already exists for this business.', 'data' => $existing], 422);
        }

        $assignment = RoleUser::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'status' => 'pending',
            'business_id' => $business->id,
            'referral_code_used' => $validated['referral_code'],
        ]);

        return response()->json(['message' => 'Manager application submitted.', 'data' => $assignment->load('role', 'business')], 201);
    }

    public function index(Request $request)
    {
        $this->authorizeAdmin($request);
        $status = $request->query('status');
        $query = RoleUser::with(['user:id,first_name,middle_name,last_name,email,role', 'role:id,name', 'business:id,business_name,referral_code,owner_user_id'])
            ->latest();
        if ($status) {
            $query->where('status', $status);
        }
        return response()->json(['data' => $query->get()]);
    }

    public function review(Request $request, RoleUser $roleUser)
    {
        $this->authorizeAdmin($request);
        $validated = $request->validate([
            'status' => ['required', Rule::in(['approved', 'rejected'])],
            'rejection_reason' => ['nullable', 'string', 'max:1000'],
        ]);

        $roleUser = DB::transaction(function () use ($roleUser, $validated, $request) {
            $roleUser = RoleUser::lockForUpdate()->findOrFail($roleUser->id);
            $roleName = $validated['status'] === 'approved' ? $roleUser->role()->value('name') : null;
            $business = null;
            if ($roleName === 'business_owner' && $roleUser->business_id) {
                $business = FarmBusiness::lockForUpdate()->findOrFail($roleUser->business_id);
                abort_if(
                    $business->owner_user_id && (int) $business->owner_user_id !== (int) $roleUser->user_id,
                    409,
                    'This company already has a different owner.',
                );
            }

            $roleUser->update([
                'status' => $validated['status'],
                'rejection_reason' => $validated['status'] === 'rejected' ? ($validated['rejection_reason'] ?? null) : null,
                'reviewed_at' => now(),
                'reviewed_by' => $request->user()->id,
            ]);

            if (in_array($roleName, ['business_owner', 'manager', 'buyer', 'admin'], true)) {
                $roleUser->user()->update([
                    'role' => $roleName,
                    ...($roleName === 'manager' || $roleName === 'business_owner'
                        ? ['company_id' => $roleUser->business_id]
                        : []),
                ]);
                if ($business) {
                    $business->update(['owner_user_id' => $roleUser->user_id]);
                }
            }

            return $roleUser->fresh()->load('role', 'business', 'user');
        });

        return response()->json(['message' => 'Role assignment reviewed.', 'data' => $roleUser]);
    }

    private function authorizeAdmin(Request $request): void
    {
        $user = $request->user();
        $isAdmin = $user && ($user->role === 'admin' || $user->hasApprovedRole('admin'));
        abort_unless($isAdmin, 403, 'Admin access required.');
    }
}
