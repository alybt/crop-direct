<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Crop extends Model
{
    protected $table = 'crops';

    protected $fillable = [
        'crop_name',
    ];

    public function cycles()
    {
        return $this->hasMany(Cycle::class, 'crop_id');
    }
}

?>