<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BranchController extends Controller
{
    /**
     * Admins see every branch, business owners see the branches they own, and
     * managers see only the branches they lead.
     */
    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $query = Branch::with(['owner', 'manager']);

        if (! $this->isAdmin($user)) {
            if ($this->isBusinessOwner($user)) {
                $query->where('owner_id', $user->id);
            } elseif ($this->isManager($user)) {
                $query->where('manager_id', $user->id);
            } else {
                return $this->forbidden('Only business owners, branch managers, and administrators can view branches.');
            }
        }

        if ($request->filled('owner_id')) {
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

        return response()->json($branch->load(['owner', 'manager']));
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
            'manager_id' => ['nullable', $this->managerRule()],
            'owner_id' => [$this->isAdmin($user) ? 'required' : 'sometimes', $this->ownerRule()],
        ]);

        // Only an administrator may assign a branch to a different owner.
        $validated['owner_id'] = $this->isAdmin($user)
            ? $validated['owner_id']
            : $user->id;

        $branch = Branch::create($validated);

        return response()->json($branch->load(['owner', 'manager']), 201);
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
            'manager_id' => ['nullable', $this->managerRule()],
            'owner_id' => ['sometimes', $this->ownerRule()],
        ]);

        if (! $this->isAdmin($user)) {
            unset($validated['owner_id']);
        }

        $branch->update($validated);

        return response()->json($branch->load(['owner', 'manager']));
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
            || ($this->isBusinessOwner($user) && (int) $branch->owner_id === (int) $user->id)
            || ($this->isManager($user) && (int) $branch->manager_id === (int) $user->id);
    }

    private function canManage(User $user, Branch $branch): bool
    {
        return $this->isAdmin($user)
            || ($this->isBusinessOwner($user) && (int) $branch->owner_id === (int) $user->id);
    }

    /** A business owner must be approved before managing branches. */
    private function needsApproval(User $user): bool
    {
        return $this->isBusinessOwner($user) && $user->verification !== 'verified';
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
        return $user->actingAsSeller();
    }

    private function managerRule(): \Illuminate\Validation\Rules\Exists
    {
        return Rule::exists('users', 'id')->where(function ($query) {
            $query->whereExists(fn ($applications) => $applications->selectRaw('1')
                ->from('seller_applications')->whereColumn('seller_applications.user_id', 'users.id')
                ->where('seller_applications.status', 'approved'))
                ->where(fn ($managers) => $managers->where('role', 'manager')
                    ->orWhere(fn ($buyers) => $buyers->where('role', 'buyer')
                        ->whereExists(fn ($grants) => $grants->selectRaw('1')->from('user_role_grants')
                            ->whereColumn('user_role_grants.user_id', 'users.id')->where('user_role_grants.role', 'manager'))));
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
