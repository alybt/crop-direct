<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Cycle extends Model
{
    protected $table = 'cycles';

    protected $fillable = [
        'crop_id',
        'farmer_id',
        'total_puhunan',
        'status',
    ];

    public function crop()
    {
        return $this->belongsTo(Crop::class, 'crop_id');
    }

    public function farmer()
    {
        return $this->belongsTo(User::class, 'farmer_id');
    }

    public function expenses()
    {
        return $this->hasMany(Expense::class, 'cycle_id');
    }

    public function results()
    {
        return $this->hasMany(Result::class, 'cycle_id');
    }

    public function stocks()
    {
        return $this->hasMany(Stock::class, 'cycle_id');
    }
}

?>