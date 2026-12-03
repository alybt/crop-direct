<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SellerCode extends Model
{
    protected $fillable = [
        'issuer_id',
        'recipient_user_id',
        'code_hash',
        'expires_at',
        'redeemed_at',
    ];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'redeemed_at' => 'datetime',
        ];
    }
}
