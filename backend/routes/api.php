<?php

use Illuminate\Support\Facades\Route;

use App\Http\Controllers\AuthController;
use App\Http\Controllers\BranchController;
use App\Http\Controllers\BranchManagerController;
use App\Http\Controllers\StatusChangeLogController;
use App\Http\Controllers\DiscountVerificationController;
use App\Http\Controllers\AppNotificationController;
use App\Http\Controllers\ProductionTemplateController;
use App\Http\Controllers\HarvestYieldReferenceController;
use App\Http\Controllers\YieldForecastSettingController;
use App\Http\Controllers\PasswordResetController;
use App\Http\Controllers\VerificationController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\DocumentController;
use App\Http\Controllers\CropController;
use App\Http\Controllers\CropCategoryController;
use App\Http\Controllers\CropVarietyController;
use App\Http\Controllers\YieldCalculationModelController;
use App\Http\Controllers\WorkerController;
use App\Http\Controllers\CycleController;
use App\Http\Controllers\ProductionStageController;
use App\Http\Controllers\CycleCalculatorController;
use App\Http\Controllers\ExpenseController;
use App\Http\Controllers\ExpenseItemController;
use App\Http\Controllers\CycleMetricController;
use App\Http\Controllers\CycleProfitShareController;
use App\Http\Controllers\ResultController;
use App\Http\Controllers\StockController;
use App\Http\Controllers\LocalBuyController;
use App\Http\Controllers\ListingController;
use App\Http\Controllers\OfferController;
use App\Http\Controllers\DealController;
use App\Http\Controllers\AdminMarketplaceController;
use App\Http\Controllers\DealDeliveryController;
use App\Http\Controllers\DealInstallmentController;
use App\Http\Controllers\AdjustmentController;
use App\Http\Controllers\DealInspectionController;
use App\Http\Controllers\PaymentController;
use App\Http\Controllers\RefundController;
use App\Http\Controllers\PayrexController;
use App\Http\Controllers\ChatController;
use App\Http\Controllers\SellerApplicationController;
use App\Http\Controllers\RoleAssignmentController;
use App\Http\Controllers\FarmBusinessController;
use App\Http\Controllers\FarmPlantingYieldLogController;
use App\Http\Middleware\SellerWorkspace;
use App\Http\Middleware\TransactionAccess;

/*
|--------------------------------------------------------------------------
| Authentication & Onboarding Routes
|--------------------------------------------------------------------------
*/
Route::post('/invitations/verify', [AuthController::class, 'verifyInvitationCode'])->middleware('throttle:15,1');
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');

// Social sign-in / sign-up (Google via Supabase Auth)
Route::post('/auth/social', [AuthController::class, 'socialLogin'])->middleware('throttle:10,1');

// Email or SMS verification, contact correction, and passwordless code sign-in
Route::post('/otp/request', [VerificationController::class, 'requestOtpLogin'])->middleware('throttle:5,1');
Route::post('/otp/verify', [VerificationController::class, 'verifyOtpLogin'])->middleware('throttle:10,1');
Route::post('/verification/send', [VerificationController::class, 'sendForRegistration'])->middleware('throttle:10,1');
Route::patch('/verification/contact', [VerificationController::class, 'updateContact'])->middleware('throttle:10,1');
Route::post('/verification/login', [VerificationController::class, 'verifyLogin'])->middleware('throttle:10,1');
Route::post('/verification/resend', [VerificationController::class, 'resend'])->middleware('throttle:10,1');

