<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Listing extends Model
{
    protected $table = 'listings';

    protected $fillable = [
        'stock_id',
        'quantity_kg',
        'asking_price_per_kg',
        'is_transportation_avail',
        'status',
    ];

    public function stock()
    {
        return $this->belongsTo(Stock::class, 'stock_id');
    }

    public function offers()
    {
        return $this->hasMany(Offer::class, 'listing_id');
    }
}

?>