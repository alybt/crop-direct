<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LocalBuy extends Model
{
    protected $table = 'local_buys';

    protected $fillable = [
        'stock_id',
        'quantity',
        'price_per_kg',
    ];

    public function stock()
    {
        return $this->belongsTo(Stock::class, 'stock_id');
    }
}

?>