Route::post('/password/forgot', [PasswordResetController::class, 'forgot'])->middleware('throttle:5,1');
Route::post('/password/reset', [PasswordResetController::class, 'reset'])->middleware('throttle:10,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/user', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::patch('/user/active-role', [AuthController::class, 'switchRole']);

    // Multi-step onboarding completion & Business Owner downgrade path
    Route::post('/register/complete-profile', [AuthController::class, 'completeSocialProfile']);
    Route::post('/register/downgrade-to-farmer', [AuthController::class, 'downgradeToFarmer']);
    Route::post('/register/submit', [AuthController::class, 'submitRegistration']);

    // Verification re-submission & Farmer -> Business Owner one-way upgrade
    Route::post('/seller-application', [SellerApplicationController::class, 'legacyStore']);
    Route::post('/account-verification/resubmit', [SellerApplicationController::class, 'store']);

    // Role assignments (buyer/seller -> business owner or manager via referral)
    Route::get('/my-roles', [RoleAssignmentController::class, 'myRoles']);
    Route::post('/role-applications/business-owner', [RoleAssignmentController::class, 'applyBusinessOwner']);
    Route::post('/role-applications/manager', [\App\Http\Controllers\ManagerOnboardingController::class, 'apply']);
    Route::get('/manager-applications/mine', [\App\Http\Controllers\ManagerOnboardingController::class, 'myApplications']);
    Route::get('/manager-discovery', [\App\Http\Controllers\ManagerOnboardingController::class, 'discover'])->middleware('throttle:30,1');
    Route::post('/manager-invitations/accept', [\App\Http\Controllers\ManagerOnboardingController::class, 'accept'])->middleware('throttle:10,1');
    Route::get('/branches/{branch}/manager-applications', [\App\Http\Controllers\ManagerOnboardingController::class, 'applications']);
    Route::patch('/branches/{branch}/manager-applications/{application}', [\App\Http\Controllers\ManagerOnboardingController::class, 'review']);
    Route::get('/branches/{branch}/manager-invitations', [\App\Http\Controllers\ManagerOnboardingController::class, 'invitations']);
    Route::post('/branches/{branch}/manager-invitations', [\App\Http\Controllers\ManagerOnboardingController::class, 'invite']);
    Route::delete('/branches/{branch}/manager-invitations/{invitation}', [\App\Http\Controllers\ManagerOnboardingController::class, 'revokeInvitation']);
    Route::patch('/branches/{branch}/manager-assignment', [\App\Http\Controllers\ManagerOnboardingController::class, 'updateAssignment']);
    Route::delete('/branches/{branch}/manager-assignment', [\App\Http\Controllers\ManagerOnboardingController::class, 'remove']);

    // Business owner management
    Route::get('/my-businesses', [FarmBusinessController::class, 'myBusinesses']);
    Route::get('/farm-businesses', [FarmBusinessController::class, 'index']);
    Route::post('/farm-businesses', [FarmBusinessController::class, 'store']);
    Route::get('/farm-businesses/{farmBusiness}', [FarmBusinessController::class, 'show']);
    Route::get('/farm-businesses/{farmBusiness}/workers', [FarmBusinessController::class, 'workers']);
    Route::post('/farm-businesses/{farmBusiness}/workers', [FarmBusinessController::class, 'addWorker']);

    // Yield prediction / logs
    Route::get('/farm-plantings/{farmPlanting}/yield-logs', [FarmPlantingYieldLogController::class, 'index']);
    Route::post('/farm-plantings/{farmPlanting}/predict-yield', [FarmPlantingYieldLogController::class, 'predict']);
    Route::post('/farm-plantings/{farmPlanting}/yield-logs', [FarmPlantingYieldLogController::class, 'store']);

    Route::post('/business-upgrade', [SellerApplicationController::class, 'requestBusinessUpgrade']);

    // Admin & Assistant verification review queue
    Route::get('/account-verifications', [SellerApplicationController::class, 'index']);
    Route::patch('/account-verifications/{user}', [SellerApplicationController::class, 'review']);
    Route::get('/account-verifications/{user}/document', [SellerApplicationController::class, 'document']);

    Route::middleware('can:administer-accounts')->group(function () {
        Route::get('/seller-applications', [SellerApplicationController::class, 'legacyIndex']);
        Route::patch('/seller-applications/{user}', [SellerApplicationController::class, 'legacyReview']);
        Route::get('/seller-applications/{user}/document', [SellerApplicationController::class, 'legacyDocument']);
        Route::get('/role-assignments', [RoleAssignmentController::class, 'index']);
        Route::patch('/role-assignments/{roleUser}', [RoleAssignmentController::class, 'review']);
    });
});

/*
|--------------------------------------------------------------------------
| Admin Marketplace Operations
|--------------------------------------------------------------------------
*/
Route::middleware(['auth:sanctum', 'can:administer-accounts'])
    ->prefix('admin/marketplace')
    ->group(function () {
        Route::get('edits', [AdminMarketplaceController::class, 'edits']);
        Route::patch('listings/{listing}', [AdminMarketplaceController::class, 'updateListing']);
        Route::post('offers/{offer}/reject', [AdminMarketplaceController::class, 'rejectOffer']);
        Route::patch('deals/{deal}/terms', [AdminMarketplaceController::class, 'updateDealTerms']);
    });

