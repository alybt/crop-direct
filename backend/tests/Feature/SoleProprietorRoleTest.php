<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SoleProprietorRoleTest extends TestCase
{
    use RefreshDatabase;

    public function test_verified_sole_proprietor_can_use_owner_seller_and_buyer_modes(): void
    {
        $owner = User::create([
            'first_name' => 'Rosa',
            'last_name' => 'Santos',
            'email' => 'sole-owner@example.com',
            'password' => 'password123',
            'role' => 'business_owner',
            'business_type' => ' sole proprietorship ',
            'verification' => 'verified',
        ]);
        Sanctum::actingAs($owner);

        $this->getJson('/api/user')
            ->assertOk()
            ->assertJsonPath('available_roles', ['business_owner', 'buyer', 'manager'])
            ->assertJsonPath('can_sell', true)
            ->assertJsonPath('seller_status', 'not_applied');

        $this->patchJson('/api/user/active-role', ['role' => 'manager'])
            ->assertOk()
            ->assertJsonPath('role', 'manager')
            ->assertJsonPath('can_sell', true);
        Sanctum::actingAs($owner->fresh());
        $this->getJson('/api/cycles')->assertOk();
        $this->getJson('/api/workers')->assertOk();

        $this->patchJson('/api/user/active-role', ['role' => 'buyer'])
            ->assertOk()
            ->assertJsonPath('role', 'buyer');
        $this->patchJson('/api/user/active-role', ['role' => 'business_owner'])
            ->assertOk()
            ->assertJsonPath('role', 'business_owner');
    }

    public function test_other_business_types_and_unverified_owners_cannot_use_extra_modes(): void
    {
        $owner = User::create([
            'first_name' => 'Sam',
            'last_name' => 'Farmer',
            'email' => 'group-owner@example.com',
            'password' => 'password123',
            'role' => 'business_owner',
            'business_type' => 'Farm Group / Association',
            'verification' => 'verified',
        ]);
        Sanctum::actingAs($owner);

        $this->getJson('/api/user')
            ->assertOk()
            ->assertJsonPath('available_roles', ['business_owner'])
            ->assertJsonPath('can_sell', false);
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])->assertForbidden();

        $owner->forceFill([
            'business_type' => 'Sole Proprietorship',
            'verification' => 'pending',
        ])->save();
        $this->getJson('/api/user')
            ->assertOk()
            ->assertJsonPath('available_roles', ['business_owner'])
            ->assertJsonPath('can_sell', false);
    }
}
