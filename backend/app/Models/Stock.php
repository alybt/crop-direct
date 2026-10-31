<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Stock extends Model
{
    protected $table = 'stocks';

    protected $fillable = [
        'cycle_id',
        'quantity_harvested_kg',
        'quantity_remaining_kg',
        'quality_grade',
    ];

    public function cycle()
    {
        return $this->belongsTo(Cycle::class, 'cycle_id');
    }

    public function localBuys()
    {
        return $this->hasMany(LocalBuy::class, 'stock_id');
    }

    public function listings()
    {
        return $this->hasMany(Listing::class, 'stock_id');
    }
}

?>