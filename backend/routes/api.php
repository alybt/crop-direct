<?php

use Illuminate\Support\Facades\Route;

use App\Http\Controllers\AuthController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\DocumentController;
use App\Http\Controllers\CropController;
use App\Http\Controllers\WorkerController;
use App\Http\Controllers\CycleController;
use App\Http\Controllers\CycleCalculatorController;
use App\Http\Controllers\ExpenseController;
use App\Http\Controllers\ResultController;
use App\Http\Controllers\StockController;
use App\Http\Controllers\LocalBuyController;
use App\Http\Controllers\ListingController;
use App\Http\Controllers\OfferController;
use App\Http\Controllers\DealController;
use App\Http\Controllers\AdjustmentController;
use App\Http\Controllers\DealInspectionController;
use App\Http\Controllers\PaymentController;
use App\Http\Controllers\ChatController;
use App\Http\Controllers\SellerApplicationController;
use App\Http\Middleware\SellerWorkspace;
use App\Http\Middleware\TransactionAccess;

/*
|--------------------------------------------------------------------------
| Authentication Routes
|--------------------------------------------------------------------------
*/
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/user', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::patch('/user/active-role', [AuthController::class, 'switchRole']);
    Route::post('/seller-application', [SellerApplicationController::class, 'store']);
    Route::middleware('can:administer-accounts')->group(function () {
        Route::get('/seller-applications', [SellerApplicationController::class, 'index']);
        Route::patch('/seller-applications/{user}', [SellerApplicationController::class, 'review']);
        Route::get('/seller-applications/{user}/document', [SellerApplicationController::class, 'document']);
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
| Core API Resource Routes
|--------------------------------------------------------------------------
*/
// Users & Identity
Route::apiResource('users', UserController::class)->only(['index', 'show']);
Route::apiResource('users', UserController::class)->only(['store', 'update'])->middleware('auth:sanctum');
Route::apiResource('documents', DocumentController::class)->middleware('auth:sanctum');

// Farming Setup & Cycles
Route::apiResource('crops', CropController::class);
Route::apiResource('workers', WorkerController::class)
    ->middleware(['auth:sanctum', 'can:manage-workers']);
Route::middleware(['auth:sanctum', SellerWorkspace::class])->group(function () {
    Route::apiResource('cycles', CycleController::class);
    Route::apiResource('cycle-calculators', CycleCalculatorController::class);
    Route::apiResource('expenses', ExpenseController::class);
    Route::apiResource('results', ResultController::class);
    Route::apiResource('stocks', StockController::class);
    Route::apiResource('local-buys', LocalBuyController::class);
    Route::apiResource('listings', ListingController::class)->except(['index', 'show']);
});

// Financials, Expenses & Harvest

// Marketplace, Deals & Payments
Route::apiResource('listings', ListingController::class)->only(['index', 'show']);
Route::apiResource('offers', OfferController::class)->middleware('auth:sanctum');
Route::apiResource('deals', DealController::class)->middleware('auth:sanctum');
Route::middleware(['auth:sanctum', TransactionAccess::class])->group(function () {
    Route::apiResource('adjustments', AdjustmentController::class);
    Route::apiResource('deal-inspections', DealInspectionController::class);
    Route::apiResource('payments', PaymentController::class);
});

// Messaging & Communication
Route::apiResource('chats', ChatController::class);
