<?php

use App\Services\InstallmentInterestService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('deals:generate-interest', function (InstallmentInterestService $interest): void {
    $changed = $interest->syncAllDue();
    $this->info("Reconciled {$changed} Interest entries.");
})->purpose('Add due monthly Interest entries to installment deals.');

Schedule::command('deals:generate-interest')
    ->hourly()
    ->name('generate-due-installment-interest');
