<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class PasswordResetMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public string $url,
        public int $minutes,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: 'Reset your CropDirect password',
        );
    }

    public function content(): Content
    {
        return new Content(
            text: 'emails.password-reset',
            with: [
                'url' => $this->url,
                'minutes' => $this->minutes,
            ],
        );
    }
}
