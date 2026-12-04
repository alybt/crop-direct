<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PersonalAddressTest extends TestCase
{
    use RefreshDatabase;

    public function test_personal_address_is_returned_to_its_owner_but_not_other_users(): void
    {
        $owner = User::factory()->buyer()->create([
            'personal_street' => 'Apartment 4',
            'personal_barangay' => 'Downtown',
        ]);
        $viewer = User::factory()->buyer()->create();

        $this->actingAs($viewer, 'sanctum')
            ->getJson("/api/users/{$owner->id}")
            ->assertOk()
            ->assertJsonMissingPath('personal_street');

        $this->getJson("/api/users/{$viewer->id}")
            ->assertOk()
            ->assertJsonPath('personal_street', null);

        $this->actingAs($owner, 'sanctum')
            ->getJson("/api/users/{$owner->id}")
            ->assertOk()
            ->assertJsonPath('personal_street', 'Apartment 4')
            ->assertJsonPath('personal_barangay', 'Downtown');
    }
}
