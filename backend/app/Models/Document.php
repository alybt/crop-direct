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
        'status',
        'verified_at',
        'document_path',
    ];

    protected $hidden = ['document_path'];

    protected $appends = ['has_image'];

    protected function casts(): array
    {
        return [
            'verified_at' => 'datetime',
        ];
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
