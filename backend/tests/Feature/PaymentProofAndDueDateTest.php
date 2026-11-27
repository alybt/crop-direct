<?php

namespace Tests\Feature;

use App\Models\Deal;
use App\Models\Payment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PaymentProofAndDueDateTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        $this->seed();
        $actor = \App\Models\User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_a_payment_can_be_recorded_with_a_receipt(): void
    {
        $deal = Deal::firstOrFail();

        $response = $this->post('/api/payments', [
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Bank Transfer',
            'amount' => 12500,
            'paid_in' => 'PHP',
            'proof' => UploadedFile::fake()->create('receipt.pdf', 12, 'application/pdf'),
        ]);

        $response->assertCreated()->assertJsonPath('proof_name', 'receipt.pdf');

        $payment = Payment::findOrFail($response->json('id'));
        $this->assertNotNull($payment->proof_path);
        $this->assertStringContainsString('payment-proofs', $payment->proof_url);
        Storage::disk('public')->assertExists($payment->proof_path);
    }

    public function test_proof_can_be_uploaded_replaced_and_removed(): void
    {
        $payment = Payment::firstOrFail();

        $first = $this->post("/api/payments/{$payment->id}/proof", [
            'proof' => UploadedFile::fake()->create('first.pdf', 8, 'application/pdf'),
        ])->assertOk()->json('proof_path');

        Storage::disk('public')->assertExists($first);

        $second = $this->post("/api/payments/{$payment->id}/proof", [
            'proof' => UploadedFile::fake()->create('second.pdf', 8, 'application/pdf'),
        ])->assertOk()->json('proof_path');

        $this->assertNotSame($first, $second);
        Storage::disk('public')->assertMissing($first);
        Storage::disk('public')->assertExists($second);

        $this->deleteJson("/api/payments/{$payment->id}/proof")
            ->assertOk()
            ->assertJsonPath('proof_path', null)
            ->assertJsonPath('proof_url', null);

        Storage::disk('public')->assertMissing($second);
        $this->assertDatabaseHas('payments', ['id' => $payment->id, 'proof_uploaded_at' => null]);
    }

    public function test_unsupported_proof_files_are_rejected(): void
    {
        $deal = Deal::firstOrFail();

        $this->post('/api/payments', [
            'deal_id_local_id' => $deal->id,
            'amount' => 100,
            'proof' => UploadedFile::fake()->create('malware.exe', 8, 'application/octet-stream'),
        ])->assertStatus(422)->assertJsonValidationErrors('proof');
    }

    public function test_a_seller_set_due_date_flags_an_outstanding_balance(): void
    {
        $deal = Deal::firstOrFail();
        $deal->update([
            'agreed_price_per_kg' => 100000,
            'agree_price_per_kg' => 100000,
        ]);

        $this->patchJson("/api/deals/{$deal->id}", [
            'due_date' => now()->subDays(2)->toDateString(),
        ])
            ->assertOk()
            ->assertJsonPath('is_overdue', true);

        $this->assertDatabaseHas('deals', [
            'id' => $deal->id,
            'due_date' => now()->subDays(2)->toDateString().' 00:00:00',
        ]);

        // A due date that has not passed yet is not overdue.
        $this->patchJson("/api/deals/{$deal->id}", [
            'due_date' => now()->toDateString(),
        ])
            ->assertOk()
            ->assertJsonPath('is_overdue', false);

        // Neither is a closed deal with a balance still recorded.
        $deal->update(['due_date' => now()->subDays(2)->toDateString(), 'status' => 'completed']);
        $this->getJson("/api/deals/{$deal->id}")
            ->assertOk()
            ->assertJsonPath('is_overdue', false);
    }

    public function test_a_fully_paid_deal_is_not_overdue_after_its_due_date(): void
    {
        $deal = Deal::firstOrFail();
        $deal->update([
            'due_date' => now()->subDays(3)->toDateString(),
            'agreed_price_per_kg' => 1,
            'agree_price_per_kg' => 1,
        ]);

        $this->getJson("/api/deals/{$deal->id}")
            ->assertOk()
            ->assertJsonPath('is_overdue', false);
    }
}