/*
|--------------------------------------------------------------------------
| Soft Delete Management Routes
|--------------------------------------------------------------------------
*/
Route::middleware(['auth:sanctum', 'can:administer-accounts'])->group(function () {
    Route::get('users/trashed', [UserController::class, 'trashed']);
    Route::post('users/{id}/restore', [UserController::class, 'restore']);
    Route::delete('users/{id}/force-delete', [UserController::class, 'forceDelete']);
    Route::delete('users/{user}', [UserController::class, 'destroy']);
    Route::get('cycles/trashed', [CycleController::class, 'trashed']);
    Route::post('cycles/{id}/restore', [CycleController::class, 'restore']);
    Route::delete('cycles/{id}/force-delete', [CycleController::class, 'forceDelete']);
});

/*
|--------------------------------------------------------------------------
| Chat Special Routes
|--------------------------------------------------------------------------
*/
Route::get('chats/conversation/{userOne}/{userTwo}', [ChatController::class, 'conversation'])->middleware('auth:sanctum');
Route::post('chats/seen/{fromId}/{toId}', [ChatController::class, 'markAsSeen'])->middleware('auth:sanctum');

/*
|--------------------------------------------------------------------------
| Reference-schema workflow routes
|--------------------------------------------------------------------------
*/
Route::middleware(['auth:sanctum', SellerWorkspace::class])->group(function () {
    Route::post('cycle-metrics/recalculate/{cycle}', [CycleMetricController::class, 'recalculate']);
    Route::post('cycle-profit-shares/initialize/{cycle}', [CycleProfitShareController::class, 'initialize']);
});

/*
|--------------------------------------------------------------------------
| Deal Resolution Routes
|--------------------------------------------------------------------------
*/
Route::middleware(['auth:sanctum', TransactionAccess::class])->group(function () {
    Route::post('deals/{deal}/resolve', [DealController::class, 'resolve']);
    Route::post('deals/{deal}/sync-interest', [DealController::class, 'syncInterest']);
    Route::post('deals/{deal}/request-refund', [RefundController::class, 'requestRefund']);
    Route::post('deals/{deal}/refund', [RefundController::class, 'refund']);
    Route::post('payments/{payment}/proof', [PaymentController::class, 'uploadProof']);
    Route::delete('payments/{payment}/proof', [PaymentController::class, 'removeProof']);
    Route::post('deals/{deal}/payrex-checkout', [PayrexController::class, 'checkout']);
    Route::post('payrex/checkout/{payment}/confirm', [PayrexController::class, 'confirm'])->whereNumber('payment');
});

/*
|--------------------------------------------------------------------------
| PayRex Payment Routes
|--------------------------------------------------------------------------
*/
Route::post('payrex/webhook', [PayrexController::class, 'webhook']);

/*
|--------------------------------------------------------------------------
| Core API Resource Routes
|--------------------------------------------------------------------------
*/
Route::apiResource('users', UserController::class)->except(['destroy'])->middleware('auth:sanctum');
Route::middleware('auth:sanctum')->group(function () {
    // Owner-created manager accounts (declared before the branches resource).
    Route::get('branches/managers', [BranchManagerController::class, 'index']);
    Route::post('branches/managers', [BranchManagerController::class, 'store']);
    Route::post('branches/{branch}/regenerate-invite', [BranchController::class, 'regenerateInvite']);
    Route::patch('branches/{branch}/managers/{user}/review', [BranchController::class, 'reviewManager']);
    Route::patch('branches/{branch}/status', [BranchController::class, 'updateStatus']);
    Route::get('branches/{branch}/status-logs', [BranchController::class, 'statusLogs']);
    Route::patch('cycles/{cycle}/status', [CycleController::class, 'updateStatus']);
    Route::get('cycles/{cycle}/status-logs', [CycleController::class, 'statusLogs']);
    Route::get('status-change-logs', [StatusChangeLogController::class, 'index']);
});
Route::apiResource('branches', BranchController::class)->middleware('auth:sanctum');
Route::post('documents', [DocumentController::class, 'store']);
Route::get('documents/{document}/file', [DocumentController::class, 'download'])->middleware('auth:sanctum');
Route::get('documents/{document}/image', [DocumentController::class, 'image'])->middleware('auth:sanctum');
Route::apiResource('documents', DocumentController::class)->except(['store'])->middleware('auth:sanctum');

