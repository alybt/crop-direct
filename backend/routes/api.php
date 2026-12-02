<?php

use Illuminate\Support\Facades\Route;

use App\Http\Controllers\AuthController;
use App\Http\Controllers\BranchController;
use App\Http\Controllers\PasswordResetController;
use App\Http\Controllers\VerificationController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\DocumentController;
use App\Http\Controllers\CropController;
use App\Http\Controllers\CropCategoryController;
use App\Http\Controllers\CropVarietyController;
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
| Authentication Routes
|--------------------------------------------------------------------------
*/
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');

// Social sign-in (Google, etc.) — the frontend completes OAuth with Supabase
// Auth and exchanges the resulting access token here for a Sanctum token.
Route::post('/auth/social', [AuthController::class, 'socialLogin'])->middleware('throttle:10,1');

// Email + SMS verification, including passwordless (code-only) sign-in.
Route::post('/otp/request', [VerificationController::class, 'requestOtpLogin'])->middleware('throttle:5,1');
Route::post('/otp/verify', [VerificationController::class, 'verifyOtpLogin'])->middleware('throttle:10,1');
Route::post('/verification/login', [VerificationController::class, 'verifyLogin'])->middleware('throttle:10,1');
Route::post('/verification/resend', [VerificationController::class, 'resend'])->middleware('throttle:10,1');

Route::post('/password/forgot', [PasswordResetController::class, 'forgot'])->middleware('throttle:5,1');
Route::post('/password/reset', [PasswordResetController::class, 'reset'])->middleware('throttle:10,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/user', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::patch('/user/active-role', [AuthController::class, 'switchRole']);
    Route::post('/seller-application', [SellerApplicationController::class, 'store']);

    // Role assignments (buyer/seller -> business owner or manager via referral)
    Route::get('/my-roles', [RoleAssignmentController::class, 'myRoles']);
    Route::post('/role-applications/business-owner', [RoleAssignmentController::class, 'applyBusinessOwner']);
    Route::post('/role-applications/manager', [RoleAssignmentController::class, 'applyManager']);

    // Business owner management
    Route::get('/my-businesses', [FarmBusinessController::class, 'myBusinesses']);
    Route::post('/farm-businesses', [FarmBusinessController::class, 'store']);
    Route::get('/farm-businesses/{farmBusiness}', [FarmBusinessController::class, 'show']);
    Route::get('/farm-businesses/{farmBusiness}/workers', [FarmBusinessController::class, 'workers']);
    Route::post('/farm-businesses/{farmBusiness}/workers', [FarmBusinessController::class, 'addWorker']);

    // Yield prediction / logs
    Route::get('/farm-plantings/{farmPlanting}/yield-logs', [FarmPlantingYieldLogController::class, 'index']);
    Route::post('/farm-plantings/{farmPlanting}/predict-yield', [FarmPlantingYieldLogController::class, 'predict']);
    Route::post('/farm-plantings/{farmPlanting}/yield-logs', [FarmPlantingYieldLogController::class, 'store']);

    Route::middleware('can:administer-accounts')->group(function () {
        Route::get('/seller-applications', [SellerApplicationController::class, 'index']);
        Route::patch('/seller-applications/{user}', [SellerApplicationController::class, 'review']);
        Route::get('/seller-applications/{user}/document', [SellerApplicationController::class, 'document']);
        Route::get('/role-assignments', [RoleAssignmentController::class, 'index']);
        Route::patch('/role-assignments/{roleUser}', [RoleAssignmentController::class, 'review']);
    });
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
Route::get('chats/conversation/{userOne}/{userTwo}', [ChatController::class, 'conversation']);
Route::post('chats/seen/{fromId}/{toId}', [ChatController::class, 'markAsSeen']);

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
| Payment receipts (photos or PDFs) can be attached when a payment is recorded
| or added later to an existing ledger entry.
*/

/*
|--------------------------------------------------------------------------
| PayRex Payment Routes
|--------------------------------------------------------------------------
*/
// PayRex calls this directly with a signed payload, so it stays outside auth.
Route::post('payrex/webhook', [PayrexController::class, 'webhook']);

/*
|--------------------------------------------------------------------------
| Core API Resource Routes
|--------------------------------------------------------------------------
*/
Route::apiResource('users', UserController::class)->except(['destroy'])->middleware('auth:sanctum');
Route::apiResource('branches', BranchController::class)->middleware('auth:sanctum');
Route::post('documents', [DocumentController::class, 'store']);
Route::apiResource('documents', DocumentController::class)->except(['store'])->middleware('auth:sanctum');

// Farming Setup & Cycles
Route::apiResource('crops', CropController::class);
Route::apiResource('crop-categories', CropCategoryController::class)->parameters(['crop-categories' => 'cropCategory']);
Route::apiResource('crop-varieties', CropVarietyController::class)->parameters(['crop-varieties' => 'cropVariety']);
Route::apiResource('workers', WorkerController::class)
    ->middleware(['auth:sanctum', 'can:manage-workers']);
Route::middleware(['auth:sanctum', SellerWorkspace::class])->group(function () {
    Route::apiResource('cycles', CycleController::class);
    Route::post('cycles/{cycle}/production-stages/{stage}', [ProductionStageController::class, 'update']);
    Route::apiResource('cycle-calculators', CycleCalculatorController::class);
    Route::apiResource('cycle-metrics', CycleMetricController::class);
    Route::apiResource('cycle-profit-shares', CycleProfitShareController::class);
    Route::apiResource('expense-items', ExpenseItemController::class);
    Route::apiResource('expenses', ExpenseController::class);
    Route::apiResource('results', ResultController::class);
    Route::apiResource('stocks', StockController::class);
    Route::apiResource('local-buys', LocalBuyController::class);
    Route::apiResource('listings', ListingController::class)->except(['index', 'show']);
});

// Financials, Expenses & Harvest

// Marketplace, Deals & Payments
Route::apiResource('listings', ListingController::class)->only(['index', 'show']);
Route::middleware('auth:sanctum')->group(function () {
    Route::post('listings', [ListingController::class, 'store']);
    Route::match(['put', 'patch'], 'listings/{listing}', [ListingController::class, 'update']);
    Route::delete('listings/{listing}', [ListingController::class, 'destroy']);
});
Route::apiResource('offers', OfferController::class)->middleware('auth:sanctum');
Route::apiResource('deals', DealController::class);
Route::apiResource('deal-deliveries', DealDeliveryController::class)
    ->parameters(['deal-deliveries' => 'dealDelivery']);
Route::apiResource('deal-installments', DealInstallmentController::class)
    ->parameters(['deal-installments' => 'dealInstallment']);
Route::apiResource('adjustments', AdjustmentController::class);
Route::apiResource('deal-inspections', DealInspectionController::class);
Route::apiResource('payments', PaymentController::class);

// Messaging & Communication
Route::apiResource('chats', ChatController::class);
