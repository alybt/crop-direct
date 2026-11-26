<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'payrex' => [
        'mode' => env('PAYREX_MODE', 'test'),
        'key' => env('PAYREX_PUBLIC_KEY'),
        'secret' => env('PAYREX_SECRET_KEY'),
        'webhook_secret' => env('PAYREX_WEBHOOK_SECRET'),
        'currency' => env('PAYREX_CURRENCY', 'PHP'),
        'payment_methods' => env('PAYREX_PAYMENT_METHODS', 'card,gcash,maya'),
        'success_url' => env('PAYREX_SUCCESS_URL'),
        'cancel_url' => env('PAYREX_CANCEL_URL'),
    ],

    'semaphore' => [
        'api_key' => env('SEMAPHORE_API_KEY'),
        'sender_name' => env('SEMAPHORE_SENDER_NAME', 'CROPDR'),
        'endpoint' => env('SEMAPHORE_ENDPOINT', 'https://api.semaphore.co/api/v4/messages'),
    ],

    'supabase' => [
        // Supabase Auth project used for social sign-in (Google, etc.).
        'url' => env('SUPABASE_URL'),
        'anon_key' => env('SUPABASE_ANON_KEY'),
    ],

    'smsgate' => [
        // Cloud: https://api.sms-gate.app/3rdparty/v1/messages
        // Local device: http://<device-ip>:8080/message
        'url' => env('SMSGATE_URL', 'https://api.sms-gate.app/3rdparty/v1/messages'),
        'username' => env('SMSGATE_USERNAME'),
        'password' => env('SMSGATE_PASSWORD'),
        // Optional JWT bearer token; takes precedence over username/password.
        'token' => env('SMSGATE_TOKEN'),
        'device_id' => env('SMSGATE_DEVICE_ID'),
        'sim_number' => env('SMSGATE_SIM_NUMBER'),
    ],

];
