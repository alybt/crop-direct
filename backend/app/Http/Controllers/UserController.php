<?php

namespace App\Http\Controllers;

use App\Models\User;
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
                  ->orWhere('last_name', 'like', "%{$search}%")
                  ->orWhere('email', 'like', "%{$search}%");
            });
        }

        $admin = $request->user('sanctum')?->activeRole() === 'admin';
        if ($admin && $request->boolean('with_relations')) {
            $query->with(['documents', 'cycles']);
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
        abort_unless($request->user()->role === 'admin', 403);

        $validated = $request->validate([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|in:admin,manager,buyer',
            'verification' => 'nullable|string|max:50',
        ]);

        $user = User::create($validated);

        return response()->json($user, 201);
    }

    public function show(Request $request, User $user): JsonResponse
    {
        if ($request->user('sanctum')?->activeRole() === 'admin') {
            return response()->json([...$user->accountDetails(), 'documents' => $user->documents()->get(), 'cycles' => $user->cycles()->get()]);
        }

        return response()->json($user);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $actor = $request->user();
        if ($actor->role !== 'admin') {
            abort_unless($actor->is($user), 403);
            abort_if($request->has('role'), 403);
            abort_if($request->has('verification') && $request->input('verification') !== 'pending', 403);
        }
        abort_if($request->input('role') === 'manager' && $user->role !== 'manager', 422, 'Approve the Seller application to grant Seller access.');

        $validated = $request->validate([
            'first_name' => 'sometimes|required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'sometimes|required|string|max:100',
            'email' => ['sometimes', 'required', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
            'password' => 'nullable|string|min:6',
            'role' => 'sometimes|required|in:admin,manager,buyer',
            'verification' => 'nullable|string|max:50',
        ]);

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
