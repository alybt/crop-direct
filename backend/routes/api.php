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
use App\Http\Controllers\WorkerController;
use App\Http\Controllers\CycleController;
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
});

/*
|--------------------------------------------------------------------------
| Soft Delete Management Routes
|--------------------------------------------------------------------------
*/
Route::middleware('auth:sanctum')->group(function () {
    Route::get('users/trashed', [UserController::class, 'trashed']);
    Route::post('users/{id}/restore', [UserController::class, 'restore']);
    Route::delete('users/{id}/force-delete', [UserController::class, 'forceDelete']);
});

Route::get('cycles/trashed', [CycleController::class, 'trashed']);
Route::post('cycles/{id}/restore', [CycleController::class, 'restore']);
Route::delete('cycles/{id}/force-delete', [CycleController::class, 'forceDelete']);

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
Route::post('cycle-metrics/recalculate/{cycle}', [CycleMetricController::class, 'recalculate']);
Route::post('cycle-profit-shares/initialize/{cycle}', [CycleProfitShareController::class, 'initialize']);

/*
|--------------------------------------------------------------------------
| Deal Resolution Routes
|--------------------------------------------------------------------------
*/
Route::post('deals/{deal}/resolve', [DealController::class, 'resolve']);
Route::post('deals/{deal}/sync-interest', [DealController::class, 'syncInterest']);
Route::post('deals/{deal}/request-refund', [RefundController::class, 'requestRefund']);
Route::post('deals/{deal}/refund', [RefundController::class, 'refund']);

/*
| Payment receipts (photos or PDFs) can be attached when a payment is recorded
| or added later to an existing ledger entry.
*/
Route::post('payments/{payment}/proof', [PaymentController::class, 'uploadProof']);
Route::delete('payments/{payment}/proof', [PaymentController::class, 'removeProof']);

/*
|--------------------------------------------------------------------------
| PayRex Payment Routes
|--------------------------------------------------------------------------
*/
// PayRex calls this directly with a signed payload, so it stays outside auth.
Route::post('payrex/webhook', [PayrexController::class, 'webhook']);
Route::post('deals/{deal}/payrex-checkout', [PayrexController::class, 'checkout']);
Route::post('payrex/checkout/{payment}/confirm', [PayrexController::class, 'confirm'])->whereNumber('payment');

/*
|--------------------------------------------------------------------------
| Core API Resource Routes
|--------------------------------------------------------------------------
*/
// Users & Identity. Staff actions require a token; document submission stays
// public so signup can record a document before verification issues a token.
Route::apiResource('users', UserController::class)->middleware('auth:sanctum');
Route::apiResource('documents', DocumentController::class)->except(['update', 'destroy']);
Route::middleware('auth:sanctum')->group(function () {
    Route::apiResource('documents', DocumentController::class)->only(['update', 'destroy']);
});

// Branches are scoped by the authenticated actor (owner / manager / admin).
Route::apiResource('branches', BranchController::class)->middleware('auth:sanctum');

// Farming Setup & Cycles
Route::apiResource('crops', CropController::class);
Route::apiResource('crop-categories', CropCategoryController::class)
    ->parameters(['crop-categories' => 'cropCategory']);
Route::apiResource('workers', WorkerController::class);
Route::apiResource('cycles', CycleController::class);
Route::apiResource('cycle-calculators', CycleCalculatorController::class);
Route::apiResource('cycle-metrics', CycleMetricController::class);
Route::apiResource('cycle-profit-shares', CycleProfitShareController::class);

// Financials, Expenses & Harvest
Route::apiResource('expenses', ExpenseController::class);
Route::apiResource('expense-items', ExpenseItemController::class);
Route::apiResource('results', ResultController::class);
Route::apiResource('stocks', StockController::class);
Route::apiResource('local-buys', LocalBuyController::class);

// Marketplace, Deals & Payments
Route::apiResource('listings', ListingController::class);
Route::apiResource('offers', OfferController::class);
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
