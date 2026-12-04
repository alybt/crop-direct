<?php

namespace App\Support;

class PersonalAddress
{
    public const FIELDS = [
        'personal_street' => 255,
        'personal_barangay' => 100,
        'personal_city_municipality' => 100,
        'personal_province' => 100,
        'personal_region' => 100,
        'personal_postal_code' => 20,
    ];

    /**
     * @return array<string, string>
     */
    public static function rules(): array
    {
        $rules = [];

        foreach (self::FIELDS as $field => $max) {
            $rules[$field] = "nullable|string|max:{$max}";
        }

        return $rules;
    }
}
