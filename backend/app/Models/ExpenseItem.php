<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExpenseItem extends Model
{
    use HasFactory;

    protected $table = 'expense_items';

    public $timestamps = false;

    protected $fillable = [
        'expense_id',
        'worker_id',
        'expense_date',
        'category',
        'description',
        'qty',
        'unit_price',
        'total_amount',
    ];

    protected function casts(): array
    {
        return [
            'expense_date' => 'date',
            'qty' => 'decimal:2',
            'unit_price' => 'decimal:2',
            'total_amount' => 'decimal:2',
        ];
    }

    public function expense(): BelongsTo
    {
        return $this->belongsTo(Expense::class, 'expense_id');
    }

    public function worker(): BelongsTo
    {
        return $this->belongsTo(Worker::class, 'worker_id');
    }
}
