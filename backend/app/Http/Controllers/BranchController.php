<?php

namespace App\Http\Controllers;

use App\Models\Branch;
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
        $relations = ['owner', 'manager'];

        if ($this->isAdmin($user) || $this->isBusinessOwner($user)) {
            $relations[] = 'pendingManagers.documents';
        }

        $query = Branch::with($relations);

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

        $relations = ['owner', 'manager'];
        if ($this->canManage($user, $branch)) {
            $relations[] = 'pendingManagers.documents';
        }

        return response()->json($branch->load($relations));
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
            'name' => ['required', 'string', 'max:150'],
            'address' => ['nullable', 'string', 'max:255'],
            'manager_id' => ['nullable', $this->managerRule()],
            'owner_id' => [$this->isAdmin($user) ? 'required' : 'sometimes', $this->ownerRule()],
        ]);

        // Only an administrator may assign a branch to a different owner.
        $validated['owner_id'] = $this->isAdmin($user)
            ? $validated['owner_id']
            : $user->id;

        // Auto-generate a manager invitation code whenever a branch starts without a manager.
        if (empty($validated['manager_id'])) {
            $validated['invitation_code'] = Branch::generateUniqueInvitationCode();
            $validated['invitation_expires_at'] = now()->addDays(self::INVITATION_VALID_DAYS);
        }

        $branch = Branch::create($validated);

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
            'name' => ['sometimes', 'required', 'string', 'max:150'],
            'address' => ['nullable', 'string', 'max:255'],
            'manager_id' => ['nullable', $this->managerRule()],
            'owner_id' => ['sometimes', $this->ownerRule()],
        ]);

        if (! $this->isAdmin($user)) {
            unset($validated['owner_id']);
        }

        // If a manager is assigned, retire any open invitation code; if unassigned, issue a fresh one.
        if (array_key_exists('manager_id', $validated)) {
            if (! empty($validated['manager_id'])) {
                $validated['invitation_code'] = null;
                $validated['invitation_expires_at'] = null;
            } elseif (! $branch->invitation_code) {
                $validated['invitation_code'] = Branch::generateUniqueInvitationCode();
                $validated['invitation_expires_at'] = now()->addDays(self::INVITATION_VALID_DAYS);
            }
        }

        $branch->update($validated);

        return response()->json($branch->load(['owner', 'manager', 'pendingManagers.documents']));
    }

    /**
     * Generate a fresh invitation code for a branch that currently has no assigned manager.
     */
    public function regenerateInvite(Request $request, Branch $branch): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->canManage($user, $branch)) {
            return $this->forbidden('You do not have permission to manage invitations for this branch.');
        }

        if ($this->needsApproval($user)) {
            return $this->forbidden('Your business must be approved by an administrator before you can invite managers.');
        }

        if ($branch->manager_id !== null) {
            return response()->json([
                'message' => 'This branch already has an assigned manager. Unassign the current manager before creating a new invitation code.',
            ], 409);
        }

        $branch->forceFill([
            'invitation_code' => Branch::generateUniqueInvitationCode(),
            'invitation_expires_at' => now()->addDays(self::INVITATION_VALID_DAYS),
        ])->save();

        return response()->json($branch->load(['owner', 'manager', 'pendingManagers.documents']));
    }

    /**
     * Approve or reject a pending manager who signed up using this branch's invitation code.
     */
    public function reviewManager(Request $request, Branch $branch, User $user): JsonResponse
    {
        /** @var User $actor */
        $actor = $request->user();

        if (! $this->canManage($actor, $branch)) {
            return $this->forbidden('Only the branch owner or an administrator can review manager requests.');
        }

        if ($this->needsApproval($actor)) {
            return $this->forbidden('Your business must be approved before you can approve managers.');
        }

        $validated = $request->validate([
            'status' => ['required', 'in:approved,rejected'],
            'reason' => ['required_if:status,rejected', 'nullable', 'string', 'max:1000'],
        ]);

        $result = DB::transaction(function () use ($branch, $user, $validated) {
            $lockedBranch = Branch::lockForUpdate()->findOrFail($branch->id);
            $manager = User::lockForUpdate()->findOrFail($user->id);

            abort_unless(
                $manager->role === 'manager' && (int) $manager->invited_branch_id === (int) $lockedBranch->id,
                404,
                'No pending manager request was found for this branch.',
            );

            abort_unless(
                $manager->isPending(),
                409,
                'This manager request has already been reviewed.',
            );

            if ($validated['status'] === 'approved') {
                abort_if(
                    $lockedBranch->manager_id !== null,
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
                    'invitation_code' => null,
                    'invitation_expires_at' => null,
                ])->save();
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
        return $user->activeRole() === 'manager' && $user->isApproved();
    }

    private function managerRule(): \Illuminate\Validation\Rules\Exists
    {
        return Rule::exists('users', 'id')->where(function ($query) {
            $query->where('role', 'manager')
                ->whereIn('verification', ['approved', 'verified']);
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
