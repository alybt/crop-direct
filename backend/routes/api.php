<?php

use Illuminate\Support\Facades\Route;

// Import all 17 controllers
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


// Users & Identity
Route::apiResource('users', UserController::class);
Route::apiResource('documents', DocumentController::class);

// Farming Setup & Cycles
Route::apiResource('crops', CropController::class);
Route::apiResource('workers', WorkerController::class);
Route::apiResource('cycles', CycleController::class);
Route::apiResource('cycle-calculators', CycleCalculatorController::class);

// Financials, Expenses & Harvest
Route::apiResource('expenses', ExpenseController::class);
Route::apiResource('results', ResultController::class);
Route::apiResource('stocks', StockController::class);
Route::apiResource('local-buys', LocalBuyController::class);

// Marketplace, Deals & Payments
Route::apiResource('listings', ListingController::class);
Route::apiResource('offers', OfferController::class);
Route::apiResource('deals', DealController::class);
Route::apiResource('adjustments', AdjustmentController::class);
Route::apiResource('deal-inspections', DealInspectionController::class);
Route::apiResource('payments', PaymentController::class);

// Messaging & Chats
Route::apiResource('chats', ChatController::class);

?>