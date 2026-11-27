<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

class Payment extends Model
{
    use HasFactory;

    protected $table = 'payments';

    public $timestamps = false;

    protected $fillable = [
        'deal_id_local_id',
        'payment_type',
        'amount',
        'paid_in',
        'paid_at',
        'payrex_checkout_id',
        'payrex_payment_intent_id',
        'payrex_payment_id',
        'payrex_status',
        'payment_status',
        'currency',
        'failure_reason',
        'proof_path',
        'proof_name',
        'proof_mime',
        'proof_uploaded_at',
    ];

    /** The public URL travels with the payment so the UI can link the receipt. */
    protected $appends = ['proof_url'];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'paid_at' => 'datetime',
            'proof_uploaded_at' => 'datetime',
        ];
    }

    public function deal(): BelongsTo
    {
        return $this->belongsTo(Deal::class, 'deal_id_local_id');
    }

    protected function proofUrl(): Attribute
    {
        return Attribute::get(fn () => $this->proof_path
            ? Storage::disk('public')->url($this->proof_path)
            : null);
    }
}
