<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Document extends Model
{
    use HasFactory;

    protected $table = 'documents';

    public $timestamps = false;

    protected $fillable = [
        'user_id',
        'document_type',
        'document_category',
        'notes',
        'file_path',
        'original_name',
        'mime_type',
        'file_size',
        'status',
        'verified_at',
        'uploaded_at',
        'document_path',
    ];

    protected $hidden = ['file_path', 'document_path'];

    protected $appends = ['has_file', 'has_image'];

    protected function casts(): array
    {
        return [
            'file_size' => 'integer',
            'verified_at' => 'datetime',
            'uploaded_at' => 'datetime',
        ];
    }

    public function getHasFileAttribute(): bool
    {
        return ! empty($this->file_path);
    }

    public function getHasImageAttribute(): bool
    {
        return filled($this->document_path);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
