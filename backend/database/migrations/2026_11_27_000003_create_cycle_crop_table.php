<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * One production cycle can now carry several crops, each with its own
 * tree/plant quantity. The legacy cycles.crop_id and cycles.tree_count stay
 * in place so existing API clients and reports keep working.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('cycle_crop')) {
            return;
        }

        Schema::create('cycle_crop', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cycle_id')->constrained('cycles')->cascadeOnDelete();
            $table->foreignId('crop_id')->constrained('crops')->restrictOnDelete();
            $table->integer('quantity')->nullable();
            $table->timestamps();
            $table->unique(['cycle_id', 'crop_id']);
        });

        // Backfill so existing cycles are readable through the new relation.
        foreach (DB::table('cycles')->select('id', 'crop_id', 'tree_count')->get() as $cycle) {
            if (! $cycle->crop_id) {
                continue;
            }

            DB::table('cycle_crop')->insert([
                'cycle_id' => $cycle->id,
                'crop_id' => $cycle->crop_id,
                'quantity' => $cycle->tree_count,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('cycle_crop');
    }
};
