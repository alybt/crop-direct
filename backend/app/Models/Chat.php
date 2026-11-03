<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Chat extends Model
{
    use HasFactory;

    protected $table = 'chats';

    public $timestamps = false;

    protected $fillable = [
        'from_id',
        'to_id',
        'messages',
        'time_stamp',
        'seen',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'time_stamp' => 'datetime',
            'seen' => 'boolean',
        ];
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'from_id');
    }

    public function receiver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'to_id');
    }
}
