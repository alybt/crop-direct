<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->string('active_role', 50)->nullable());
        Schema::create('user_role_grants', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('role', 50);
            $table->primary(['user_id', 'role']);
        });
        Schema::create('seller_applications', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $table->string('status', 20);
            $table->string('document_type', 100)->nullable();
            $table->string('document_path')->nullable();
            $table->string('reason', 1000)->nullable();
            $table->timestamps();
        });

        DB::table('users')->where('role', 'manager')->where('verification', 'verified')
            ->select('id')->chunkById(500, function ($users) {
                DB::table('seller_applications')->insert($users->map(fn ($user) => [
                    'user_id' => $user->id,
                    'status' => 'approved',
                ])->all());
            });
    }

    public function down(): void
    {
        Schema::dropIfExists('seller_applications');
        Schema::dropIfExists('user_role_grants');
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('active_role'));
    }
};
