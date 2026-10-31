<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class UserController extends Controller
{
    public function index() { return response()->json(User::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|in:admin,manager,buyer',
            'verification' => 'nullable|string|max:50'
        ]);
        $validated['password'] = Hash::make($validated['password']);
        return response()->json(User::create($validated), 201);
    }
    public function show(User $user) { return response()->json($user); }
    public function update(Request $request, User $user) {
        $user->update($request->all());
        return response()->json($user);
    }
    public function destroy(User $user) { $user->delete(); return response()->json(null, 204); }
}

?>