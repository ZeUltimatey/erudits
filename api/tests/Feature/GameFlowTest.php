<?php

namespace Tests\Feature;

use App\Events\GameStateEvent;
use App\Models\Answer;
use App\Models\Game;
use App\Models\GameInstance;
use App\Models\Player;
use App\Models\Question;
use App\Models\Round;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class GameFlowTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private GameInstance $instance;
    private array $q = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->user = new User;
        $this->user->forceFill(['email' => 'h@e.test', 'password' => 'x'])->save();
        $game = new Game;
        $game->forceFill(['id' => fake()->uuid(), 'title' => 'G', 'description' => 'D', 'user_id' => $this->user->id])->save();
        $this->instance = GameInstance::create(['game_id' => $game->id, 'code' => 'abc', 'private' => false, 'end_date' => now()->addDays(2)]);
        foreach ([['R1', 2, false, false], ['Test', 2, true, false], ['Extra', 1, false, true], ['R2', 1, false, false]] as $order => [$title, $count, $test, $extra]) {
            $round = Round::create(['title' => $title, 'points' => 5, 'answer_time' => 30, 'game_id' => $game->id, 'order' => $order + 1, 'is_test' => $test, 'is_additional' => $extra]);
            for ($n = 1; $n <= $count; $n++) {
                $question = Question::create(['title' => "$title-$n", 'is_text_answer' => false, 'round_id' => $round->id, 'order' => $n]);
                Answer::create(['text' => "right $title-$n", 'is_correct' => true, 'question_id' => $question->id]);
                Answer::create(['text' => 'wrong', 'is_correct' => false, 'question_id' => $question->id]);
                $this->q["$title-$n"] = $question;
            }
        }
        foreach (['A', 'B'] as $name) {
            $player = new Player(['player_name' => $name, 'instance_id' => $this->instance->id]);
            $player->token_hash = hash('sha256', "token-$name");
            $player->save();
        }
    }

    private function flow(string $action, array $data = [])
    {
        return $this->actingAs($this->user, 'sanctum')->postJson('/api/game-flow', $data + ['instance_id' => $this->instance->id, 'action' => $action]);
    }

    private function player(string $name): Player
    {
        return Player::where('player_name', $name)->sole();
    }

    private function answer(string $name, string $question, bool $right = true)
    {
        $q = $this->q[$question];

        return $this->withHeaders(['X-Player-Token' => "token-$name"])->postJson('/api/player-answers', [
            'player_id' => $this->player($name)->id, 'question_id' => $q->id, 'round_id' => $q->round_id,
            'answer' => $q->answers()->where('is_correct', $right)->value('id'),
        ]);
    }

    private function at(): string
    {
        $state = $this->actingAs($this->user, 'sanctum')->getJson("/api/host-state/{$this->instance->id}")->json('state');

        return trim($state['phase'].' '.($state['question']['title'] ?? $state['round']['title'] ?? ''));
    }

    public function test_a_game_goes_through_every_step_in_order(): void
    {
        $this->assertSame('lobby', $this->at());
        $this->flow('next')->assertStatus(422);
        $this->flow('start')->assertOk();
        $this->assertSame('round_intro R1', $this->at());
        foreach (['question R1-1', 'reveal R1-1', 'question R1-2', 'reveal R1-2', 'standings R1', 'round_intro Test', 'question Test',
            'standings Test', 'round_intro R2', 'question R2-1', 'reveal R2-1', 'standings R2', 'finished R2'] as $step) {
            $this->flow('next')->assertOk();
            $this->assertSame($step, $this->at());
        }
        $this->flow('next')->assertStatus(422);
        $this->flow('end')->assertOk();
        $this->assertTrue($this->flow('settings')->json('state.ended'));
    }

    public function test_the_host_can_go_back_and_jump(): void
    {
        $this->flow('start');
        $this->flow('previous')->assertStatus(422);
        $this->flow('next');
        $this->flow('previous')->assertStatus(422);
        $this->flow('goto', ['question_id' => $this->q['R2-1']->id])->assertOk();
        $this->assertSame('question R2-1', $this->at());
        $this->flow('previous')->assertOk();
        $this->assertSame('question Test', $this->at());
        $this->flow('previous')->assertOk();
        $this->assertSame('question R1-2', $this->at());
        $this->flow('goto', ['round_id' => $this->q['Test-1']->round_id])->assertOk();
        $this->assertSame('round_intro Test', $this->at());
        $this->flow('previous')->assertOk();
        $this->assertSame('question R1-2', $this->at());
        $this->flow('standings')->assertOk();
        $this->flow('previous')->assertOk();
        $this->assertSame('question R1-2', $this->at());
        $this->flow('goto', ['question_id' => $this->q['Extra-1']->id])->assertStatus(422);
    }

    public function test_right_answers_stay_secret_until_the_reveal(): void
    {
        $this->flow('start');
        $this->flow('next');
        $this->answer('A', 'R1-1')->assertOk();
        $see = fn () => $this->withHeaders(['X-Player-Id' => $this->player('A')->id, 'X-Player-Token' => 'token-A'])->getJson("/api/play-state/{$this->instance->id}");
        $see()->assertJsonPath('state.correct', null)->assertJsonPath('me.points', null)->assertJsonPath('me.result', null)->assertDontSee('is_correct');
        $this->assertCount(1, $see()->json('me.answers'));
        $this->flow('next');
        $see()->assertJsonPath('state.correct.0.text', 'right R1-1')->assertJsonPath('me.points', 5)->assertJsonPath('me.result.correct', true);
        $this->answer('B', 'R1-1')->assertStatus(409);

        $text = $this->q['R1-2'];
        $text->update(['is_text_answer' => true]);
        $this->flow('next');
        $see()->assertJsonPath('state.question.title', 'R1-2')->assertDontSee('right R1-2');
        // Capital letters, spaces and punctuation do not matter in a typed answer.
        $this->withHeaders(['X-Player-Id' => $this->player('A')->id, 'X-Player-Token' => 'token-A'])
            ->postJson('/api/player-answers', ['player_id' => $this->player('A')->id, 'question_id' => $text->id, 'round_id' => $text->round_id, 'answer' => ' RIGHT  r12. '])->assertOk();
        $this->assertSame(10, (int) $this->player('A')->points);
    }

    public function test_automatic_steps_wait_for_their_time(): void
    {
        $auto = fn () => $this->flow('next', ['auto' => true, 'version' => $this->instance->fresh()->state_version]);
        $this->flow('start');
        $auto()->assertStatus(409);
        $this->travel(5)->seconds();
        $this->flow('next', ['auto' => true, 'version' => 99])->assertStatus(409);
        $auto()->assertOk();
        $this->assertSame('question R1-1', $this->at());

        $this->answer('A', 'R1-1')->assertOk();
        $auto()->assertStatus(409);
        $this->answer('B', 'R1-1')->assertOk();
        $auto()->assertOk(); // Everybody has answered.
        $this->assertSame('reveal R1-1', $this->at());

        $this->travel(9)->seconds();
        $auto()->assertOk();
        $this->travel(33)->seconds();
        $auto()->assertOk(); // Time is up.
        $this->assertSame('reveal R1-2', $this->at());
        $this->travel(9)->seconds();
        $auto()->assertOk();
        $this->travel(500)->seconds();
        $auto()->assertStatus(409); // Standings wait for the host.
        $this->flow('settings', ['settings' => ['standings_seconds' => 3]])->assertOk();
        $auto()->assertOk();
        $this->travel(9)->seconds();
        $this->flow('settings', ['auto_mode' => false])->assertOk();
        $auto()->assertStatus(409);
    }

    public function test_pause_and_extra_time(): void
    {
        $this->flow('start');
        $this->flow('next');
        $deadline = $this->flow('settings')->json('state.deadline');
        $this->travel(10)->seconds();
        $this->flow('pause')->assertJsonPath('state.next_at', null);
        $this->answer('A', 'R1-1')->assertStatus(409);
        $this->travel(100)->seconds();
        $this->assertEqualsWithDelta($deadline + 100000, $this->flow('resume')->json('state.deadline'), 1100);
        $this->answer('A', 'R1-1')->assertOk();
        $this->assertEqualsWithDelta($deadline + 115000, $this->flow('add-time', ['seconds' => 15])->json('state.deadline'), 1100);
        $this->answer('A', 'R1-1')->assertStatus(409); // More time is not a second try.
    }

    public function test_a_tiebreak_returns_to_the_same_place(): void
    {
        $this->flow('start');
        $this->flow('next');
        $this->flow('next');
        $this->flow('tiebreak', ['player_ids' => Player::pluck('id')->all()])->assertOk()->assertJsonPath('state.question.title', 'Extra-1');
        $this->answer('A', 'Extra-1')->assertOk();
        $this->flow('next');
        $this->assertSame('tiebreak_reveal Extra-1', $this->at());
        $this->flow('next');
        $this->flow('next');
        $this->assertSame('question R1-2', $this->at());
        $this->assertSame(5, (int) $this->player('A')->points);
        $this->flow('tiebreak', ['player_ids' => Player::pluck('id')->all()])->assertStatus(422);
    }

    public function test_buzzers(): void
    {
        $this->flow('start');
        $this->flow('next');
        $this->flow('buzzers-on')->assertJsonPath('state.next_at', null);
        $buzz = fn ($n) => $this->withHeaders(['X-Player-Token' => "token-$n"])->postJson('/api/buzz', ['player_id' => $this->player($n)->id, 'instance_id' => $this->instance->id]);
        $buzz('A')->assertOk();
        $this->flow('buzz-wrong')->assertOk()->assertJsonPath('state.buzzers.player', null);
        $buzz('A')->assertForbidden();
        $buzz('B')->assertOk();
        $this->flow('buzz-right')->assertOk()->assertJsonPath('state.phase', 'reveal');
        $this->assertSame([0, 5], [(int) $this->player('A')->points, (int) $this->player('B')->points]);
        $this->flow('next');
        $buzz('A')->assertOk(); // A new question turns every buzzer on again.
    }

    public function test_only_the_host_controls_and_everybody_hears(): void
    {
        Event::fake([GameStateEvent::class]);
        $other = new User;
        $other->forceFill(['email' => 'o@e.test', 'password' => 'x'])->save();
        $this->postJson('/api/game-flow', ['instance_id' => $this->instance->id, 'action' => 'start'])->assertUnauthorized();
        $this->actingAs($other, 'sanctum')->postJson('/api/game-flow', ['instance_id' => $this->instance->id, 'action' => 'start'])->assertForbidden();
        $this->actingAs($other, 'sanctum')->getJson("/api/host-state/{$this->instance->id}")->assertForbidden();
        $this->flow('start')->assertOk();
        Event::assertDispatchedTimes(GameStateEvent::class, 1);
    }

    public function test_sound_and_video(): void
    {
        Storage::fake('local');
        $id = $this->q['R1-1']->id;
        $mp3 = fn () => UploadedFile::fake()->createWithContent('a.mp3', "ID3\x03\x00\x00\x00\x00\x00\x00".str_repeat("\xFF\xFB\x90\x00".str_repeat("\0", 413), 20));
        $up = fn ($kind, $file) => $this->actingAs($this->user, 'sanctum')->post("/api/question-media/$id/$kind", [$kind => $file], ['Accept' => 'application/json']);
        $url = $up('audio', $mp3())->assertOk()->json('audio_url');
        $this->get($url, ['Range' => 'bytes=0-9'])->assertStatus(206)->assertHeader('Content-Type', 'audio/mpeg');
        file_put_contents($path = tempnam(sys_get_temp_dir(), 'up'), '<html><script>1</script></html>');
        $html = new UploadedFile($path, 'a.mp3', 'audio/mpeg', null, true);
        $up('audio', UploadedFile::fake()->createWithContent('a.php', '<?php'))->assertStatus(422);
        $up('audio', $html)->assertStatus(422);
        $up('script', $mp3())->assertNotFound();
        $this->deleteJson("/api/question-media/$id/audio")->assertOk();
        $this->assertNull($this->q['R1-1']->fresh()->audio_url);
    }
}
