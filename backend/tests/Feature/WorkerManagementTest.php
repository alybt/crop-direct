<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\CycleCalculator;
use App\Models\Expense;
use App\Models\ExpenseItem;
use App\Models\User;
use App\Models\Worker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WorkerManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function migrateFreshUsing(): array
    {
        // The users migration already creates sessions.
        $paths = glob(database_path('migrations/*.php'));

        return [
            '--realpath' => true,
            '--path' => array_values(array_filter(
                $paths,
                fn (string $path): bool => !str_ends_with($path, '_create_sessions_table.php'),
            )),
        ];
    }

    public function test_manager_can_manage_shared_workers_without_changing_historical_costs(): void
    {
        $manager = $this->createUser('manager');
        Sanctum::actingAs($manager);

        $id = $this->postJson('/api/workers', [
            'first_name' => '  Danilo Jose  ',
            'last_name' => "  Dela Cruz-O'Neil  ",
        ])
            ->assertCreated()
            ->assertJsonPath('first_name', 'Danilo Jose')
            ->assertJsonPath('last_name', "Dela Cruz-O'Neil")
            ->assertJsonPath('name', "Danilo Jose Dela Cruz-O'Neil")
            ->json('id');
        $this->assertNull(Worker::findOrFail($id)->salary);

        $cycle = Cycle::create([
            'crop_id' => Crop::create(['crop_name' => 'Mango'])->id,
            'farmer_id' => $manager->id,
            'total_puhunan' => 2000,
        ]);
        CycleCalculator::create([
            'cycle_id' => $cycle->id,
            'expected_yield_kg' => 50,
        ]);
        $expense = Expense::create([
            'cycle_id' => $cycle->id,
            'worker_id' => $id,
            'category' => 'Labor',
            'amount' => 1250.50,
        ]);
        $item = ExpenseItem::create([
            'expense_id' => $expense->id,
            'worker_id' => $id,
            'qty' => 1,
            'unit_price' => 1250.50,
            'total_amount' => 1250.50,
        ]);

        Sanctum::actingAs($this->createUser('manager'));
        $this->getJson('/api/workers?search=Danilo&per_page=10')
            ->assertOk()
            ->assertJsonPath('data.0.expenses_count', 1);

        $this->patchJson("/api/workers/{$id}", [
            'first_name' => 'Danilo',
            'last_name' => 'Santos',
            'salary' => 99999999.99,
        ])
            ->assertOk()
            ->assertJsonPath('salary', '99999999.99');
        $this->getJson('/api/workers')
            ->assertJsonPath('0.name', 'Danilo Santos')
            ->assertJsonPath('0.first_name', 'Danilo')
            ->assertJsonPath('0.last_name', 'Santos')
            ->assertJsonPath('0.salary', '99999999.99')
            ->assertJsonPath('0.expenses_count', 1);
        $this->getJson("/api/cycles/{$cycle->id}")->assertNotFound();
        Sanctum::actingAs($manager);
        $this->getJson("/api/cycles/{$cycle->id}")
            ->assertJsonPath('expenses.0.worker.name', 'Danilo Santos');
        $this->patchJson("/api/workers/{$id}", ['salary' => null])
            ->assertOk()
            ->assertJsonPath('salary', null);

        $this->deleteJson("/api/workers/{$id}")->assertNoContent();
        $this->getJson('/api/workers')->assertExactJson([]);
        $this->getJson("/api/workers/{$id}")->assertNotFound();

        $this->getJson("/api/cycles/{$cycle->id}")
            ->assertJsonPath('expenses.0.id', $expense->id)
            ->assertJsonPath('expenses.0.worker_id', null)
            ->assertJsonPath('expenses.0.worker', null)
            ->assertJsonPath('expenses.0.amount', '1250.50')
            ->assertJsonPath('calculator.expected_yield_kg', '50.00')
            ->assertJsonPath('total_puhunan', '2000.00');
        $this->assertEquals(1250.50, $cycle->expenses()->sum('amount'));
        $this->assertDatabaseHas('expense_items', [
            'id' => $item->id,
            'expense_id' => $expense->id,
            'worker_id' => null,
            'total_amount' => 1250.50,
        ]);
    }

    public function test_migration_keeps_legacy_names_and_backfills_every_name_component(): void
    {
        $migration = require database_path('migrations/2026_11_27_000000_add_name_parts_to_workers_table.php');
        $migration->down();
        $compoundName = "María   de los Santos-O'Neil";
        $compound = DB::table('workers')->insertGetId(['name' => $compoundName, 'salary' => 450.25]);
        $mononym = DB::table('workers')->insertGetId(['name' => 'Amihan']);
        $cycle = Cycle::create([
            'crop_id' => Crop::create(['crop_name' => 'Mango'])->id,
            'farmer_id' => $this->createUser('manager')->id,
        ]);
        $expense = Expense::create([
            'cycle_id' => $cycle->id,
            'worker_id' => $compound,
            'amount' => 450.25,
        ]);

        $migration->up();

        $this->assertDatabaseHas('workers', [
            'id' => $compound,
            'name' => $compoundName,
            'first_name' => 'María',
            'last_name' => "de los Santos-O'Neil",
            'salary' => 450.25,
        ]);
        $this->assertDatabaseHas('workers', [
            'id' => $mononym,
            'name' => 'Amihan',
            'first_name' => 'Amihan',
            'last_name' => null,
        ]);
        $this->assertDatabaseHas('expenses', [
            'id' => $expense->id,
            'worker_id' => $compound,
            'amount' => 450.25,
        ]);

        Worker::findOrFail($compound)->update([
            'first_name' => 'María de los Santos',
            'last_name' => "O'Neil",
        ]);
        $migration->up();
        $this->assertDatabaseHas('workers', [
            'id' => $compound,
            'first_name' => 'María de los Santos',
            'last_name' => "O'Neil",
        ]);
    }

    public function test_legacy_name_payloads_still_work(): void
    {
        Sanctum::actingAs($this->createUser('manager'));

        $worker = $this->postJson('/api/workers', ['name' => 'Danilo de la Cruz'])
            ->assertCreated()
            ->assertJsonPath('first_name', 'Danilo')
            ->assertJsonPath('last_name', 'de la Cruz')
            ->json('id');

        $this->patchJson("/api/workers/{$worker}", ['name' => 'Danilo Santos'])
            ->assertOk()
            ->assertJsonPath('name', 'Danilo Santos')
            ->assertJsonPath('first_name', 'Danilo')
            ->assertJsonPath('last_name', 'Santos');
    }

    public function test_split_names_require_both_fields_and_respect_length_limits(): void
    {
        Sanctum::actingAs($this->createUser('manager'));
        $worker = Worker::create(['name' => 'Danilo Ramos']);

        foreach ([
            [['first_name' => 'Danilo'], 'last_name'],
            [['last_name' => 'Ramos'], 'first_name'],
            [['first_name' => '  ', 'last_name' => 'Ramos'], 'first_name'],
            [['first_name' => 'Danilo', 'last_name' => '  '], 'last_name'],
            [['first_name' => str_repeat('a', 101), 'last_name' => 'Ramos'], 'first_name'],
            [['first_name' => str_repeat('a', 100), 'last_name' => str_repeat('b', 50)], 'last_name'],
        ] as [$payload, $field]) {
            $this->postJson('/api/workers', $payload)->assertUnprocessable()->assertJsonValidationErrors($field);
            $this->patchJson("/api/workers/{$worker->id}", $payload)->assertUnprocessable()->assertJsonValidationErrors($field);
        }
    }

    public function test_optional_middle_name_is_saved_searchable_and_clearable(): void
    {
        Sanctum::actingAs($this->createUser('manager'));
        $id = $this->postJson('/api/workers', [
            'first_name' => 'Maria',
            'middle_name' => '  Clara  ',
            'last_name' => 'Santos',
        ])->assertCreated()->assertJsonPath('name', 'Maria Clara Santos')->json('id');

        $this->getJson('/api/workers?search=Clara')
            ->assertOk()
            ->assertJsonPath('0.id', $id)
            ->assertJsonPath('0.middle_name', 'Clara');

        $this->patchJson("/api/workers/{$id}", ['middle_name' => 'Isabel'])
            ->assertOk()->assertJsonPath('name', 'Maria Isabel Santos');
        $this->patchJson("/api/workers/{$id}", ['middle_name' => str_repeat('a', 101)])
            ->assertUnprocessable()->assertJsonValidationErrors('middle_name');
        $this->patchJson("/api/workers/{$id}", ['middle_name' => '  '])
            ->assertOk()->assertJsonPath('name', 'Maria Santos')->assertJsonPath('middle_name', null);
        $this->getJson("/api/workers/{$id}")->assertOk()->assertJsonPath('middle_name', null);
    }

    public function test_create_and_update_reject_invalid_names_and_salaries(): void
    {
        Sanctum::actingAs($this->createUser('manager'));
        $worker = Worker::create(['name' => 'Danilo Ramos', 'salary' => 0]);

        foreach ([
            ['name', '   '],
            ['name', str_repeat('a', 151)],
            ['salary', 'invalid'],
            ['salary', -0.01],
            ['salary', 100000000],
            ['salary', 12.345],
        ] as [$field, $value]) {
            $payload = array_replace(['name' => 'Danilo Santos'], [$field => $value]);
            $this->postJson('/api/workers', $payload)->assertUnprocessable()->assertJsonValidationErrors($field);
            $this->patchJson("/api/workers/{$worker->id}", $payload)->assertUnprocessable()->assertJsonValidationErrors($field);
        }

        $this->assertDatabaseCount('workers', 1);
        $this->getJson("/api/workers/{$worker->id}")->assertJsonPath('salary', '0.00');
    }

    public function test_worker_routes_require_a_manager(): void
    {
        $worker = Worker::create(['name' => 'Danilo Ramos']);
        $endpoint = "/api/workers/{$worker->id}";
        $requests = [
            ['GET', '/api/workers'],
            ['POST', '/api/workers'],
            ['GET', $endpoint],
            ['PUT', $endpoint],
            ['PATCH', $endpoint],
            ['DELETE', $endpoint],
        ];

        foreach ($requests as [$method, $uri]) {
            $this->json($method, $uri)->assertUnauthorized();
        }

        foreach (['buyer', 'admin'] as $role) {
            Sanctum::actingAs($this->createUser($role));
            foreach ($requests as [$method, $uri]) {
                $this->json($method, $uri)->assertForbidden();
            }
        }
    }

    private function createUser(string $role): User
    {
        $user = User::create([
            'first_name' => 'Test',
            'last_name' => 'User',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'test-password',
            'role' => $role,
        ]);
        if ($role === 'manager') {
            $user->sellerApplication()->create(['status' => 'approved']);
        }

        return $user;
    }
}
