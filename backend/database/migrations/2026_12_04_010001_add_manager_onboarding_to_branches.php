<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::table('branches')->whereNotNull('manager_id')->groupBy('manager_id')
            ->havingRaw('COUNT(*) > 1')->get(['manager_id'])->isNotEmpty()) {
            throw new RuntimeException('Resolve duplicate active Manager assignments before migrating.');
        }

        Schema::table('branches', function (Blueprint $table) {
            $table->unique('manager_id', 'branches_unique_active_manager');
            $table->boolean('manager_can_sell')->default(false);
        });

        Schema::table('role_user', function (Blueprint $table) {
            $table->foreignId('branch_id')->nullable()->constrained()->restrictOnDelete();
            $table->unsignedTinyInteger('pending_manager')->nullable();
            $table->unique(['user_id', 'branch_id', 'pending_manager'], 'role_user_pending_manager_unique');
        });
        Schema::table('role_user', function (Blueprint $table) {
            $table->dropUnique('role_user_unique_assignment');
        });

        Schema::create('manager_invitations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->restrictOnDelete();
            $table->foreignId('issued_by')->constrained('users')->restrictOnDelete();
            $table->string('recipient_email', 255);
            $table->string('token_hash', 64)->unique();
            $table->dateTime('expires_at');
            $table->dateTime('accepted_at')->nullable();
            $table->dateTime('revoked_at')->nullable();
            $table->timestamps();
        });

        Schema::create('branch_manager_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->restrictOnDelete();
            $table->foreignId('manager_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->string('event', 32);
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Manager onboarding history requires a reviewed forward repair.');
    }
};
