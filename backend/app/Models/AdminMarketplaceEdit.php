<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdminMarketplaceEdit extends Model
{
    protected $fillable = [
        'target_type',
        'target_id',
        'action',
        'old_values',
        'new_values',
        'reason',
        'edited_by',
        'editor_name',
    ];

    protected function casts(): array
    {
        return [
            'old_values' => 'array',
            'new_values' => 'array',
        ];
    }

    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'edited_by');
    }
}
