<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->scoped(\App\Services\TrustedDeviceService::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Gate::define('manage-workers', fn (User $user): bool => $user->actingAsSeller());
        Gate::define('administer-accounts', fn (User $user): bool => $user->activeRole() === 'admin');
    }
}
