<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Adds private file upload metadata and document classification to documents.
     */
    public function up(): void
    {
        Schema::table('documents', function (Blueprint $table) {
            if (! Schema::hasColumn('documents', 'document_category')) {
                $table->string('document_category', 50)->nullable()->after('document_type');
            }
            if (! Schema::hasColumn('documents', 'notes')) {
                $table->string('notes', 255)->nullable()->after('document_category');
            }
            if (! Schema::hasColumn('documents', 'file_path')) {
                $table->string('file_path', 255)->nullable()->after('notes');
            }
            if (! Schema::hasColumn('documents', 'original_name')) {
                $table->string('original_name', 255)->nullable()->after('file_path');
            }
            if (! Schema::hasColumn('documents', 'mime_type')) {
                $table->string('mime_type', 100)->nullable()->after('original_name');
            }
            if (! Schema::hasColumn('documents', 'file_size')) {
                $table->unsignedBigInteger('file_size')->nullable()->after('mime_type');
            }
            if (! Schema::hasColumn('documents', 'uploaded_at')) {
                $table->timestamp('uploaded_at')->nullable()->after('verified_at');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('documents', function (Blueprint $table) {
            $columns = array_values(array_filter([
                'document_category',
                'notes',
                'file_path',
                'original_name',
                'mime_type',
                'file_size',
                'uploaded_at',
            ], fn (string $column) => Schema::hasColumn('documents', $column)));

            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
