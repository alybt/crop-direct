<?php

namespace Tests\Unit;

use App\Services\SmsService;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Tests\TestCase;

class SmsServiceTest extends TestCase
{
    protected SmsService $sms;

    protected function setUp(): void
    {
        parent::setUp();
        $this->sms = new SmsService();
    }

    public function test_smsgate_driver_sends_e164_payload_with_basic_auth(): void
    {
        Http::fake();
        config([
            'verification.sms.driver' => 'smsgate',
            'services.smsgate.username' => 'device-user',
            'services.smsgate.password' => 'device-pass',
            'services.smsgate.token' => null,
            'services.smsgate.device_id' => null,
            'services.smsgate.sim_number' => null,
        ]);

        $this->sms->send('09181234567', 'Your code is 123456');

        Http::assertSent(function ($request) {
            return $request->url() === 'https://api.sms-gate.app/3rdparty/v1/messages'
                && $request->hasHeader('Authorization', 'Basic '.base64_encode('device-user:device-pass'))
                && $request['textMessage'] === ['text' => 'Your code is 123456']
                && $request['phoneNumbers'] === ['+639181234567'];
        });
    }

    public function test_smsgate_driver_prefers_bearer_token_and_targets_device_and_sim(): void
    {
        Http::fake();
        config([
            'verification.sms.driver' => 'smsgate',
            'services.smsgate.username' => 'device-user',
            'services.smsgate.password' => 'device-pass',
            'services.smsgate.token' => 'jwt-token',
            'services.smsgate.device_id' => 'device-1',
            'services.smsgate.sim_number' => '1',
        ]);

        $this->sms->send('+639181234567', 'Your code is 123456');

        Http::assertSent(function ($request) {
            return $request->hasHeader('Authorization', 'Bearer jwt-token')
                && $request['deviceId'] === 'device-1'
                && $request['simNumber'] === 1
                && $request['phoneNumbers'] === ['+639181234567'];
        });
    }

    public function test_smsgate_driver_supports_local_device_url(): void
    {
        Http::fake();
        config([
            'verification.sms.driver' => 'smsgate',
            'services.smsgate.url' => 'http://192.168.1.20:8080/message',
            'services.smsgate.username' => 'local-user',
            'services.smsgate.password' => 'local-pass',
            'services.smsgate.token' => null,
        ]);

        $this->sms->send('639181234567', 'hello');

        Http::assertSent(fn ($request) => $request->url() === 'http://192.168.1.20:8080/message');
    }

    public function test_smsgate_without_credentials_falls_back_to_log(): void
    {
        Http::fake();
        config([
            'verification.sms.driver' => 'smsgate',
            'services.smsgate.username' => null,
            'services.smsgate.password' => null,
            'services.smsgate.token' => null,
        ]);

        $this->sms->send('09181234567', 'Your code is 123456');

        Http::assertNothingSent();
    }

    public function test_smsgate_failure_throws(): void
    {
        Http::fake(['*' => Http::response(['message' => 'Unauthorized'], 401)]);
        config([
            'verification.sms.driver' => 'smsgate',
            'services.smsgate.username' => 'device-user',
            'services.smsgate.password' => 'device-pass',
            'services.smsgate.token' => null,
        ]);

        $this->expectException(RuntimeException::class);
        $this->sms->send('09181234567', 'Your code is 123456');
    }

    public function test_semaphore_driver_still_works_when_selected(): void
    {
        Http::fake();
        config([
            'verification.sms.driver' => 'semaphore',
            'services.semaphore.api_key' => 'test-key',
            'services.semaphore.sender_name' => 'CROPDR',
        ]);

        $this->sms->send('09181234567', 'Your code is 123456');

        Http::assertSent(function ($request) {
            return $request->url() === 'https://api.semaphore.co/api/v4/messages'
                && $request['apikey'] === 'test-key'
                && $request['number'] === '639181234567'
                && $request['message'] === 'Your code is 123456'
                && $request['sendername'] === 'CROPDR';
        });
    }

    public function test_semaphore_without_api_key_falls_back_to_log(): void
    {
        Http::fake();
        config([
            'verification.sms.driver' => 'semaphore',
            'services.semaphore.api_key' => null,
        ]);

        $this->sms->send('09181234567', 'Your code is 123456');

        Http::assertNothingSent();
    }

    public function test_log_driver_never_calls_providers(): void
    {
        Http::fake();
        config([
            'verification.sms.driver' => 'log',
            'services.semaphore.api_key' => 'test-key',
            'services.smsgate.username' => 'device-user',
            'services.smsgate.password' => 'device-pass',
        ]);

        $this->sms->send('09181234567', 'Your code is 123456');

        Http::assertNothingSent();
    }

    public function test_e164_normalizes_local_formats(): void
    {
        $this->assertSame('+639181234567', $this->sms->e164('09181234567'));
        $this->assertSame('+639181234567', $this->sms->e164('+639181234567'));
        $this->assertSame('+639181234567', $this->sms->e164('639181234567'));
        $this->assertSame('+639181234567', $this->sms->e164('9181234567'));
    }
}