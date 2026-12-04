<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\FarmBusiness;
use App\Models\SellerApplication;
use App\Models\Document;
use App\Models\User;
use App\Services\BusinessProfileService;
use App\Support\BusinessProfile;
use App\Support\Roles;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Unified account verification & Farmer-to-Business-Owner upgrade controller.
 * Uses users.verification + documents as the single source of truth (no
 * seller_applications table required).
 */
class SellerApplicationController extends Controller
{
    public function legacyIndex(): JsonResponse
    {

        abort_unless(request()->user()->role === 'admin', 403);        return response()->json(SellerApplication::with('user:id,first_name,middle_name,last_name,email')
            ->whereHas('user')->latest('updated_at')->get()
            ->each(fn (SellerApplication $application) => $application->setAttribute('has_document', $application->document_path !== null)));
    }

    public function legacyStore(Request $request): JsonResponse
    {
        $applicant = $request->user();
        abort_unless(in_array($applicant->role, ['buyer', 'manager'], true)
            || ($applicant->role === 'business_owner' && $applicant->verification === 'verified'), 403);
        DB::transaction(function () use ($request) {
            $user = User::lockForUpdate()->findOrFail($request->user()->id);
            abort_if(in_array($user->sellerApplication?->status, ['pending', 'approved'], true), 409);
            $user->sellerApplication()->updateOrCreate([], ['status' => 'pending', 'reason' => null]);
        });

        return response()->json($request->user()->fresh()->accountDetails(), 201);
    }

    public function legacyReview(Request $request, User $user): JsonResponse
    {

        abort_unless(request()->user()->role === 'admin', 403);        $validated = $request->validate([
            'status' => 'required|in:approved,rejected,revoked',
            'reason' => 'required_unless:status,approved|nullable|string|max:1000',
        ]);

        DB::transaction(function () use ($user, $validated) {
            $user = User::lockForUpdate()->findOrFail($user->id);
            abort_if($user->role === 'admin', 403);
            $application = $user->sellerApplication ?? abort(404);
            $expected = $validated['status'] === 'revoked' ? 'approved' : 'pending';
            abort_unless($application->status === $expected, 409, 'This application has already changed.');
            if ($validated['status'] === 'approved' && $user->role !== 'business_owner') {
                DB::table('user_role_grants')->insertOrIgnore([
                    'user_id' => $user->id,
                    'role' => $user->role === 'manager' ? 'buyer' : 'manager',
                ]);
            } elseif ($validated['status'] !== 'approved') {
                DB::table('user_role_grants')->where(['user_id' => $user->id, 'role' => 'manager'])->delete();
                $user->forceFill(['active_role' => null])->save();
            }
            $application->update([
                'status' => $validated['status'],
                'reason' => $validated['status'] === 'approved' ? null : $validated['reason'],
            ]);
        });

        return response()->json($user->fresh()->accountDetails());
    }

