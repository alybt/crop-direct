<?php

namespace Tests\Feature;

use App\Models\Deal;
use App\Models\PayrexEvent;
use App\Models\Payment;
use App\Models\Refund;
use App\Services\PayrexPaymentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery\MockInterface;
use Tests\TestCase;

class PayrexPaymentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $actor = \App\Models\User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_checkout_is_unavailable_without_payrex_credentials(): void
    {
        config()->set('services.payrex.secret', null);

        $this->postJson('/api/deals/'.Deal::firstOrFail()->id.'/payrex-checkout', [
            'amount' => 56500,
        ])->assertStatus(503);
    }

    public function test_checkout_creates_a_pending_payment_and_returns_the_hosted_url(): void
    {
        config()->set('services.payrex.secret', 'sk_test_dummy');
        $deal = Deal::firstOrFail();

        $this->mock(PayrexPaymentService::class, function (MockInterface $mock) {
            $mock->shouldReceive('createCheckoutSession')->once()->andReturn(
                $this->fakeSession('cs_test_123', 'active')
            );
        });

        $this->postJson("/api/deals/{$deal->id}/payrex-checkout", [
            'amount' => 56500,
            'payment_type' => 'Downpayment',
        ])
            ->assertCreated()
            ->assertJsonPath('checkout_id', 'cs_test_123')
            ->assertJsonPath('url', 'https://checkout.payrex.com/cs_test_123');

        $this->assertDatabaseHas('payments', [
            'deal_id_local_id' => $deal->id,
            'payrex_checkout_id' => 'cs_test_123',
            'payment_status' => 'pending',
            'paid_in' => 'PayRex',
            'amount' => 56500,
        ]);
    }

    public function test_confirm_updates_the_payment_and_returns_the_deal(): void
    {
        config()->set('services.payrex.secret', 'sk_test_dummy');
        $deal = Deal::firstOrFail();
        $payment = Payment::create([
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Downpayment',
            'amount' => 56500,
            'paid_in' => 'PayRex',
            'payment_status' => 'pending',
            'payrex_checkout_id' => 'cs_test_456',
        ]);

        $this->mock(PayrexPaymentService::class, function (MockInterface $mock) {
            $mock->shouldReceive('retrieveCheckoutSession')
                ->once()
                ->with('cs_test_456')
                ->andReturn($this->fakeSession('cs_test_456', 'completed', 'pi_test_456'));

            $intent = (object) [
                'id' => 'pi_test_456',
                'status' => 'succeeded',
                'latest_payment' => (object) ['id' => 'pay_test_456'],
            ];
            $mock->shouldReceive('retrievePaymentIntent')
                ->once()
                ->with('pi_test_456')
                ->andReturn($intent);
        });

        $this->postJson("/api/payrex/checkout/{$payment->id}/confirm", [])
            ->assertOk()
            ->assertJsonPath('id', $deal->id);

        $this->assertDatabaseHas('payments', [
            'id' => $payment->id,
            'payment_status' => 'succeeded',
            'payrex_payment_intent_id' => 'pi_test_456',
            'payrex_payment_id' => 'pay_test_456',
        ]);
    }

    public function test_webhook_marks_a_payment_as_paid_once(): void
    {
        config()->set('services.payrex.webhook_secret', 'whsec_dummy');
        $deal = Deal::firstOrFail();
        $payment = Payment::create([
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Downpayment',
            'amount' => 56500,
            'paid_in' => 'PayRex',
            'payment_status' => 'pending',
            'payrex_checkout_id' => 'cs_test_webhook',
        ]);

        $event = [
            'id' => 'evt_test_1',
            'type' => 'payment_intent.succeeded',
            'data' => [
                'resource' => [
                    'id' => 'pi_test_webhook',
                    'status' => 'succeeded',
                    'metadata' => ['payment_id' => (string) $payment->id],
                    'latest_payment' => ['id' => 'pay_test_webhook'],
                ],
            ],
        ];

        $this->mock(PayrexPaymentService::class, function (MockInterface $mock) use ($event) {
            $mock->shouldReceive('constructEvent')->twice()->andReturn($event);
        });

        $headers = ['Payrex-Signature' => 't=1,te=dummy,li='];

        $this->postJson('/api/payrex/webhook', [], $headers)->assertOk()->assertJsonPath('received', true);
        $this->postJson('/api/payrex/webhook', [], $headers)->assertOk();

        $this->assertDatabaseHas('payments', [
            'id' => $payment->id,
            'payment_status' => 'succeeded',
            'payrex_payment_intent_id' => 'pi_test_webhook',
            'payrex_payment_id' => 'pay_test_webhook',
        ]);
        $this->assertSame(1, PayrexEvent::where('id', 'evt_test_1')->count());
        $this->assertNotNull(PayrexEvent::findOrFail('evt_test_1')->processed_at);
    }

    public function test_manager_can_issue_a_refund_through_payrex(): void
    {
        config()->set('services.payrex.secret', 'sk_test_dummy');
        $deal = $this->cancelledDealWithPayrexPayment();

        $this->mock(PayrexPaymentService::class, function (MockInterface $mock) use ($deal) {
            $refund = (object) ['id' => 're_test_1', 'status' => 'succeeded'];
            $mock->shouldReceive('createRefund')
                ->once()
                ->with('pay_test_refund', 56500, ['deal_id' => (string) $deal->id])
                ->andReturn($refund);
        });

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'amount' => 56500,
            'via_payrex' => true,
            'refund_note' => 'Refunded after cancellation.',
        ])
            ->assertOk()
            ->assertJsonPath('payrex_refund_id', 're_test_1')
            ->assertJsonPath('payrex_status', 'succeeded');

        $this->assertDatabaseHas('refunds', [
            'deal_id' => $deal->id,
            'status' => 'refunded',
            'payrex_refund_id' => 're_test_1',
        ]);
    }

    public function test_payrex_refund_requires_a_successful_payrex_payment(): void
    {
        config()->set('services.payrex.secret', 'sk_test_dummy');
        $deal = Deal::firstOrFail();
        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'cancel',
            'reason' => 'Buyer withdrew before delivery.',
        ])->assertOk();

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'amount' => 100,
            'via_payrex' => true,
        ])->assertStatus(422);
    }

    public function test_manual_refund_does_not_contact_payrex(): void
    {
        config()->set('services.payrex.secret', 'sk_test_dummy');
        $deal = $this->cancelledDealWithPayrexPayment();

        $this->mock(PayrexPaymentService::class, function (MockInterface $mock) {
            $mock->shouldNotReceive('createRefund');
        });

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'amount' => 56500,
            'refund_note' => 'Refunded through GCash.',
        ])
            ->assertOk()
            ->assertJsonPath('status', 'refunded')
            ->assertJsonPath('payrex_refund_id', null);

        $this->assertSame(1, Refund::where('deal_id', $deal->id)->count());
    }

    private function fakeSession(string $id, string $status, ?string $intentId = null): object
    {
        $session = (object) [
            'id' => $id,
            'url' => "https://checkout.payrex.com/{$id}",
            'status' => $status,
            'payment_intent' => null,
        ];

        if ($intentId) {
            $session->payment_intent = (object) ['id' => $intentId];
        }

        return $session;
    }

    private function cancelledDealWithPayrexPayment(): Deal
    {
        $deal = Deal::firstOrFail();
        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'cancel',
            'reason' => 'Buyer withdrew after the delivery terms could not be agreed.',
        ])->assertOk();

        Payment::create([
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Downpayment',
            'amount' => 56500,
            'paid_in' => 'PayRex',
            'payment_status' => 'succeeded',
            'payrex_payment_id' => 'pay_test_refund',
            'payrex_payment_intent_id' => 'pi_test_refund',
            'payrex_checkout_id' => 'cs_test_refund',
            'paid_at' => now(),
        ]);

        return $deal;
    }
}
