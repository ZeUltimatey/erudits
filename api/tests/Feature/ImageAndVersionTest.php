<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\Question;
use App\Models\Round;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ImageAndVersionTest extends TestCase
{
    use RefreshDatabase;

    private Question $question;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
        $this->user = new User;
        $this->user->forceFill(['email' => 'h@e.test', 'password' => 'x'])->save();
        $game = new Game;
        $game->forceFill(['id' => fake()->uuid(), 'title' => 'G', 'description' => 'D', 'user_id' => $this->user->id])->save();
        $round = Round::create(['title' => 'R', 'points' => 5, 'answer_time' => 30, 'game_id' => $game->id, 'order' => 1]);
        $this->question = Question::create(['title' => 'Q', 'is_text_answer' => false, 'round_id' => $round->id, 'order' => 1]);
    }

    private function upload(UploadedFile $file, ?User $user = null)
    {
        return $this->actingAs($user ?? $this->user, 'sanctum')
            ->postJson("/api/question-image/{$this->question->id}", ['image' => $file]);
    }

    public function test_uploaded_image_gets_a_random_name_and_can_be_opened(): void
    {
        $url = $this->upload(UploadedFile::fake()->image('a.png', 20, 20))->assertOk()->json('image_url');
        $this->assertMatchesRegularExpression('#^/images/[A-Za-z0-9]{40}\.png$#', $url);
        $this->assertSame($url, $this->question->fresh()->image_url);

        $response = $this->get($url)->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->assertSame([], $response->headers->getCookies());
        $this->assertNotSame($url, $this->upload(UploadedFile::fake()->image('a.png', 20, 20))->json('image_url'));
        $this->upload(UploadedFile::fake()->create('a.png', 102400, 'image/png'))->assertOk();
    }

    public function test_other_files_and_other_hosts_are_refused(): void
    {
        $this->upload(UploadedFile::fake()->create('a.php', 1, 'application/x-php'))->assertStatus(422);
        $this->upload(UploadedFile::fake()->create('a.png', 102401, 'image/png'))->assertStatus(422);
        $other = new User;
        $other->forceFill(['email' => 'o@e.test', 'password' => 'x'])->save();
        $this->upload(UploadedFile::fake()->image('a.png'), $other)->assertForbidden();
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_only_images_are_served(): void
    {
        Storage::disk('local')->put('secret.txt', 'x');
        foreach (['/images/'.str_repeat('a', 40).'.png', '/images/..%2Fsecret.txt', '/images/secret.txt'] as $url) {
            $this->get($url)->assertNotFound();
        }
    }

    public function test_version_without_a_version_file(): void
    {
        $this->assertFileDoesNotExist(base_path('version.txt'));
        $this->getJson('/api/version')->assertOk()->assertExactJson(['version' => null]);
    }
}