    public function legacyDocument(User $user): StreamedResponse
    {

        abort_unless(request()->user()->role === 'admin', 403);        $path = $user->sellerApplication?->document_path;
        $disk = Storage::disk('local');
        abort_unless($path && $disk->exists($path), 404);

        return $disk->download($path, 'seller-verification.'.pathinfo($path, PATHINFO_EXTENSION), [
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /**
     * List accounts for Admin / Admin Assistant verification review, including
     * pending registrations, pending Farmer->Business Owner upgrades, and past decisions.
     */
    public function index(Request $request): JsonResponse
    {
        /** @var User $actor */
        $actor = $request->user();

        abort_unless(Roles::isAdmin($actor->role) || Roles::isAssistant($actor->role), 403);

        $query = User::query()
            ->with(['documents', 'invitedBranch.owner'])
            ->whereNotIn('role', ['admin', 'assistant'])
            ->when(Roles::isAssistant($actor->role), fn ($query) => $query->where('role', '!=', 'business_owner')
                ->where(fn ($query) => $query->where('role', '!=', 'manager')->orWhereNull('invited_branch_id')))
            ->where(function ($q) {
                $q->where('verification', '!=', 'unverified')
                    ->orWhereHas('documents');
            });

        if ($request->filled('role')) {
            $query->where('role', $request->string('role'));
        }

        if ($request->filled('status')) {
            $status = $request->string('status')->toString();
            if ($status === 'upgrade') {
                $query->where('role', 'farmer')
                    ->whereIn('verification', ['approved', 'verified'])
                    ->whereHas('documents', fn ($docs) => $docs
                        ->whereIn('document_category', ['business_paper', 'alternative_proof'])
                        ->where('status', 'pending'));
            } else {
                $query->where('verification', $status);
            }
        }

        $users = $query->orderByDesc('id')->get();

        // Keep pending reviews and pending upgrades at the top of the queue.
        $sorted = $users->sortByDesc(function (User $u) {
            if ($u->isPending() || $u->hasPendingBusinessUpgrade()) {
                return 2;
            }
            if ($u->isRejected()) {
                return 1;
            }

            return 0;
        })->values();

        return response()->json($sorted->map(fn (User $u) => $this->formatReviewItem($u)));
    }

    /**
     * Resubmit a rejected account for review once updated documents have been uploaded.
     * If an approved farmer sends business upgrade fields here, delegates to requestBusinessUpgrade().
     */
    public function store(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if ($user->role === 'farmer' && $user->isApproved() && $request->hasAny(['company_name', 'business_type', 'unregistered_group'])) {
            return $this->requestBusinessUpgrade($request);
        }

        abort_if(Roles::isAdmin($user->role) || Roles::isAssistant($user->role), 403);

        if (! $user->hasRegistrationDocuments() || ! $user->hasVerifiedContact()) {
            return response()->json([
                'message' => 'Upload at least one required document before submitting for review.',
            ], 422);
        }

        DB::transaction(function () use ($user) {
            $locked = User::lockForUpdate()->findOrFail($user->id);
            abort_if($locked->isApproved(), 409, 'Your account is already approved.');
            abort_if($locked->isPending(), 409, 'Your account is already pending review.');

            $locked->forceFill([
                'verification' => 'pending',
                'verification_reason' => null,
            ])->save();
        });

        return response()->json($user->fresh()->accountDetails(), 201);
    }

    /**
     * One-way upgrade request ("Add managers / branches"):
     * An approved solo Farmer / Seller stays active as a Farmer while submitting
     * either registered business details + papers OR unregistered farm group proof.
     */
    public function requestBusinessUpgrade(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        abort_unless(
            $user->role === 'farmer' && $user->isApproved(),
            403,
            'Only an approved Farmer / Seller can request an upgrade to Business Owner mode.',
        );

        $unregisteredGroup = $request->boolean('unregistered_group');

        if ($unregisteredGroup) {
            $validated = $request->validate([
                'company_name' => ['required', 'string', 'max:150'],
                'farm_name' => ['nullable', 'string', 'max:150'],
                'unregistered_group' => ['required', 'boolean'],
            ]);

            $hasProof = $user->documents()
                ->whereIn('document_category', ['alternative_proof', 'business_paper'])
                ->where('status', 'pending')
                ->exists();

            if (! $hasProof) {
                return response()->json([
                    'message' => 'Upload your barangay farm certification or farmer association proof first.',
                ], 422);
            }

            app(BusinessProfileService::class)->syncUserCompany($user, [
                'company_name' => $validated['company_name'],
                'business_type' => 'Farm Group / Association',
            ]);
            $user->forceFill([
                'farm_name' => $validated['farm_name'] ?? $user->farm_name ?? $validated['company_name'],
                'verification_reason' => null,
            ])->save();
        } else {
            $validated = $request->validate([
                'company_name' => ['required', 'string', 'max:150'],
                'business_type' => ['required', 'string', Rule::in(BusinessProfile::BUSINESS_TYPES)],
                'registration_number' => ['required', 'string', 'max:100'],
                'tin' => ['required', 'string', 'max:100'],
                'farm_name' => ['nullable', 'string', 'max:150'],
            ]);

            $hasPapers = $user->documents()
                ->where('document_category', 'business_paper')
                ->where('status', 'pending')
                ->exists();

            if (! $hasPapers) {
                return response()->json([
                    'message' => 'Upload your business registration papers before submitting the upgrade request.',
                ], 422);
            }

            app(BusinessProfileService::class)->syncUserCompany($user, [
                'company_name' => $validated['company_name'],
                'business_type' => $validated['business_type'],
                'tin_dti_number' => $validated['registration_number'],
            ]);
            $user->forceFill([
                'farm_name' => $validated['farm_name'] ?? $user->farm_name,
                'registration_number' => $validated['registration_number'],
                'tin' => $validated['tin'],
                'verification_reason' => null,
            ])->save();
        }

        return response()->json([
            'message' => 'Upgrade request submitted. An administrator or admin assistant will review your business papers.',
            'user' => $user->fresh()->accountDetails(),
        ], 201);
    }

    /**
     * Admins and assistants can review pending Farmer upgrades. Direct Business
     * Owner account reviews remain restricted to administrators.
     */
    public function review(Request $request, User $user): JsonResponse
    {
        /** @var User $actor */
        $actor = $request->user();
        abort_unless(
            Roles::isAdmin($actor->role) || (Roles::isAssistant($actor->role) && ! Roles::isProtected($user->role)
                && $user->role !== 'business_owner' && ! $user->invited_branch_id),
            403,
            'You do not have permission to review this account.',
        );

        $validated = $request->validate([
            'status' => ['required', 'in:approved,rejected,revoked'],
            'reason' => ['required_unless:status,approved', 'nullable', 'string', 'max:1000'],
            'trust_badge' => ['nullable', 'in:id_verified,business_verified'],
            'review_type' => ['nullable', 'in:account,business_upgrade'],
        ]);

        $updated = DB::transaction(function () use ($user, $validated) {
            $locked = User::lockForUpdate()->findOrFail($user->id);
            abort_if(Roles::isAdmin($locked->role), 403, 'Administrator accounts cannot be reviewed here.');

            abort_if($locked->role === 'manager' && $locked->invited_branch_id && $locked->isPending(), 403, 'The branch owner reviews invited Managers.');

            $isUpgradeReview = ($validated['review_type'] ?? null) === 'business_upgrade'
                || $locked->hasPendingBusinessUpgrade();

            if ($isUpgradeReview) {
                return $this->reviewBusinessUpgrade($locked, $validated);
            }

            if ($validated['status'] === 'approved') {
                $badge = $validated['trust_badge'] ?? match ($locked->role) {
                    'business_owner' => 'business_verified',
                    'farmer', 'manager' => 'id_verified',
                    default => null,
                };

                $locked->forceFill([
                    'verification' => $locked->role === 'business_owner' ? 'verified' : 'approved',
                    'verification_reason' => null,
                    'trust_badge' => $badge,
                ])->save();

                $locked->documents()
                    ->where('status', 'pending')
                    ->update(['status' => 'approved', 'verified_at' => now()]);
            } else {
                $locked->forceFill([
                    'verification' => 'rejected',
                    'verification_reason' => $validated['reason'],
                    'trust_badge' => null,
                ])->save();

                $locked->documents()
                    ->where('status', 'pending')
                    ->update(['status' => 'rejected', 'verified_at' => null]);
            }

            return $locked->fresh();
        });

        return response()->json([
            'message' => $validated['status'] === 'approved'
                ? 'Account approved.'
                : 'Account verification updated.',
            'user' => $updated->accountDetails(),
        ]);
    }

    /**
     * Download the user's latest private document file (backward-compatible endpoint).
     */
    public function document(Request $request, User $user): StreamedResponse
    {
        /** @var User $actor */
        $actor = $request->user();
        abort_unless(
            Roles::isAdmin($actor->role) || (Roles::isAssistant($actor->role) && ! Roles::isProtected($user->role)),
            404,
        );

        /** @var Document|null $doc */
        $doc = $user->documents()
            ->whereNotNull('file_path')
            ->latest('id')
            ->first();

        /** @var FilesystemAdapter $disk */
        $disk = Storage::disk('local');

        abort_unless($doc && $doc->file_path && $disk->exists($doc->file_path), 404, 'No uploaded document found for this user.');

        return $disk->download(
            $doc->file_path,
            $doc->original_name ?: 'verification-document.'.pathinfo($doc->file_path, PATHINFO_EXTENSION),
            ['Cache-Control' => 'private, no-store'],
        );
    }

    /** @param array<string, mixed> $validated */
    private function reviewBusinessUpgrade(User $user, array $validated): User
    {
        $upgradeDocs = $user->documents()
            ->whereIn('document_category', ['business_paper', 'alternative_proof'])
            ->where('status', 'pending')
            ->get();

        abort_unless($user->hasPendingBusinessUpgrade() && filled($user->company_name) && $upgradeDocs->isNotEmpty(), 409);

        if ($validated['status'] === 'approved') {
            $hasRegisteredPapers = $upgradeDocs->contains(
                fn (Document $doc) => $doc->document_category === 'business_paper',
            ) && ! empty($user->registration_number) && ! empty($user->tin);

            $badge = $validated['trust_badge'] ?? ($hasRegisteredPapers ? 'business_verified' : 'id_verified');

            $user->forceFill([
                'role' => 'business_owner',
                'verification' => 'verified',
                'verification_reason' => null,
                'trust_badge' => $badge,
                'upgraded_to_business_at' => now(),
            ])->save();

            $user->documents()
                ->whereIn('document_category', ['business_paper', 'alternative_proof'])
                ->where('status', 'pending')
                ->update(['status' => 'approved', 'verified_at' => now()]);

            // One-way upgrade: turn the farmer's existing farm into Branch 1 automatically.
            if (! $user->ownedBranches()->exists()) {
                $business = $user->company;
                if (! $business) {
                    $business = FarmBusiness::create([
                        'business_name' => $user->company_name,
                        'municipality' => $user->city_municipality,
                        'province' => $user->province,
                    ]);
                    $user->company()->associate($business);
                }
                abort_if(
                    $business->owner_user_id !== null && (int) $business->owner_user_id !== (int) $user->id,
                    409,
                    'This business is already owned by another user.',
                );
                $business->owner_user_id = $user->id;
                $business->save();
                $user->save();
                Branch::create([
                    'farm_business_id' => $business->id,
                    'owner_id' => $user->id,
                    'manager_id' => null,
                    'name' => $user->farm_name ?: $user->company_name ?: 'Branch 1 (Main Farm)',
                    'address' => $user->formattedAddress(),
                    'invitation_code' => Branch::generateUniqueInvitationCode(),
                    'invitation_expires_at' => now()->addDays(30),
                ]);
            }
        } else {
            // Rejected upgrade keeps the farmer active while showing why the papers were declined.
            $user->forceFill([
                'verification_reason' => $validated['reason'],
            ])->save();

            $user->documents()
                ->whereIn('document_category', ['business_paper', 'alternative_proof'])
                ->where('status', 'pending')
                ->update(['status' => 'rejected', 'verified_at' => null]);
        }

        return $user->fresh();
    }

    /** @return array<string, mixed> */
    private function formatReviewItem(User $user): array
    {
        $latestDoc = $user->documents->sortByDesc('id')->first();
        $upgradeRequested = $user->hasPendingBusinessUpgrade();
        $normalizedStatus = $upgradeRequested
            ? 'pending'
            : ($user->isApproved() ? 'approved' : ($user->verification ?? 'pending'));

        return [
            'user_id' => $user->id,
            'user' => [
                'id' => $user->id,
                'first_name' => $user->first_name,
                'middle_name' => $user->middle_name,
                'last_name' => $user->last_name,
                'email' => $user->email,
                'phone' => $user->phone,
                'role' => $user->role,
                'company_name' => $user->company_name,
                'farm_name' => $user->farm_name,
                'business_type' => $user->business_type,
                'registration_number' => $user->registration_number,
                'tin' => $user->tin,
            ],
            'role' => $user->role,
            'status' => $normalizedStatus,
            'verification' => $user->verification,
            'trust_badge' => $user->resolvedTrustBadge(),
            'upgrade_requested' => $upgradeRequested,
            'document_type' => $latestDoc?->document_type,
            'has_document' => $user->documents->contains(fn (Document $doc) => ! empty($doc->file_path)),
            'documents' => $user->documents->values(),
            'invited_branch' => $user->invitedBranch ? [
                'id' => $user->invitedBranch->id,
                'name' => $user->invitedBranch->name,
                'owner_name' => $user->invitedBranch->owner?->full_name,
            ] : null,
            'reason' => $user->verification_reason,
        ];
    }
}
