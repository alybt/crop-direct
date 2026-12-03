<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // branches: add farm_business_id
        Schema::table('branches', function (Blueprint $table) {
            if (!Schema::hasColumn('branches', 'farm_business_id')) {
                $table->foreignId('farm_business_id')->nullable()->after('id')->constrained('farm_businesses')->cascadeOnDelete();
            }
        });

        // crops: add 2_table.sql columns
        Schema::table('crops', function (Blueprint $table) {
            if (!Schema::hasColumn('crops', 'crop_variety_id')) {
                $table->foreignId('crop_variety_id')->nullable()->after('crop_category_id')->constrained('crop_varieties')->nullOnDelete();
            }
            if (!Schema::hasColumn('crops', 'calculation_model_id')) {
                $table->foreignId('calculation_model_id')->nullable()->after('crop_variety_id')->constrained('yield_calculation_models')->nullOnDelete();
            }
            if (!Schema::hasColumn('crops', 'local_name')) {
                $table->string('local_name', 255)->nullable()->after('scientific_name');
            }
            if (!Schema::hasColumn('crops', 'family')) {
                $table->string('family', 255)->nullable()->after('local_name');
            }
            if (!Schema::hasColumn('crops', 'growth_habit')) {
                $table->string('growth_habit', 100)->nullable()->after('harvest_model');
            }
            if (!Schema::hasColumn('crops', 'life_cycle')) {
                $table->string('life_cycle', 100)->nullable()->after('growth_habit');
            }
            if (!Schema::hasColumn('crops', 'description')) {
                $table->text('description')->nullable()->after('life_cycle');
            }
            if (!Schema::hasColumn('crops', 'image_path')) {
                $table->string('image_path', 255)->nullable()->after('description');
            }
            if (!Schema::hasColumn('crops', 'is_active')) {
                $table->boolean('is_active')->default(true)->after('image_path');
            }
        });

        // cycles: add farm_planting_id and relax crop/farmer to nullable per 2_table.sql
        Schema::table('cycles', function (Blueprint $table) {
            if (!Schema::hasColumn('cycles', 'farm_planting_id')) {
                $table->foreignId('farm_planting_id')->nullable()->after('id')->constrained('farm_plantings')->cascadeOnDelete();
            }
        });

        // farm_plantings.cycle_id FK (deferred because cycles table existed first)
        Schema::table('farm_plantings', function (Blueprint $table) {
            $table->foreign('cycle_id', 'fk_plantings_cycle')->references('id')->on('cycles')->nullOnDelete();
        });

        // listings/local_buys: add yield_log_id for 2_table.sql alignment
        Schema::table('listings', function (Blueprint $table) {
            if (!Schema::hasColumn('listings', 'yield_log_id')) {
                $table->foreignId('yield_log_id')->nullable()->after('stock_id')->constrained('farm_planting_yield_logs')->cascadeOnDelete();
            }
        });
        if (Schema::hasColumn('listings', 'stock_id')) {
            Schema::table('listings', function (Blueprint $table) {
                $table->unsignedBigInteger('stock_id')->nullable()->change();
            });
        }

        Schema::table('local_buys', function (Blueprint $table) {
            if (!Schema::hasColumn('local_buys', 'yield_log_id')) {
                $table->foreignId('yield_log_id')->nullable()->after('stock_id')->constrained('farm_planting_yield_logs')->cascadeOnDelete();
            }
        });
        if (Schema::hasColumn('local_buys', 'stock_id')) {
            Schema::table('local_buys', function (Blueprint $table) {
                $table->unsignedBigInteger('stock_id')->nullable()->change();
            });
        }

        // deal_installments: timestamps per 2_table.sql
        Schema::table('deal_installments', function (Blueprint $table) {
            if (!Schema::hasColumn('deal_installments', 'created_at')) {
                $table->timestamps();
            }
        });
    }

    public function down(): void
    {
        Schema::table('deal_installments', function (Blueprint $table) {
            if (Schema::hasColumn('deal_installments', 'created_at')) {
                $table->dropTimestamps();
            }
        });

        Schema::table('local_buys', function (Blueprint $table) {
            if (Schema::hasColumn('local_buys', 'yield_log_id')) {
                $table->dropConstrainedForeignId('yield_log_id');
            }
        });

        Schema::table('listings', function (Blueprint $table) {
            if (Schema::hasColumn('listings', 'yield_log_id')) {
                $table->dropConstrainedForeignId('yield_log_id');
            }
        });

        Schema::table('farm_plantings', function (Blueprint $table) {
            $table->dropForeign('fk_plantings_cycle');
        });

        Schema::table('cycles', function (Blueprint $table) {
            if (Schema::hasColumn('cycles', 'farm_planting_id')) {
                $table->dropConstrainedForeignId('farm_planting_id');
            }
        });

        Schema::table('crops', function (Blueprint $table) {
            foreach (['is_active','image_path','description','life_cycle','growth_habit','family','local_name'] as $col) {
                if (Schema::hasColumn('crops', $col)) $table->dropColumn($col);
            }
            if (Schema::hasColumn('crops', 'calculation_model_id')) $table->dropConstrainedForeignId('calculation_model_id');
            if (Schema::hasColumn('crops', 'crop_variety_id')) $table->dropConstrainedForeignId('crop_variety_id');
        });

        Schema::table('branches', function (Blueprint $table) {
            if (Schema::hasColumn('branches', 'farm_business_id')) {
                $table->dropConstrainedForeignId('farm_business_id');
            }
        });
    }
};
