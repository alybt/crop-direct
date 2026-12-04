<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    private const PROFILE_COLUMNS = [
        'company_name',
        'business_type',
        'tin_dti_number',
        'street',
        'barangay',
        'city_municipality',
        'province',
        'region',
        'postal_code',
    ];

    public function up(): void
    {
        Schema::table('farm_businesses', function (Blueprint $table) {
            $table->dropForeign(['owner_user_id']);
        });

        Schema::table('farm_businesses', function (Blueprint $table) {
            $table->string('business_type', 100)->nullable();
            $table->string('tin_dti_number', 100)->nullable();
            $table->string('street', 255)->nullable();
            $table->string('barangay', 100)->nullable();
            $table->string('region', 100)->nullable();
            $table->string('postal_code', 20)->nullable();
            $table->unsignedBigInteger('owner_user_id')->nullable()->change();
            $table->foreign('owner_user_id')->references('id')->on('users')->nullOnDelete();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('company_id')->nullable()->constrained('farm_businesses')->nullOnDelete();
        });

        $profiles = DB::table('users')->orderBy('id')->get();
        foreach ($profiles as $user) {
            $profile = [
                'business_name' => trim((string) $user->company_name),
                'business_type' => $user->business_type,
                'tin_dti_number' => $user->tin_dti_number,
                'street' => $user->street,
                'barangay' => $user->barangay,
                'municipality' => $user->city_municipality,
                'province' => $user->province,
                'region' => $user->region,
                'postal_code' => $user->postal_code,
            ];
            $profileExists = $profile['business_name'] !== '';

            $businessId = DB::table('farm_businesses')
                ->where('owner_user_id', $user->id)
                ->value('id');

            if (! $businessId) {
                $approvedBusinessIds = DB::table('role_user')
                    ->join('roles', 'roles.id', '=', 'role_user.role_id')
                    ->where('role_user.user_id', $user->id)
                    ->where('role_user.status', 'approved')
                    ->whereIn('roles.name', ['business_owner', 'manager'])
                    ->whereNotNull('role_user.business_id')
                    ->distinct()
                    ->pluck('role_user.business_id');

                if ($approvedBusinessIds->count() === 1) {
                    $businessId = $approvedBusinessIds->first();
                }
            }

            if (! $businessId && $profileExists) {
                $matches = DB::table('farm_businesses')
                    ->whereRaw('LOWER(business_name) = ?', [mb_strtolower($profile['business_name'])])
                    ->whereRaw('LOWER(COALESCE(municipality, \'\')) = ?', [mb_strtolower((string) $profile['municipality'])])
                    ->whereRaw('LOWER(COALESCE(province, \'\')) = ?', [mb_strtolower((string) $profile['province'])])
                    ->pluck('id');

                if ($matches->count() === 1) {
                    $businessId = $matches->first();
                }
            }

            if (! $businessId && $profileExists) {
                $businessId = DB::table('farm_businesses')->insertGetId([
                    'owner_user_id' => null,
                    ...$profile,
                    'referral_code' => strtoupper(Str::random(10)),
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            } elseif ($businessId && $profileExists) {
                $business = DB::table('farm_businesses')->where('id', $businessId)->first();
                $isOwnerProfile = (int) $business?->owner_user_id === (int) $user->id;
                $isEmptyProfile = $business && collect([
                    $business->business_type,
                    $business->tin_dti_number,
                    $business->street,
                    $business->barangay,
                    $business->region,
                    $business->postal_code,
                ])->every(fn ($value) => $value === null);

                if ($isOwnerProfile || $isEmptyProfile) {
                    DB::table('farm_businesses')->where('id', $businessId)->update([
                        ...$profile,
                        'updated_at' => now(),
                    ]);
                }
            }

            if ($businessId) {
                DB::table('users')->where('id', $user->id)->update(['company_id' => $businessId]);
            }
        }

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(self::PROFILE_COLUMNS);
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('company_name', 150)->nullable();
            $table->string('business_type', 100)->nullable();
            $table->string('tin_dti_number', 100)->nullable();
            $table->string('street', 255)->nullable();
            $table->string('barangay', 100)->nullable();
            $table->string('city_municipality', 100)->nullable();
            $table->string('province', 100)->nullable();
            $table->string('region', 100)->nullable();
            $table->string('postal_code', 20)->nullable();
        });

        DB::table('users')
            ->join('farm_businesses', 'farm_businesses.id', '=', 'users.company_id')
            ->update([
                'users.company_name' => DB::raw('farm_businesses.business_name'),
                'users.business_type' => DB::raw('farm_businesses.business_type'),
                'users.tin_dti_number' => DB::raw('farm_businesses.tin_dti_number'),
                'users.street' => DB::raw('farm_businesses.street'),
                'users.barangay' => DB::raw('farm_businesses.barangay'),
                'users.city_municipality' => DB::raw('farm_businesses.municipality'),
                'users.province' => DB::raw('farm_businesses.province'),
                'users.region' => DB::raw('farm_businesses.region'),
                'users.postal_code' => DB::raw('farm_businesses.postal_code'),
            ]);

        foreach (DB::table('farm_businesses')->whereNull('owner_user_id')->get(['id']) as $business) {
            $userId = DB::table('users')->where('company_id', $business->id)->value('id');
            if ($userId) {
                DB::table('farm_businesses')->where('id', $business->id)->update(['owner_user_id' => $userId]);
            }
        }

        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('company_id');
        });

        Schema::table('farm_businesses', function (Blueprint $table) {
            $table->dropColumn([
                'business_type',
                'tin_dti_number',
                'street',
                'barangay',
                'region',
                'postal_code',
            ]);
        });
    }
};
