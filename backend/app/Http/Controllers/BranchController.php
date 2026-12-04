<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\FarmBusiness;
use App\Models\StatusChangeLog;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class BranchController extends Controller
{
    private const INVITATION_VALID_DAYS = 30;

    /**
     * Admins see every branch, approved business owners see the branches they own
     * (including pending manager requests), and approved managers see only the
     * branches they lead.
     */
    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $query = Branch::with([
            'owner',
            'manager',
            'farmBusiness:id,owner_user_id,business_name,municipality,province',
        ]);

        if ($this->isBusinessOwner($user) && ! $this->needsApproval($user)) {
            $query->with('pendingManagers.documents');
        }

        if (! $this->isAdmin($user)) {
            if ($this->isBusinessOwner($user)) {
                if ($this->needsApproval($user)) {
                    return $this->forbidden('Your business must be approved by an administrator before you can manage branches.');
                }
                $query->where('owner_id', $user->id);
            } elseif ($this->isManager($user)) {
                $query->where('manager_id', $user->id);
            } else {
                return $this->forbidden('Only approved business owners, branch managers, and administrators can view branches.');
            }
        }

        if ($request->filled('owner_id') && $this->isAdmin($user)) {
            $query->where('owner_id', $request->owner_id);
        }

        if ($request->filled('manager_id')) {
            $query->where('manager_id', $request->manager_id);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->orderBy('id')->get());
    }

    public function show(Request $request, Branch $branch): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->canView($user, $branch)) {
            return $this->forbidden('You do not have access to this branch.');
        }

        $branch->load([
            'owner',
            'manager',
            'farmBusiness',
            'plantings' => fn ($q) => $q->with([
                'crop.category',
                'crop.variety',
                'cycle.crop',
                'cycle.crops',
            ])->orderBy('id'),
        ]);

        if (! $branch->farmBusiness && $branch->owner_id) {
            $fallbackBusiness = FarmBusiness::query()
                ->where('owner_user_id', $branch->owner_id)
                ->first();
            if ($fallbackBusiness) {
                $branch->setRelation('farmBusiness', $fallbackBusiness);
            }
        }

        return response()->json($branch);
    }

    public function store(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->isAdmin($user) && ! $this->isBusinessOwner($user)) {
            return $this->forbidden('Only business owners and administrators can create branches.');
        }

        if ($this->needsApproval($user)) {
            return $this->forbidden('Your business must be approved by an administrator before you can manage branches.');
        }

        $validated = $request->validate([
            'name' => 'required|string|max:150',
            'address' => 'nullable|string|max:255',
            'manager_id' => ['nullable', $this->managerRule($user), Rule::unique('branches', 'manager_id')],
            'owner_id' => [$this->isAdmin($user) ? 'required' : 'sometimes', $this->ownerRule()],
        ]);

        // Only an administrator may assign a branch to a different owner.
        $validated['owner_id'] = $this->isAdmin($user)
            ? $validated['owner_id']
            : $user->id;

        $branch = DB::transaction(function () use ($request, $validated) {
            $owner = User::query()->lockForUpdate()->findOrFail($validated['owner_id']);
            abort_unless($owner->role === 'business_owner' && $owner->isApproved(), 403);
            $businesses = FarmBusiness::query()->where('owner_user_id', $owner->id);
            if ($request->filled('farm_business_id')) {
                $businessId = $request->validate(['farm_business_id' => 'required|integer'])['farm_business_id'];
                $business = $businesses->findOrFail($businessId);
            } else {
                $matches = $businesses->limit(2)->get();
                abort_if($matches->count() > 1, 422, 'Select the business that owns this branch.');
                $business = $matches->first();
                if (! $business) {
                    abort_unless(filled($owner->company_name), 422, 'Set your business name before creating a branch.');
                    $business = FarmBusiness::create([
                        'owner_user_id' => $owner->id,
                        'business_name' => $owner->company_name,
                        'municipality' => $owner->city_municipality,
                        'province' => $owner->province,
                    ]);
                }
            }

            return Branch::create([
                ...$validated,
                'farm_business_id' => $business->id,
                'invitation_code' => Branch::generateUniqueInvitationCode(),
                'invitation_expires_at' => now()->addDays(self::INVITATION_VALID_DAYS),
            ]);
        }, 3);

        return response()->json($branch->load(['owner', 'manager', 'pendingManagers.documents']), 201);
    }

    public function update(Request $request, Branch $branch): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->canManage($user, $branch)) {
            return $this->forbidden('You do not have permission to edit this branch.');
        }

        if ($this->needsApproval($user)) {
            return $this->forbidden('Your business must be approved by an administrator before you can manage branches.');
        }

        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:150',
            'address' => 'nullable|string|max:255',
            'manager_id' => ['nullable', $this->managerRule($user)],
            'owner_id' => ['sometimes', $this->ownerRule()],
        ]);

        if (! $this->isAdmin($user)) {
            unset($validated['owner_id']);
        }

        $branch = DB::transaction(function () use ($branch, $user, $validated) {
            $locked = Branch::lockForUpdate()->findOrFail($branch->id);
            abort_unless($this->canManage($user, $locked), 403);

            if (array_key_exists('manager_id', $validated) && (int) $validated['manager_id'] !== (int) $locked->manager_id) {
                $locked->forceFill([
                    'manager_can_sell' => false,
                    'invitation_code' => null,
                    'invitation_expires_at' => null,
                ]);
            }

            $locked->fill($validated)->save();

            return $locked;
        }, 3);

        $branch->load([
            'owner',
            'manager',
            'farmBusiness',
            'plantings' => fn ($q) => $q->with([
                'crop.category',
                'crop.variety',
                'cycle.crop',
                'cycle.crops',
            ])->orderBy('id'),
        ]);

        if (! $branch->farmBusiness && $branch->owner_id) {
            $fallbackBusiness = FarmBusiness::query()
                ->where('owner_user_id', $branch->owner_id)
                ->first();
            if ($fallbackBusiness) {
                $branch->setRelation('farmBusiness', $fallbackBusiness);
            }
        }

        return response()->json($branch);
    }

    public function regenerateInvite(Request $request, Branch $branch): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if ($this->needsApproval($user)) {
            return $this->forbidden('Your business must be approved by an administrator before you can invite managers.');
        }

        return DB::transaction(function () use ($user, $branch) {
            $locked = Branch::lockForUpdate()->findOrFail($branch->id);
            abort_unless((int) $locked->owner_id === (int) $user->id && \App\Support\BranchAccess::canOperate($user, $locked), 403);
            abort_if($locked->manager_id !== null || ($locked->status ?? 'active') !== 'active', 409);
            $locked->update([
                'invitation_code' => Branch::generateUniqueInvitationCode(),
                'invitation_expires_at' => now()->addDays(self::INVITATION_VALID_DAYS),
            ]);

            return response()->json($locked->load(['owner', 'manager', 'pendingManagers.documents']));
        }, 3);
    }

    /**
     * Approve or reject a pending manager who signed up using this branch's invitation code.
     */
    public function reviewManager(Request $request, Branch $branch, User $user): JsonResponse
    {
        /** @var User $actor */
        $actor = $request->user();

        if ($this->needsApproval($actor)) {
            return $this->forbidden('Your business must be approved before you can approve managers.');
        }

        $validated = $request->validate([
            'status' => ['required', 'in:approved,rejected'],
            'reason' => ['required_if:status,rejected', 'nullable', 'string', 'max:1000'],
        ]);

        $result = DB::transaction(function () use ($actor, $branch, $user, $validated) {
            $lockedBranch = Branch::lockForUpdate()->findOrFail($branch->id);
            abort_unless((int) $lockedBranch->owner_id === (int) $actor->id
                && \App\Support\BranchAccess::canOperate($actor, $lockedBranch), 403);
            abort_unless(($lockedBranch->status ?? 'active') === 'active', 409);
            $manager = User::lockForUpdate()->findOrFail($user->id);

            abort_unless(
                $manager->role === 'manager' && (int) $manager->invited_branch_id === (int) $lockedBranch->id,
                404,
                'No pending manager request was found for this branch.',
            );

            abort_unless(
                $manager->isPending() && $manager->hasVerifiedContact(),
                409,
                'This manager request has already been reviewed.',
            );

            if ($validated['status'] === 'approved') {
                abort_if(
                    $lockedBranch->manager_id !== null || $manager->managedBranches()->exists(),
                    409,
                    'This branch already has an assigned manager.',
                );

                $manager->forceFill([
                    'verification' => 'approved',
                    'verification_reason' => null,
                    'trust_badge' => 'id_verified',
                ])->save();

                $manager->documents()
                    ->where('status', 'pending')
                    ->update(['status' => 'approved', 'verified_at' => now()]);

                $lockedBranch->forceFill([
                    'manager_id' => $manager->id,
                    'manager_can_sell' => false,
                    'invitation_code' => null,
                    'invitation_expires_at' => null,
                ])->save();

                DB::table('branch_manager_events')->insert([
                    'branch_id' => $lockedBranch->id,
                    'manager_id' => $manager->id,
                    'actor_id' => $actor->id,
                    'event' => 'assigned',
                    'created_at' => now(),
                ]);
            } else {
                $manager->forceFill([
                    'verification' => 'rejected',
                    'verification_reason' => $validated['reason'],
                ])->save();

                $manager->documents()
                    ->where('status', 'pending')
                    ->update(['status' => 'rejected', 'verified_at' => null]);
            }

            return [
                'branch' => $lockedBranch->fresh()->load(['owner', 'manager', 'pendingManagers.documents']),
                'manager' => $manager->fresh()->accountDetails(),
            ];
        });

        return response()->json([
            'message' => $validated['status'] === 'approved'
                ? 'Manager approved and assigned to the branch.'
                : 'Manager request rejected.',
            ...$result,
        ]);
    }

    public function destroy(Request $request, Branch $branch): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->canManage($user, $branch)) {
            return $this->forbidden('You do not have permission to delete this branch.');
        }

        if ($this->needsApproval($user)) {
            return $this->forbidden('Your business must be approved by an administrator before you can manage branches.');
        }

        try {
            $branch->delete();

            return response()->json(null, 204);
        } catch (QueryException $exception) {
            return response()->json([
                'message' => 'This branch cannot be deleted because it has related records.',
                'error' => $exception->getMessage(),
            ], 409);
        }
    }

    public function updateStatus(Request $request, Branch $branch): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->isAdmin($user)) {
            return $this->forbidden('Only administrators can change branch status.');
        }

        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['active', 'inactive', 'suspended'])],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $oldStatus = $branch->status ?? 'active';
        $newStatus = $validated['status'];

        if ($oldStatus !== $newStatus) {
            $branch->update(['status' => $newStatus]);
            StatusChangeLog::create([
                'entity_type' => 'branch',
                'entity_id' => $branch->id,
                'old_status' => $oldStatus,
                'new_status' => $newStatus,
                'changed_by' => $user->id,
                'note' => $validated['note'] ?? null,
            ]);
        }

        return response()->json($branch->fresh(['owner', 'manager', 'farmBusiness:id,owner_user_id,business_name,municipality,province']));
    }

    public function statusLogs(Request $request, Branch $branch): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if (! $this->isAdmin($user)) {
            return $this->forbidden('Only administrators can view status logs.');
        }

        $logs = StatusChangeLog::with('changedBy:id,first_name,middle_name,last_name,email')
            ->where('entity_type', 'branch')
            ->where('entity_id', $branch->id)
            ->orderByDesc('created_at')
            ->get();

        return response()->json($logs);
    }

    private function canView(User $user, Branch $branch): bool
    {
        return $this->isAdmin($user)
            || ($this->isBusinessOwner($user) && $user->isApproved() && (int) $branch->owner_id === (int) $user->id)
            || ($this->isManager($user) && (int) $branch->manager_id === (int) $user->id);
    }

    private function canManage(User $user, Branch $branch): bool
    {
        return $this->isAdmin($user)
            || ($this->isBusinessOwner($user) && (int) $branch->owner_id === (int) $user->id);
    }

    /** A business owner must be approved (approved or legacy verified) before managing branches. */
    private function needsApproval(User $user): bool
    {
        return $this->isBusinessOwner($user) && ! $user->isApproved();
    }

    private function isAdmin(User $user): bool
    {
        return $user->role === 'admin';
    }

    private function isBusinessOwner(User $user): bool
    {
        return $user->role === 'business_owner';
    }

    private function isManager(User $user): bool
    {
        return $user->actingAsSeller()
            || in_array($user->role, ['buyer', 'manager'], true)
            || in_array($user->activeRole(), ['buyer', 'manager'], true);
    }

    private function managerRule(User $actor): \Illuminate\Validation\Rules\Exists
    {
        return Rule::exists('users', 'id')->where(function ($query) use ($actor) {
            // A business owner may only assign managers they created, or ones
            // already leading one of their branches. Admins may assign anyone.
            if ($this->isBusinessOwner($actor)) {
                $query->where(fn ($scope) => $scope->where('created_by_owner_id', $actor->id)
                    ->orWhereExists(fn ($led) => $led->selectRaw('1')->from('branches')
                        ->whereColumn('branches.manager_id', 'users.id')
                        ->where('branches.owner_id', $actor->id)));
            }

            $query->where(fn ($managers) => $managers->where('role', 'manager')
                ->orWhere(fn ($buyers) => $buyers->where('role', 'buyer')
                    ->where(fn ($eligible) => $eligible
                        ->whereExists(fn ($grants) => $grants->selectRaw('1')->from('user_role_grants')
                            ->whereColumn('user_role_grants.user_id', 'users.id')->where('user_role_grants.role', 'manager'))
                        ->orWhereExists(fn ($assigned) => $assigned->selectRaw('1')->from('branches')
                            ->whereColumn('branches.manager_id', 'users.id')))));
        });
    }

    private function ownerRule(): \Illuminate\Validation\Rules\Exists
    {
        return Rule::exists('users', 'id')->where(function ($query) {
            $query->where('role', 'business_owner');
        });
    }

    private function forbidden(string $message): JsonResponse
    {
        return response()->json(['message' => $message], 403);
    }
}