<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('users')
            ->join('seller_applications', 'seller_applications.user_id', '=', 'users.id')
            ->where('users.role', 'manager')
            ->where('seller_applications.status', 'approved')
            ->select('users.id')
            ->chunkById(500, function ($users) {
                DB::table('user_role_grants')->insertOrIgnore($users->map(fn ($user) => [
                    'user_id' => $user->id,
                    'role' => 'buyer',
                ])->all());
            }, 'users.id', 'id');
    }

    public function down(): void
    {
        // Keep granted Buyer access and any Buyer activity created since the backfill.
    }
};
