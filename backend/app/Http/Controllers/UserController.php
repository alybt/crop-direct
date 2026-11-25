<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Support\BusinessProfile;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = User::query();

        if ($request->filled('role')) {
            $query->where('role', $request->role);
        }

        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('first_name', 'like', "%{$search}%")
                  ->orWhere('last_name', 'like', "%{$search}%")
                  ->orWhere('company_name', 'like', "%{$search}%")
                  ->orWhere('email', 'like', "%{$search}%");
            });
        }

        if ($request->boolean('with_relations')) {
            $query->with(['documents', 'cycles', 'ownedBranches', 'managedBranches']);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $presence = BusinessProfile::requiredFor($request->input('role')) ? 'required' : 'nullable';

        $validated = $request->validate(array_merge([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'birthdate' => 'nullable|date|before:today',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|in:admin,manager,buyer,business_owner',
            'verification' => 'nullable|string|max:50',
        ], BusinessProfile::rules($presence)));

        $user = User::create($validated);

        return response()->json($user, 201);
    }

    public function show(User $user): JsonResponse
    {
        return response()->json($user->load(['documents', 'cycles', 'offers', 'ownedBranches', 'managedBranches']));
    }

    public function update(Request $request, User $user): JsonResponse
    {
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
            'role' => 'sometimes|required|in:admin,manager,buyer,business_owner',
            'verification' => 'nullable|string|max:50',
        ], BusinessProfile::rules($mode)));

        if (empty($validated['password'])) {
            unset($validated['password']);
        }

        $user->update($validated);

        return response()->json($user);
    }

    public function destroy(User $user): JsonResponse
    {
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

    public function trashed(): JsonResponse
    {
        return response()->json(User::onlyTrashed()->get());
    }

    public function restore(int $id): JsonResponse
    {
        $user = User::onlyTrashed()->findOrFail($id);
        $user->restore();

        return response()->json(['message' => 'User restored successfully.', 'user' => $user]);
    }

    public function forceDelete(int $id): JsonResponse
    {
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
}
