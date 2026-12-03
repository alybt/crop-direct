<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive schema updates for the revised CropDirect sign-up process.
     * Existing columns (such as tin_dti_number) are preserved for compatibility.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'farm_name')) {
                $table->string('farm_name', 150)->nullable()->after('company_name');
            }
            if (! Schema::hasColumn('users', 'registration_number')) {
                $table->string('registration_number', 100)->nullable()->after('business_type');
            }
            if (! Schema::hasColumn('users', 'tin')) {
                $table->string('tin', 100)->nullable()->after('registration_number');
            }
            if (! Schema::hasColumn('users', 'trust_badge')) {
                $table->string('trust_badge', 50)->nullable()->after('verification');
            }
            if (! Schema::hasColumn('users', 'verification_reason')) {
                $table->text('verification_reason')->nullable()->after('trust_badge');
            }
            if (! Schema::hasColumn('users', 'invited_branch_id')) {
                $table->foreignId('invited_branch_id')
                    ->nullable()
                    ->after('verification_reason')
                    ->constrained('branches')
                    ->nullOnDelete();
            }
            if (! Schema::hasColumn('users', 'upgraded_to_business_at')) {
                $table->timestamp('upgraded_to_business_at')->nullable()->after('invited_branch_id');
            }
        });

        Schema::table('branches', function (Blueprint $table) {
            if (! Schema::hasColumn('branches', 'invitation_code')) {
                $table->string('invitation_code', 32)->nullable()->unique()->after('address');
            }
            if (! Schema::hasColumn('branches', 'invitation_expires_at')) {
                $table->timestamp('invitation_expires_at')->nullable()->after('invitation_code');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'invited_branch_id')) {
                $table->dropConstrainedForeignId('invited_branch_id');
            }

            $columns = array_values(array_filter([
                'farm_name',
                'registration_number',
                'tin',
                'trust_badge',
                'verification_reason',
                'upgraded_to_business_at',
            ], fn (string $column) => Schema::hasColumn('users', $column)));

            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });

        Schema::table('branches', function (Blueprint $table) {
            if (Schema::hasColumn('branches', 'invitation_code')) {
                $table->dropUnique(['invitation_code']);
                $table->dropColumn('invitation_code');
            }
            if (Schema::hasColumn('branches', 'invitation_expires_at')) {
                $table->dropColumn('invitation_expires_at');
            }
        });
    }
};
