<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\SmsService;
use App\Support\BusinessProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Business owners create the manager/seller accounts for their branches.
 * The branch assignment itself still happens through BranchController.
 */
class BranchManagerController extends Controller
{
    /** Manager accounts this owner has created. */
    public function index(Request $request): JsonResponse
    {
        $owner = $this->owner($request);

        $managers = User::query()
            ->where('role', 'manager')
            ->where('created_by_owner_id', $owner->id)
            ->with('sellerApplication')
            ->withCount(['managedBranches as branches_count' => fn ($q) => $q->where('owner_id', $owner->id)])
            ->orderBy('first_name')
            ->get()
            ->map(fn (User $manager) => [
                ...$manager->accountDetails(),
                'branches_count' => $manager->branches_count,
            ]);

        return response()->json($managers);
    }

    /**
     * Create a ready-to-use manager/seller account. The owner vouches for the
     * person, so the account is verified and its seller access is approved
     * immediately, without a separate admin approval.
     */
    public function store(Request $request): JsonResponse
    {
        $owner = $this->owner($request);

        $validated = $request->validate(array_merge([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'birthdate' => 'nullable|date|before:today',
            'email' => 'required|email|max:255|unique:users,email',
            // Optional: a manager without a number adds one at first sign-in.
            'phone' => ['nullable', 'regex:/^(?:\+?63|0)?9\d{9}$/', 'unique:users,phone'],
            'password' => 'required|string|min:6',
        ], BusinessProfile::rules('nullable')));

        if (! empty($validated['phone'])) {
            $validated['phone'] = app(SmsService::class)->normalize($validated['phone']);
        }

        $companyProfileFields = array_fill_keys([
            'company_name',
            'business_type',
            'registration_number',
            'tin',
            'tin_dti_number',
            'street',
            'barangay',
            'city_municipality',
            'province',
            'region',
            'postal_code',
        ], true);
        $managerAttributes = array_diff_key($validated, $companyProfileFields);
        $managerAttributes['company_id'] = $owner->company_id ?? $owner->company?->id;

        $manager = DB::transaction(function () use ($managerAttributes, $owner) {
            $manager = User::create([
                ...$managerAttributes,
                'role' => 'manager',
                'verification' => 'verified',
            ]);
            $manager->forceFill(['created_by_owner_id' => $owner->id])->save();

            $manager->sellerApplication()->create(['status' => 'approved']);
            // Approved managers also keep Buyer access, matching admin approval.
            DB::table('user_role_grants')->insertOrIgnore(['user_id' => $manager->id, 'role' => 'buyer']);

            return $manager;
        });

        return response()->json($manager->fresh()->accountDetails(), 201);
    }

    private function owner(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        abort_unless($user->role === 'business_owner', 403, 'Only business owners can create manager accounts.');
        abort_unless($user->verification === 'verified', 403, 'Your business must be approved by an administrator before you can create manager accounts.');

        return $user;
    }
}
