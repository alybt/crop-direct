<?php

namespace App\Services;

use App\Models\FarmBusiness;
use App\Models\User;

class BusinessProfileService
{
    /**
     * Keep the existing registration/profile payload while storing its fields
     * on the user's shared company record.
     *
     * @param  array<string, mixed>  $profile
     */
    public function syncUserCompany(User $user, array $profile): void
    {
        if ($profile === []) {
            return;
        }

        $businessName = trim((string) ($profile['company_name'] ?? ''));
        $business = $user->company;

        if (! $business && $businessName === '') {
            return;
        }
        if ($business && collect($profile)->every(
            fn ($value) => $value === null || (is_string($value) && trim($value) === ''),
        )) {
            return;
        }

        $columns = [
            'company_name' => 'business_name',
            'business_type' => 'business_type',
            'tin_dti_number' => 'tin_dti_number',
            'street' => 'street',
            'barangay' => 'barangay',
            'city_municipality' => 'municipality',
            'province' => 'province',
            'region' => 'region',
            'postal_code' => 'postal_code',
        ];
        $values = [];
        foreach ($columns as $field => $column) {
            if (! array_key_exists($field, $profile)) {
                continue;
            }
            $value = $profile[$field];
            $values[$column] = is_string($value) && trim($value) === '' ? null : $value;
        }

        if (! $business) {
            if (! $businessName) {
                return;
            }
            $business = FarmBusiness::create([
                'owner_user_id' => $user->role === 'business_owner' ? $user->id : null,
                ...$values,
            ]);
            $user->company()->associate($business);
            $user->save();

            return;
        }

        if ($user->role === 'business_owner' && $business->owner_user_id === null) {
            $business->owner_user_id = $user->id;
        }
        if (array_key_exists('business_name', $values) && $values['business_name'] === null) {
            unset($values['business_name']);
        }
        if ($values !== []) {
            $business->update($values);
        } elseif ($business->isDirty('owner_user_id')) {
            $business->save();
        }
    }
}
