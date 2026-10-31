<?php 

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Worker extends Model
{
    protected $table = 'workers';

    protected $fillable = [
        'name',
        'salary',
    ];

    public function expenses()
    {
        return $this->hasMany(Expense::class, 'worker_id');
    }
}

?> 