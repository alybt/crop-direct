<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $businessesByOwner = DB::table('farm_businesses')
            ->get(['id', 'owner_user_id'])
            ->groupBy('owner_user_id');

        foreach ($businessesByOwner as $ownerId => $businesses) {
            if ($businesses->count() !== 1) {
                continue;
            }

            DB::table('branches')
                ->where('owner_id', $ownerId)
                ->whereNull('farm_business_id')
                ->update(['farm_business_id' => $businesses->first()->id]);
        }
    }

    public function down(): void
    {
        // Keep the associations; branches may have been created since this migration ran.
    }
};
