<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Payment extends Model
{
    protected $table = 'payments';

    protected $fillable = [
        'deal_id_local_id',
        'payment_type',
        'amount',
        'paid_in',
        'paid_at',
    ];

    public function deal()
    {
        return $this->belongsTo(Deal::class, 'deal_id_local_id');
    }
}


?>