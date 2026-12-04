<?php

namespace Tests\Feature;

use App\Models\Document;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DocumentImageTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->seed();
    }

    public function test_a_user_can_upload_and_view_their_verification_document_photo(): void
    {
        $user = User::where('email', 'buyer@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($user);

        $response = $this->post('/api/documents', [
            'user_id' => $user->id,
            'document_type' => 'Government ID',
            'status' => 'pending',
            'image' => $this->pngUpload(),
        ]);

        $response->assertCreated()
            ->assertJsonPath('has_image', true)
            ->assertJsonMissingPath('document_path');

        $document = Document::findOrFail($response->json('id'));
        Storage::disk('local')->assertExists($document->document_path);

        $this->get("/api/documents/{$document->id}/image")
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png')
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_an_unrelated_user_cannot_view_a_verification_document_photo(): void
    {
        $owner = User::where('email', 'buyer@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($owner);

        $documentId = $this->post('/api/documents', [
            'user_id' => $owner->id,
            'document_type' => 'Government ID',
            'image' => $this->pngUpload(),
        ])->assertCreated()->json('id');

        $otherUser = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($otherUser);

        $this->get("/api/documents/{$documentId}/image")->assertNotFound();
    }

    public function test_non_image_files_are_rejected_for_verification_documents(): void
    {
        $user = User::where('email', 'buyer@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($user);

        $this->post('/api/documents', [
            'user_id' => $user->id,
            'document_type' => 'Government ID',
            'image' => UploadedFile::fake()->create('document.pdf', 12, 'application/pdf'),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('image');
    }

    private function pngUpload(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent(
            'identity.png',
            base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l3sAAAAASUVORK5CYII='),
        );
    }
}