// Farming Setup & Cycles
Route::apiResource('crops', CropController::class)->only(['index', 'show']);
Route::apiResource('crops', CropController::class)->except(['index', 'show'])->middleware(['auth:sanctum', 'can:administer-accounts']);
Route::apiResource('crop-categories', CropCategoryController::class)->parameters(['crop-categories' => 'cropCategory'])->only(['index', 'show']);
Route::apiResource('crop-categories', CropCategoryController::class)->parameters(['crop-categories' => 'cropCategory'])->except(['index', 'show'])->middleware(['auth:sanctum', 'can:administer-accounts']);
Route::apiResource('crop-varieties', CropVarietyController::class)->parameters(['crop-varieties' => 'cropVariety'])->only(['index', 'show']);
Route::apiResource('crop-varieties', CropVarietyController::class)->parameters(['crop-varieties' => 'cropVariety'])->except(['index', 'show'])->middleware(['auth:sanctum', 'can:administer-accounts']);
Route::get('yield-calculation-models', [YieldCalculationModelController::class, 'index']);
Route::get('yield-calculation-models/{yieldCalculationModel}', [YieldCalculationModelController::class, 'show']);
Route::middleware('auth:sanctum')->group(function () {
    Route::post('yield-calculation-models/import', [YieldCalculationModelController::class, 'importArtifact']);
    Route::post('yield-calculation-models', [YieldCalculationModelController::class, 'store']);
    Route::match(['put','patch'], 'yield-calculation-models/{yieldCalculationModel}', [YieldCalculationModelController::class, 'update']);
    Route::delete('yield-calculation-models/{yieldCalculationModel}', [YieldCalculationModelController::class, 'destroy']);
});
Route::get('crop-market-prices', [\App\Http\Controllers\CropMarketPriceController::class, 'index']);
Route::get('crop-market-prices/{cropMarketPrice}', [\App\Http\Controllers\CropMarketPriceController::class, 'show']);
Route::middleware(['auth:sanctum'])->group(function () {
    Route::post('crop-market-prices', [\App\Http\Controllers\CropMarketPriceController::class, 'store']);
    Route::match(['put','patch'], 'crop-market-prices/{cropMarketPrice}', [\App\Http\Controllers\CropMarketPriceController::class, 'update']);
    Route::delete('crop-market-prices/{cropMarketPrice}', [\App\Http\Controllers\CropMarketPriceController::class, 'destroy']);
});
Route::apiResource('workers', WorkerController::class)
    ->middleware(['auth:sanctum', SellerWorkspace::class]);
Route::middleware(['auth:sanctum', SellerWorkspace::class])->group(function () {
    Route::apiResource('cycles', CycleController::class);
    Route::post('cycles/{cycle}/production-stages/{stage}', [ProductionStageController::class, 'update']);
    Route::apiResource('cycle-calculators', CycleCalculatorController::class);
    Route::apiResource('cycle-metrics', CycleMetricController::class);
    Route::get('cycle-profit-share-edits', [CycleProfitShareController::class, 'editHistory'])
        ->middleware('can:administer-accounts');
    Route::apiResource('cycle-profit-shares', CycleProfitShareController::class);
    Route::apiResource('expense-items', ExpenseItemController::class);
    Route::apiResource('expenses', ExpenseController::class);
    Route::apiResource('results', ResultController::class);
    Route::apiResource('stocks', StockController::class);
    Route::apiResource('local-buys', LocalBuyController::class);
});

// Marketplace, Deals & Payments
Route::get('listings/{listing}/photo', [\App\Http\Controllers\HarvestListingController::class, 'photo']);
Route::middleware('auth:sanctum')->group(function () {
    Route::post('harvest-forecasts', [\App\Http\Controllers\HarvestListingController::class, 'forecast']);
    Route::delete('harvest-forecasts/{listing}', [\App\Http\Controllers\HarvestListingController::class, 'closeForecast']);
    Route::post('listings/{listing}/interest', [\App\Http\Controllers\HarvestListingController::class, 'interest']);
    Route::post('listings/{listing}/photo', [\App\Http\Controllers\HarvestListingController::class, 'uploadPhoto']);
});
Route::apiResource('listings', ListingController::class)->only(['index', 'show']);
Route::middleware(['auth:sanctum', SellerWorkspace::class])->group(function () {
    Route::get('listings/{listing}/matchmaker', [ListingController::class, 'matchmaker']);
    Route::post('listings', [ListingController::class, 'store']);
    Route::match(['put', 'patch'], 'listings/{listing}', [ListingController::class, 'update']);
    Route::delete('listings/{listing}', [ListingController::class, 'destroy']);
});
Route::patch('offers/{offer}/matchmaker', [OfferController::class, 'updateMatchmakerExpenses'])->middleware('auth:sanctum');
Route::apiResource('offers', OfferController::class)->middleware('auth:sanctum');
Route::apiResource('deals', DealController::class)->middleware(['auth:sanctum', TransactionAccess::class]);
Route::apiResource('deal-deliveries', DealDeliveryController::class)
    ->parameters(['deal-deliveries' => 'dealDelivery'])->middleware(['auth:sanctum', TransactionAccess::class]);
