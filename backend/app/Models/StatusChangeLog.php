<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StatusChangeLog extends Model
{
    use HasFactory;

    protected $table = 'status_change_logs';

    protected $fillable = [
        'entity_type',
        'entity_id',
        'old_status',
        'new_status',
        'changed_by',
        'note',
    ];

    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }
}
