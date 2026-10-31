<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Offer extends Model
{
    protected $table = 'offers';

    protected $fillable = [
        'buyer_id',
        'listing_id',
        'offered_price_per_kg',
        'valid_until',
        'password',
        'role',
        'status',
        'verification',
    ];

    protected $hidden = [
        'password',
    ];

    public function buyer()
    {
        return $this->belongsTo(User::class, 'buyer_id');
    }

    public function listing()
    {
        return $this->belongsTo(Listing::class, 'listing_id');
    }

    public function deals()
    {
        return $this->hasMany(Deal::class, 'offer_id');
    }
}

?>