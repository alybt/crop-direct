<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Deal extends Model
{
    protected $table = 'deals';

    protected $fillable = [
        'offer_id',
        'agreed_price_per_kg',
        'agree_price_per_kg',
        'delivery_date',
        'status',
    ];

    public function offer()
    {
        return $this->belongsTo(Offer::class, 'offer_id');
    }

    public function adjustments()
    {
        return $this->hasMany(Adjustment::class, 'deal_id');
    }

    public function dealInspections()
    {
        return $this->hasMany(DealInspection::class, 'deal_id');
    }
}

?>

