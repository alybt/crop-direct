<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SellerApplication extends Model
{
    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $fillable = ['status', 'document_type', 'document_path', 'reason'];

    protected $hidden = ['document_path'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
