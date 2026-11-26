<?php

namespace App\Support;

/**
 * Company / farm group fields shared by registration and user management.
 * Sellers and business owners must provide them; buyers and admins may not.
 */
class BusinessProfile
{
    public const ROLES = ['manager', 'business_owner'];

    /** Field name => maximum length, in the order shown in forms. */
    public const FIELDS = [
        'company_name' => 150,
        'business_type' => 100,
        'tin_dti_number' => 100,
        'street' => 255,
        'barangay' => 100,
        'city_municipality' => 100,
        'province' => 100,
        'region' => 100,
        'postal_code' => 20,
    ];

    /**
     * `complete_set` allows legacy accounts to skip these fields entirely, but
     * requires every field as soon as any one of them is supplied.
     *
     * @return array<string, string>
     */
    public static function rules(string $mode = 'nullable'): array
    {
        $rules = [];

        foreach (self::FIELDS as $field => $max) {
            $presence = match ($mode) {
                'required' => 'required',
                'complete_set' => 'nullable|required_with:' . implode(',', array_diff(array_keys(self::FIELDS), [$field])),
                default => 'nullable',
            };

            $rules[$field] = "{$presence}|string|max:{$max}";
        }

        return $rules;
    }

    public static function requiredFor(?string $role): bool
    {
        return in_array($role, self::ROLES, true);
    }
}
