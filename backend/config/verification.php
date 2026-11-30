<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Login verification (email + SMS codes)
    |--------------------------------------------------------------------------
    |
    | Codes are kept in the cache (the default `database` cache store works
    | out of the box). Set OTP_EXPOSE_CODES=true only for local demos so the
    | generated code can be returned in API responses when no SMS/email is
    | actually delivered.
    |
    */

    'code_length' => (int) env('OTP_CODE_LENGTH', 6),

    'expires_in' => (int) env('OTP_EXPIRY_MINUTES', 10),

    'challenge_expires_in' => (int) env('OTP_CHALLENGE_EXPIRY_MINUTES', 10),

    'max_attempts' => (int) env('OTP_MAX_ATTEMPTS', 5),

    'resend_seconds' => (int) env('OTP_RESEND_SECONDS', 60),

    'expose_codes' => (bool) env('OTP_EXPOSE_CODES', false),

    // Trusted browsers/devices skip login verification for this many days.
    'trusted_device_days' => (int) env('TRUSTED_DEVICE_DAYS', 30),

    'sms' => [
        // smsgate | semaphore | log — switch providers by editing .env only.
        // If the selected provider has no credentials, messages fall back to the log.
        'driver' => env('SMS_DRIVER', 'smsgate'),
    ],

];
