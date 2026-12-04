<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Role;
use App\Models\RoleUser;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ManagerOnboardingController extends Controller
{
    public function discover(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'search' => 'required_without:code|string|min:2|max:100',
            'code' => 'required_without:search|string|max:32',
        ]);

        $branches = Branch::query()
            ->whereNull('manager_id')
            ->whereHas('owner', fn ($owner) => $owner->where('role', 'business_owner')->where('verification', 'verified'))
            ->whereHas('farmBusiness', function ($business) use ($filters) {
                if (isset($filters['code'])) {
                    $business->where('referral_code', $filters['code']);
                } else {
                    $business->where('business_name', 'like', '%'.$filters['search'].'%');
                }
            })
            ->with('farmBusiness:id,business_name,municipality,province')
            ->orderBy('id')
            ->limit(20)
            ->get(['id', 'name', 'farm_business_id']);

        return response()->json(['data' => $branches]);
    }

    public function apply(Request $request): JsonResponse
    {
        $id = $request->validate(['branch_id' => 'required|integer'])['branch_id'];

        $application = DB::transaction(function () use ($request, $id) {
            $candidate = User::query()->lockForUpdate()->findOrFail($request->user()->id);
            $branch = Branch::query()->lockForUpdate()->findOrFail($id);
            $this->checkEligibility($candidate, $branch);
            abort_unless((int) $branch->farmBusiness?->owner_user_id === (int) $branch->owner_id, 409, 'This branch has no verified business relationship.');
            abort_unless($branch->owner?->role === 'business_owner' && $branch->owner?->verification === 'verified', 409, 'This business is unavailable.');

            $role = Role::firstOrCreate(['name' => 'manager']);
            $history = RoleUser::query()->where('user_id', $candidate->id)
                ->where('role_id', $role->id)->where('business_id', $branch->farm_business_id);
            abort_if((clone $history)->where('status', 'rejected')->where('reviewed_at', '>', now()->subDays(7))->exists(),
                409, 'You can reapply to this business seven days after rejection.');
            abort_if((clone $history)->where('branch_id', $branch->id)->where('status', 'pending')->exists(),
                409, 'You already have a pending application for this branch.');

            $application = $candidate->roleAssignments()->make([
                'role_id' => $role->id,
                'business_id' => $branch->farm_business_id,
                'status' => 'pending',
            ]);
            $application->forceFill(['branch_id' => $branch->id, 'pending_manager' => 1])->save();

            return $application;
        }, 3);

        return response()->json(['data' => $application->load('role', 'business')], 201);
    }

    public function applications(Request $request, Branch $branch): JsonResponse
    {
        $this->requireOwner($request->user(), $branch);

        return response()->json(['data' => RoleUser::query()->where('branch_id', $branch->id)
            ->whereHas('role', fn ($role) => $role->where('name', 'manager'))
            ->with(['user:id,first_name,middle_name,last_name', 'role'])
            ->latest('id')->get()]);
    }

    public function review(Request $request, Branch $branch, RoleUser $application): JsonResponse
    {
        $decision = $request->validate([
            'status' => ['required', Rule::in(['approved', 'rejected'])],
            'rejection_reason' => 'nullable|string|max:1000',
        ]);

        $result = DB::transaction(function () use ($request, $branch, $application, $decision) {
            $this->requireOwner($request->user(), $branch);
            abort_unless((int) $application->branch_id === $branch->id && $application->role?->name === 'manager', 404);
            $candidate = User::query()->lockForUpdate()->findOrFail($application->user_id);
            $branch = Branch::query()->lockForUpdate()->findOrFail($branch->id);
            $this->requireOwner($request->user(), $branch);
            $application = RoleUser::query()->lockForUpdate()->findOrFail($application->id);
            abort_unless($application->status === 'pending', 409, 'This application has already been reviewed.');

            if ($decision['status'] === 'approved') {
                $this->assign($branch, $candidate, $request->user());
            }

            $application->forceFill([
                'status' => $decision['status'],
                'rejection_reason' => $decision['status'] === 'rejected' ? ($decision['rejection_reason'] ?? null) : null,
                'reviewed_at' => now(),
                'reviewed_by' => $request->user()->id,
                'pending_manager' => null,
            ])->save();

            return $application;
        }, 3);

        return response()->json(['data' => $result]);
    }

    public function invite(Request $request, Branch $branch): JsonResponse
    {
        $email = $request->validate(['email' => 'required|email|max:255'])['email'];
        $token = bin2hex(random_bytes(32));
        $expires = now()->addDays(7);

        $id = DB::transaction(function () use ($request, $branch, $email, $token, $expires) {
            $branch = Branch::query()->lockForUpdate()->findOrFail($branch->id);
            $this->requireOwner($request->user(), $branch);
            abort_if($branch->manager_id, 409, 'This branch already has a Manager.');

            return DB::table('manager_invitations')->insertGetId([
                'branch_id' => $branch->id,
                'issued_by' => $request->user()->id,
                'recipient_email' => strtolower(trim($email)),
                'token_hash' => hash('sha256', $token),
                'expires_at' => $expires,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }, 3);

        return response()->json(['id' => $id, 'code' => $token, 'expires_at' => $expires->toISOString()], 201)
            ->header('Cache-Control', 'no-store');
    }

    public function accept(Request $request): JsonResponse
    {
        $code = $request->validate(['code' => 'required|string|size:64'])['code'];
        $hash = hash('sha256', $code);

        $branch = DB::transaction(function () use ($request, $hash) {
            $candidate = User::query()->lockForUpdate()->findOrFail($request->user()->id);
            $initial = DB::table('manager_invitations')->where('token_hash', $hash)->first();
            abort_unless($initial, 404);
            $branch = Branch::query()->lockForUpdate()->findOrFail($initial->branch_id);
            $invite = DB::table('manager_invitations')->where('id', $initial->id)->lockForUpdate()->first();
            abort_if($invite->revoked_at || $invite->accepted_at || now()->gte($invite->expires_at),
                409, 'This invitation is no longer available.');
            abort_unless($candidate->email_verified_at && strtolower(trim($candidate->email)) === $invite->recipient_email, 403);
            $owner = $branch->owner;
            abort_unless($owner && $owner->id === (int) $invite->issued_by, 403);
            $this->requireOwner($owner, $branch);
            $this->assign($branch, $candidate, $candidate);
            DB::table('manager_invitations')->where('id', $invite->id)
                ->update(['accepted_at' => now(), 'updated_at' => now()]);

            return $branch;
        }, 3);

        return response()->json(['data' => $branch]);
    }

    public function revokeInvitation(Request $request, Branch $branch, int $invitation): JsonResponse
    {
        DB::transaction(function () use ($request, $branch, $invitation) {
            $branch = Branch::query()->lockForUpdate()->findOrFail($branch->id);
            $this->requireOwner($request->user(), $branch);
            $updated = DB::table('manager_invitations')->where('branch_id', $branch->id)->where('id', $invitation)
                ->whereNull('accepted_at')->whereNull('revoked_at')
                ->update(['revoked_at' => now(), 'updated_at' => now()]);
            abort_unless($updated === 1, 404);
        }, 3);

        return response()->json(null, 204);
    }

    public function updateAssignment(Request $request, Branch $branch): JsonResponse
    {
        $data = $request->validate(['can_sell' => 'required|boolean']);

        DB::transaction(function () use ($request, $branch, $data) {
            $branch = Branch::query()->lockForUpdate()->findOrFail($branch->id);
            $this->requireOwner($request->user(), $branch);
            abort_unless($branch->manager_id, 409, 'This branch has no assigned Manager.');
            $branch->forceFill(['manager_can_sell' => (bool) $data['can_sell']])->save();
            $this->record($branch, $branch->manager_id, $request->user(), $data['can_sell'] ? 'selling_granted' : 'selling_revoked');
        }, 3);

        return response()->json(null, 204);
    }

    public function remove(Request $request, Branch $branch): JsonResponse
    {
        DB::transaction(function () use ($request, $branch) {
            $branch = Branch::query()->lockForUpdate()->findOrFail($branch->id);
            $this->requireOwner($request->user(), $branch);
            abort_unless($branch->manager_id, 409, 'This branch has no assigned Manager.');
            $this->record($branch, $branch->manager_id, $request->user(), 'removed');
            $branch->forceFill(['manager_id' => null, 'manager_can_sell' => false])->save();
        }, 3);

        return response()->json(null, 204);
    }

    private function requireOwner(User $owner, Branch $branch): void
    {
        abort_unless($owner->role === 'business_owner'
            && $owner->verification === 'verified'
            && (int) $branch->owner_id === $owner->id
            && (int) $branch->farmBusiness?->owner_user_id === $owner->id, 403);
    }

    private function checkEligibility(User $candidate, Branch $branch): void
    {
        abort_unless(in_array($candidate->role, ['buyer', 'manager'], true)
            && $candidate->email_verified_at && $candidate->id !== (int) $branch->owner_id, 403);
        abort_if($branch->manager_id || Branch::query()->where('manager_id', $candidate->id)->exists(),
            409, 'The branch or applicant already has an active assignment.');
    }

    private function assign(Branch $branch, User $candidate, User $actor): void
    {
        $this->checkEligibility($candidate, $branch);
        $branch->forceFill(['manager_id' => $candidate->id, 'manager_can_sell' => false, 'invitation_code' => null, 'invitation_expires_at' => null])->save();
        $this->record($branch, $candidate->id, $actor, 'assigned');
    }

    private function record(Branch $branch, int $managerId, User $actor, string $event): void
    {
        DB::table('branch_manager_events')->insert([
            'branch_id' => $branch->id, 'manager_id' => $managerId, 'actor_id' => $actor->id,
            'event' => $event, 'created_at' => now(),
        ]);
    }
}
