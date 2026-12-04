<?php

namespace App\Http\Controllers;

use App\Models\FarmBusiness;
use App\Models\RoleUser;
use App\Models\Worker;
use Illuminate\Http\Request;

class FarmBusinessController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $isStaff = $user && ($user->role === 'admin' || $user->role === 'assistant' || $user->hasApprovedRole('admin') || $user->hasApprovedRole('assistant'));
        abort_unless($isStaff, 403, 'Staff access required.');

        $businesses = FarmBusiness::with([
            'owner:id,first_name,middle_name,last_name,email,company_id',
            'branches:id,farm_business_id,owner_id,manager_id,name,address',
            'branches.manager:id,first_name,middle_name,last_name,email',
        ])
            ->withCount(['branches', 'workers', 'plantings'])
            ->get();

        $businesses->each(function ($business) {
            $managers = RoleUser::with(['user:id,first_name,middle_name,last_name,email,role', 'role:id,name'])
                ->where('business_id', $business->id)
                ->whereHas('role', fn ($q) => $q->where('name', 'manager'))
                ->get();
            $business->setAttribute('managers', $managers);
            $business->setAttribute('managers_count', $managers->count());
        });

        return response()->json(['data' => $businesses]);
    }

    public function myBusinesses(Request $request)
    {
        $user = $request->user();
        $businesses = FarmBusiness::with(['branches', 'workers'])
            ->where('owner_user_id', $user->id)
            ->orderBy('id')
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
        $this->authorizeViewer($request, $farmBusiness);
        $farmBusiness->load([
            'owner:id,first_name,middle_name,last_name,email,phone,company_id',
            'branches' => fn ($q) => $q->with([
                'manager:id,first_name,middle_name,last_name,email,phone',
                'owner:id,first_name,middle_name,last_name,email,phone,company_id',
            ])->orderBy('id'),
            'workers' => fn ($q) => $q->orderBy('id'),
            'plantings' => fn ($q) => $q->with([
                'crop.category',
                'crop.variety',
                'branch:id,name,address,manager_id',
                'cycle.crop',
                'cycle.crops',
            ])->orderBy('id'),
        ]);
        $farmBusiness->setAttribute('managers', RoleUser::with([
            'user:id,first_name,middle_name,last_name,email,phone,role',
            'role:id,name',
        ])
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
        $request->user()->company()->associate($business);
        $request->user()->save();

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
        $this->authorizeViewer($request, $farmBusiness);
        return response()->json(['data' => $farmBusiness->workers()->get()]);
    }

    private function authorizeOwner(Request $request, FarmBusiness $farmBusiness): void
    {
        $user = $request->user();
        $isOwner = $user && (int) $farmBusiness->owner_user_id === (int) $user->id;
        $isAdmin = $user && ($user->role === 'admin' || $user->hasApprovedRole('admin'));
        abort_unless($isOwner || $isAdmin, 403, 'Business owner access required.');
    }

    private function authorizeViewer(Request $request, FarmBusiness $farmBusiness): void
    {
        $user = $request->user();
        $isOwner = $user && (int) $farmBusiness->owner_user_id === (int) $user->id;
        $isStaff = $user && (
            $user->role === 'admin'
            || $user->role === 'assistant'
            || $user->hasApprovedRole('admin')
            || $user->hasApprovedRole('assistant')
        );
        abort_unless($isOwner || $isStaff, 403, 'Access denied.');
    }
}
