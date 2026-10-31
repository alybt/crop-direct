<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CycleCalculator extends Model
{
    protected $table = 'cycle_calculators';
    protected $fillable = [
        'cycle_id', 'desired_profit', 'expected_yield_kg', 
        'target_selling_price_per_kg', 'projected_roi_percentage'
    ];
    public $timestamps = false;

    public function cycle() {
        return $this->belongsTo(Cycle::class);
    }
}

?>