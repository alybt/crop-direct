<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\FarmBusiness;
use App\Models\Role;
use App\Services\BusinessProfileService;
use App\Support\BusinessProfile;
use App\Support\PersonalAddress;
use App\Support\Roles;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $admin = $request->user('sanctum')?->activeRole() === 'admin';
        $query = User::with('company');

        if ($request->filled('role')) {
            $query->where(function ($users) use ($request) {
                $users->where('role', $request->role)->orWhereExists(function ($grants) use ($request) {
                    $grants->selectRaw('1')->from('user_role_grants')
                        ->whereColumn('user_role_grants.user_id', 'users.id')->where('user_role_grants.role', $request->role);
                });
            });
        }

        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('first_name', 'like', "%{$search}%")
                  ->orWhere('middle_name', 'like', "%{$search}%")
                  ->orWhere('last_name', 'like', "%{$search}%")
                  ->orWhereHas('company', fn ($company) => $company->where('business_name', 'like', "%{$search}%"))
                  ->orWhere('email', 'like', "%{$search}%");
            });
        }

        if ($admin && $request->boolean('with_relations')) {
            $query->with(['documents', 'cycles', 'ownedBranches', 'managedBranches']);
        }

        if ($admin) {
            $query->with('sellerApplication');
        }
        if ($request->has('per_page')) {
            $page = $query->paginate((int) $request->per_page);
            return response()->json($admin ? $page->through(fn (User $user) => $user->accountDetails()) : $page);
        }
        $users = $query->get();
        return response()->json($admin ? $users->map(fn (User $user) => $user->accountDetails()) : $users);
    }

    public function store(Request $request): JsonResponse
    {
        $this->ensureAdmin($request);

        $role = $request->input('role');
        $hasManagerBusiness = $role === 'manager' && $request->filled('company_id');
        $presence = BusinessProfile::requiredFor($role) && ! $hasManagerBusiness ? 'required' : 'nullable';
        $companyRule = Rule::exists('farm_businesses', 'id');
        if ($role === 'manager') {
            $companyRule->whereNotNull('owner_user_id');
        }

        $validated = $request->validate(array_merge([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'birthdate' => 'nullable|date|before:today',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|in:' . implode(',', Roles::ALL),
            'verification' => 'nullable|string|max:50',
            'company_id' => ['nullable', 'required_if:role,manager', $companyRule],
        ], BusinessProfile::rules($presence), PersonalAddress::rules()));

        $profile = array_intersect_key($validated, BusinessProfile::rules());
        $companyId = $validated['company_id'] ?? null;
        unset($validated['company_id']);
        foreach (array_keys(BusinessProfile::FIELDS) as $field) {
            unset($validated[$field]);
        }
        $user = User::create($validated);
        if ($companyId) {
            $user->company()->associate(FarmBusiness::findOrFail($companyId));
            $user->save();
        }
        app(BusinessProfileService::class)->syncUserCompany($user, $profile);
        if (in_array($user->role, ['manager', 'business_owner'], true) && $user->company_id) {
            $role = Role::firstOrCreate(['name' => $user->role]);
            $user->roleAssignments()->create([
                'role_id' => $role->id,
                'status' => 'approved',
                'business_id' => $user->company_id,
                'reviewed_at' => now(),
                'reviewed_by' => $request->user()->id,
            ]);
        }

        return response()->json($user->fresh()->accountDetails(), 201);
    }

    public function show(Request $request, User $user): JsonResponse
    {
        $actor = $request->user('sanctum');
        if ($actor?->activeRole() === 'admin') {
            return response()->json([...$user->accountDetails(), 'documents' => $user->documents()->get(), 'cycles' => $user->cycles()->get(), 'owned_branches' => $user->ownedBranches()->get(), 'managed_branches' => $user->managedBranches()->get()]);
        }

        return response()->json($user->accountDetails($actor && (int) $actor->id === (int) $user->id));
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $this->authorizeUpdate($request, $user);
        abort_if($request->input('role') === 'manager' && $user->role !== 'manager', 422, 'Approve the Seller application to grant Seller access.');

        // When business fields are supplied for a seller/owner, the whole set
        // must be complete. Existing accounts can still update other details
        // before they have filled in their company profile.
        $role = $request->input('role', $user->role);
        $mode = BusinessProfile::requiredFor($role) ? 'complete_set' : 'nullable';

        $validated = $request->validate(array_merge([
            'first_name' => 'sometimes|required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'sometimes|required|string|max:100',
            'email' => ['sometimes', 'required', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
            'password' => 'nullable|string|min:6',
            'birthdate' => 'nullable|date|before:today',
            'role' => 'sometimes|required|in:' . implode(',', Roles::ALL),
            'verification' => 'nullable|string|max:50',
            'company_id' => $this->isAdmin($request)
                ? 'sometimes|nullable|exists:farm_businesses,id'
                : 'prohibited',
        ], BusinessProfile::rules($mode), PersonalAddress::rules()));

        $profile = array_intersect_key($validated, BusinessProfile::rules());
        foreach (array_keys(BusinessProfile::FIELDS) as $field) {
            unset($validated[$field]);
        }
        if (array_key_exists('company_id', $validated)) {
            $companyId = $validated['company_id'];
            unset($validated['company_id']);
            if ($companyId) {
                $user->company()->associate(FarmBusiness::findOrFail($companyId));
            } else {
                $user->company()->dissociate();
            }
        }
        if (empty($validated['password'])) {
            unset($validated['password']);
        }

        $user->update($validated);
        app(BusinessProfileService::class)->syncUserCompany($user, $profile);

        return response()->json($user->fresh()->accountDetails());
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $this->ensureAdmin($request);

        try {
            $user->delete();
            return response()->json(['message' => 'User soft-deleted successfully.'], 200);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete user because related records exist.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    public function trashed(Request $request): JsonResponse
    {
        $this->ensureAdmin($request);

        return response()->json(User::onlyTrashed()->get());
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $this->ensureAdmin($request);

        $user = User::onlyTrashed()->findOrFail($id);
        $user->restore();

        return response()->json(['message' => 'User restored successfully.', 'user' => $user]);
    }

    public function forceDelete(Request $request, int $id): JsonResponse
    {
        $this->ensureAdmin($request);

        try {
            $user = User::withTrashed()->findOrFail($id);
            $user->forceDelete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot permanently delete user because dependent records exist.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    private function ensureAdmin(Request $request): void
    {
        abort_unless(Roles::isAdmin($request->user()?->role), 403, 'Only administrators can perform this action.');
    }

    private function isAdmin(Request $request): bool
    {
        return Roles::isAdmin($request->user()?->role);
    }

    /**
     * Assistants may edit ordinary accounts; admins may edit anyone. Users may
     * always edit their own profile, but only admins can change roles.
     */
    private function authorizeUpdate(Request $request, User $target): void
    {
        /** @var User $actor */
        $actor = $request->user();
        $isAdmin = Roles::isAdmin($actor->role);
        $isStaff = $isAdmin || Roles::isAssistant($actor->role);

        abort_if($request->has('role') && ! $isAdmin, 403, 'Only administrators can change roles.');
        abort_if($request->has('company_id') && ! $isAdmin, 403, 'Only administrators can change a user’s company assignment.');

        if (! $isStaff && $request->has('verification')) {
            abort_unless(
                in_array($request->input('verification'), ['pending', 'unverified'], true),
                403,
                'Only staff can change a verification decision.',
            );
        }

        if ($isAdmin || $actor->id === $target->id) {
            return;
        }

        abort_unless(
            Roles::isAssistant($actor->role) && ! Roles::isProtected($target->role),
            403,
            'Assistants can only edit ordinary user accounts.',
        );
        abort_if($request->has('password'), 403, "Assistants cannot change other users' passwords.");
    }
}
