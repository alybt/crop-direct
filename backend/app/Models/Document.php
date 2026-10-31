<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Document extends Model
{
    protected $table = 'documents';

    protected $fillable = [
        'user_id',
        'document_type',
        'status',
        'verified_at',
    ];

    public function user()
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}

?>