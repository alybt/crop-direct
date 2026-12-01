<?php

namespace App\Support;

use Illuminate\Support\Str;

class PersonalName
{
    public static function join(?string ...$parts): string
    {
        return Str::squish(implode(' ', $parts));
    }
}
