<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DealInspection extends Model
{
    protected $table = 'deal_inspections';

    protected $fillable = [
        'deal_id',
        'arrival_date',
        'inspection_status',
        'accepted',
        'status',
    ];

    public function deal()
    {
        return $this->belongsTo(Deal::class, 'deal_id');
    }
}

?>