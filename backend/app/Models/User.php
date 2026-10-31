<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    use HasFactory, Notifiable;

    protected $table = 'users';

    protected $fillable = [
        'first_name',
        'middle_name',
        'last_name',
        'email',
        'password',
        'role',
        'verification',
    ];

    protected $hidden = [
        'password',
    ];

    public function documents()
    {
        return $this->hasMany(Document::class, 'user_id');
    }

    public function cycles()
    {
        return $this->hasMany(Cycle::class, 'farmer_id');
    }

    public function offers()
    {
        return $this->hasMany(Offer::class, 'buyer_id');
    }

    public function sentChats()
    {
        return $this->hasMany(Chat::class, 'from_id');
    }

    public function receivedChats()
    {
        return $this->hasMany(Chat::class, 'to_id');
    }
}


?>