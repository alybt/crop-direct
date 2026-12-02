<?php

namespace App\Http\Controllers;

use App\Models\FarmBusiness;
use App\Models\RoleUser;
use App\Models\Worker;
use Illuminate\Http\Request;

class FarmBusinessController extends Controller
{
    public function myBusinesses(Request $request)
    {
        $user = $request->user();
        $businesses = FarmBusiness::with(['branches', 'workers'])
            ->where('owner_user_id', $user->id)
            ->get();

        // Attach managers per business
        $businesses->each(function ($business) {
            $business->setAttribute('managers', RoleUser::with(['user:id,first_name,middle_name,last_name,email', 'role:id,name'])
                ->where('business_id', $business->id)
                ->whereHas('role', fn ($q) => $q->where('name', 'manager'))
                ->get());
        });

        return response()->json(['data' => $businesses]);
    }

    public function show(Request $request, FarmBusiness $farmBusiness)
    {
        $this->authorizeOwner($request, $farmBusiness);
        $farmBusiness->load(['branches', 'workers']);
        $farmBusiness->setAttribute('managers', RoleUser::with(['user:id,first_name,middle_name,last_name,email', 'role:id,name'])
            ->where('business_id', $farmBusiness->id)
            ->whereHas('role', fn ($q) => $q->where('name', 'manager'))
            ->get());
        return response()->json(['data' => $farmBusiness]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'business_name' => ['required', 'string', 'max:255'],
            'municipality' => ['nullable', 'string', 'max:255'],
            'province' => ['nullable', 'string', 'max:255'],
            'latitude' => ['nullable', 'numeric'],
            'longitude' => ['nullable', 'numeric'],
        ]);

        $business = FarmBusiness::create([
            ...$validated,
            'owner_user_id' => $request->user()->id,
        ]);

        return response()->json(['data' => $business], 201);
    }

    public function addWorker(Request $request, FarmBusiness $farmBusiness)
    {
        $this->authorizeOwner($request, $farmBusiness);
        $validated = $request->validate([
            'name' => ['required_without:first_name', 'nullable', 'string', 'max:255'],
            'first_name' => ['required_without:name', 'nullable', 'string', 'max:255'],
            'middle_name' => ['nullable', 'string', 'max:255'],
            'last_name' => ['nullable', 'string', 'max:255'],
            'role_title' => ['nullable', 'string', 'max:100'],
            'salary' => ['nullable', 'numeric', 'min:0'],
            'branch_id' => ['nullable', 'exists:branches,id'],
            'status' => ['nullable', 'string', 'max:50'],
        ]);

        $worker = Worker::create([
            ...$validated,
            'business_id' => $farmBusiness->id,
            'status' => $validated['status'] ?? 'active',
        ]);

        return response()->json(['data' => $worker], 201);
    }

    public function workers(Request $request, FarmBusiness $farmBusiness)
    {
        $this->authorizeOwner($request, $farmBusiness);
        return response()->json(['data' => $farmBusiness->workers()->with('branch:id,name')->get()]);
    }

    private function authorizeOwner(Request $request, FarmBusiness $farmBusiness): void
    {
        $user = $request->user();
        $isOwner = $user && (int) $farmBusiness->owner_user_id === (int) $user->id;
        $isAdmin = $user && ($user->role === 'admin' || $user->hasApprovedRole('admin'));
        abort_unless($isOwner || $isAdmin, 403, 'Business owner access required.');
    }
}
