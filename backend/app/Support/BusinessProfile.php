<?php

namespace App\Support;

use Illuminate\Validation\Rule;

/**
 * Shared validation rules for address, farm details, and business owner profiles.
 * - Buyer / Bidder: delivery address required.
 * - Farmer / Seller: optional farm_name + farm location address required.
 * - Business Owner: company_name, business_type, registration_number, tin, and company address required.
 * - Manager: skips Step 4 (branch and business come from the invitation code).
 */
class BusinessProfile
{
    public const ROLES = ['business_owner'];

    public const BUSINESS_TYPES = [
        'Sole Proprietorship',
        'Partnership',
        'Corporation',
        'Cooperative',
        'Farm Group / Association',
        'Other',
    ];

    /** Structured Philippine address fields shared across Buyer, Farmer, and Business Owner. */
    public const ADDRESS_FIELDS = [
        'street' => 255,
        'barangay' => 100,
        'city_municipality' => 100,
        'province' => 100,
        'region' => 100,
        'postal_code' => 20,
    ];

    /** Company fields required only for Business Owners. */
    public const COMPANY_FIELDS = [
        'company_name' => 150,
        'business_type' => 100,
        'registration_number' => 100,
        'tin' => 100,
    ];

    /** Backward-compatible field map kept for existing user management controllers. */
    public const FIELDS = [
        'company_name' => 150,
        'business_type' => 100,
        'registration_number' => 100,
        'tin' => 100,
        'tin_dti_number' => 100,
        'farm_name' => 150,
        'street' => 255,
        'barangay' => 100,
        'city_municipality' => 100,
        'province' => 100,
        'region' => 100,
        'postal_code' => 20,
    ];

    /**
     * Role-aware Step 4 validation rules used during sign-up and social profile completion.
     *
     * @return array<string, mixed>
     */
    public static function rulesForRole(string $role): array
    {
        if ($role === 'manager') {
            return self::nullableAllRules();
        }

        $rules = self::addressRules('required');

        if ($role === 'business_owner') {
            $rules['company_name'] = ['required', 'string', 'max:150'];
            $rules['business_type'] = ['required', 'string', Rule::in(self::BUSINESS_TYPES)];
            $rules['registration_number'] = ['required', 'string', 'max:100'];
            $rules['tin'] = ['required', 'string', 'max:100'];
            $rules['tin_dti_number'] = ['nullable', 'string', 'max:100'];
            $rules['farm_name'] = ['nullable', 'string', 'max:150'];

            return $rules;
        }

        // Buyer / Bidder and Farmer / Seller do not fill in company registration details.
        $rules['company_name'] = ['nullable', 'string', 'max:150'];
        $rules['business_type'] = ['nullable', 'string', 'max:100'];
        $rules['registration_number'] = ['nullable', 'string', 'max:100'];
        $rules['tin'] = ['nullable', 'string', 'max:100'];
        $rules['tin_dti_number'] = ['nullable', 'string', 'max:100'];
        $rules['farm_name'] = ['nullable', 'string', 'max:150'];

        return $rules;
    }

    /**
     * Address-only rules.
     *
     * @return array<string, mixed>
     */
    public static function addressRules(string $mode = 'required'): array
    {
        $rules = [];

        foreach (self::ADDRESS_FIELDS as $field => $max) {
            $presence = $mode === 'required' ? 'required' : 'nullable';
            $rules[$field] = [$presence, 'string', "max:{$max}"];
        }

        return $rules;
    }

    /**
     * Backward-compatible rules helper for existing UserController calls.
     *
     * @return array<string, mixed>
     */
    public static function rules(string $mode = 'nullable'): array
    {
        if ($mode === 'required') {
            return self::rulesForRole('business_owner');
        }

        $rules = [];

        foreach (self::FIELDS as $field => $max) {
            if ($mode === 'complete_set' && array_key_exists($field, self::ADDRESS_FIELDS)) {
                $others = array_diff(array_keys(self::ADDRESS_FIELDS), [$field]);
                $rules[$field] = 'nullable|required_with:'.implode(',', $others)."|string|max:{$max}";
            } else {
                $rules[$field] = "nullable|string|max:{$max}";
            }
        }

        return $rules;
    }

    /** @return array<string, mixed> */
    private static function nullableAllRules(): array
    {
        $rules = [];

        foreach (self::FIELDS as $field => $max) {
            $rules[$field] = ['nullable', 'string', "max:{$max}"];
        }

        return $rules;
    }

    public static function requiredFor(?string $role): bool
    {
        return in_array($role, self::ROLES, true);
    }
}
