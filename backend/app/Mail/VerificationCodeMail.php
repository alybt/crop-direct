<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class VerificationCodeMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public string $code,
        public string $purpose,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "Your CropDirect verification code ({$this->purpose})",
        );
    }

    public function content(): Content
    {
        return new Content(
            text: 'emails.verification-code',
            with: [
                'code' => $this->code,
                'purpose' => $this->purpose,
                'minutes' => config('verification.expires_in'),
            ],
        );
    }
}
