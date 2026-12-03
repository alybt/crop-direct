<?php

namespace Tests\Feature;

use App\Models\SellerCode;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SellerCodeTest extends TestCase
{
    use RefreshDatabase;

    protected function migrateFreshUsing(): array
    {
        return [
            '--realpath' => true,
            '--path' => array_values(array_filter(
                glob(database_path('migrations/*.php')),
                fn (string $path): bool => !str_ends_with($path, '_create_sessions_table.php'),
            )),
        ];
    }

    public function test_manager_can_issue_single_use_code_for_a_buyer_to_activate_seller_switching(): void
    {
        $manager = $this->manager();
        $buyer = $this->buyer('buyer@example.com');
        $otherBuyer = $this->buyer('other@example.com');

        $this->useToken($manager->createToken('test')->plainTextToken);
        $issued = $this->postJson('/api/seller-codes', [
            'recipient_email' => $buyer->email,
        ])->assertCreated()
            ->assertJsonPath('recipient_email', $buyer->email)
            ->json();

        $this->assertDatabaseHas('seller_codes', [
            'issuer_id' => $manager->id,
            'recipient_user_id' => $buyer->id,
            'code_hash' => hash('sha256', $issued['code']),
        ]);

        $this->useToken($otherBuyer->createToken('test')->plainTextToken);
        $this->postJson('/api/seller-codes/redeem', ['code' => $issued['code']])->assertForbidden();
        $this->assertDatabaseHas('seller_codes', [
            'code_hash' => hash('sha256', $issued['code']),
            'redeemed_at' => null,
        ]);

        $this->useToken($buyer->createToken('test')->plainTextToken);
        $this->postJson('/api/seller-codes/redeem', ['code' => $issued['code']])
            ->assertOk()
            ->assertJsonPath('role', 'buyer')
            ->assertJsonPath('active_role', 'buyer')
            ->assertJsonPath('seller_status', 'approved')
            ->assertJsonPath('assigned_roles', ['buyer', 'manager']);

        $this->postJson('/api/seller-codes/redeem', ['code' => $issued['code']])->assertConflict();
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])
            ->assertOk()
            ->assertJsonPath('role', 'manager');
    }

    public function test_unapproved_users_cannot_issue_codes_and_codes_expire_after_seven_days(): void
    {
        $unapprovedManager = User::create([
            'first_name' => 'Unapproved',
            'last_name' => 'Manager',
            'email' => 'unapproved@example.com',
            'password' => 'test-password',
            'role' => 'manager',
        ]);
        $buyer = $this->buyer('buyer@example.com');

        $this->useToken($unapprovedManager->createToken('test')->plainTextToken);
        $this->postJson('/api/seller-codes', ['recipient_email' => $buyer->email])->assertForbidden();

        $manager = $this->manager();
        $this->useToken($manager->createToken('test')->plainTextToken);
        $issued = $this->postJson('/api/seller-codes', [
            'recipient_email' => $buyer->email,
        ])->assertCreated()->json();

        $sellerCode = SellerCode::where('code_hash', hash('sha256', $issued['code']))->firstOrFail();
        $this->assertTrue($sellerCode->expires_at->isFuture());
        $sellerCode->update(['expires_at' => now()->subSecond()]);

        $this->useToken($buyer->createToken('test')->plainTextToken);
        $this->postJson('/api/seller-codes/redeem', ['code' => $issued['code']])->assertUnprocessable();
        $this->assertDatabaseMissing('user_role_grants', ['user_id' => $buyer->id, 'role' => 'manager']);
        $this->assertNull($sellerCode->fresh()->redeemed_at);
    }

    private function manager(): User
    {
        $manager = User::create([
            'first_name' => 'Seller',
            'last_name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'test-password',
            'role' => 'manager',
        ]);
        $manager->sellerApplication()->create(['status' => 'approved']);

        return $manager;
    }

    private function buyer(string $email): User
    {
        return User::create([
            'first_name' => 'Jamie',
            'last_name' => 'Buyer',
            'email' => $email,
            'password' => 'test-password',
            'role' => 'buyer',
        ]);
    }

    private function useToken(string $token): void
    {
        $this->app['auth']->guard('web')->logout();
        $this->app['auth']->forgetGuards();
        $this->withToken($token);
    }
}