Route::apiResource('deal-installments', DealInstallmentController::class)
    ->parameters(['deal-installments' => 'dealInstallment'])->middleware(['auth:sanctum', TransactionAccess::class]);
Route::apiResource('adjustments', AdjustmentController::class)->middleware(['auth:sanctum', TransactionAccess::class]);
Route::apiResource('deal-inspections', DealInspectionController::class)->middleware(['auth:sanctum', TransactionAccess::class]);
Route::apiResource('payments', PaymentController::class)->middleware(['auth:sanctum', TransactionAccess::class]);
Route::patch('payments/{payment}/confirm-receipt', [PaymentController::class, 'confirmReceipt'])
    ->middleware(['auth:sanctum', TransactionAccess::class]);

// Messaging & Communication
Route::apiResource('chats', ChatController::class)->middleware('auth:sanctum');


/*
|--------------------------------------------------------------------------
| Admin Reference / Verification / Notification APIs
|--------------------------------------------------------------------------
*/
Route::middleware('auth:sanctum')->group(function () {
    Route::get('discount-verifications', [DiscountVerificationController::class, 'index']);
    Route::post('discount-verifications', [DiscountVerificationController::class, 'store']);
    Route::get('discount-verifications/{discountVerification}', [DiscountVerificationController::class, 'show']);
    Route::patch('discount-verifications/{discountVerification}/review', [DiscountVerificationController::class, 'review']);
    Route::delete('discount-verifications/{discountVerification}', [DiscountVerificationController::class, 'destroy']);

    Route::get('notifications', [AppNotificationController::class, 'index']);
    Route::post('notifications', [AppNotificationController::class, 'store']);
    Route::patch('notifications/{appNotification}/read', [AppNotificationController::class, 'markRead']);
    Route::delete('notifications/{appNotification}', [AppNotificationController::class, 'destroy']);
});

Route::get('production-templates', [ProductionTemplateController::class, 'index']);
Route::get('production-templates/{productionTemplate}', [ProductionTemplateController::class, 'show']);
Route::middleware('auth:sanctum')->group(function () {
    Route::post('production-templates', [ProductionTemplateController::class, 'store']);
    Route::match(['put','patch'], 'production-templates/{productionTemplate}', [ProductionTemplateController::class, 'update']);
    Route::delete('production-templates/{productionTemplate}', [ProductionTemplateController::class, 'destroy']);
});

Route::get('harvest-yield-references', [HarvestYieldReferenceController::class, 'index']);
Route::get('harvest-yield-references/{harvestYieldReference}', [HarvestYieldReferenceController::class, 'show']);
Route::get('yield-forecast-settings', [YieldForecastSettingController::class, 'show']);
Route::put('yield-forecast-settings', [YieldForecastSettingController::class, 'update'])
    ->middleware(['auth:sanctum', 'can:administer-accounts']);
Route::middleware('auth:sanctum')->group(function () {
    Route::post('harvest-yield-references/import', [HarvestYieldReferenceController::class, 'importCsv']);
    Route::post('harvest-yield-references', [HarvestYieldReferenceController::class, 'store']);
    Route::match(['put','patch'], 'harvest-yield-references/{harvestYieldReference}', [HarvestYieldReferenceController::class, 'update']);
    Route::patch('harvest-yield-references/{harvestYieldReference}/validate', [HarvestYieldReferenceController::class, 'validateReference']);
    Route::delete('harvest-yield-references/{harvestYieldReference}', [HarvestYieldReferenceController::class, 'destroy']);
});