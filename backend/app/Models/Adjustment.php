<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Adjustment extends Model
{
    protected $table = 'adjustments';

    protected $fillable = [
        'deal_id',
        'original_price',
        'revised_price',
        'reason',
    ];

    public function deal()
    {
        return $this->belongsTo(Deal::class, 'deal_id');
    }
}

?>