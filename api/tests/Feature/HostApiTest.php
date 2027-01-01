<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\GameInstance;
use App\Models\Player;
use App\Models\Question;
use App\Models\Round;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Everything a host does outside a running game: games, rounds, questions, opening a game, players. */
class HostApiTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private User $stranger;
    private string $game;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->user, $this->stranger] = array_map(function (string $email) {
            $user = new User;
            $user->forceFill(['email' => $email, 'password' => 'x'])->save();

            return $user;
        }, ['host@e.test', 'stranger@e.test']);
        $this->game = fake()->uuid();
        $this->host()->postJson('/api/games', $this->gameData())->assertCreated();
    }

    private function host(): static
    {
        return $this->actingAs($this->user, 'sanctum');
    }

    private function gameData(array $changes = []): array
    {
        return $changes + ['id' => $this->game, 'title' => 'Spēle', 'description' => 'Apraksts', 'user_id' => 'me'];
    }

    private function roundData(array $changes = []): array
    {
        return $changes + ['id' => fake()->uuid(), 'title' => 'Kārta', 'disqualify_amount' => 0, 'answer_time' => 30, 'points' => 2, 'is_additional' => false, 'is_test' => false, 'game_id' => $this->game];
    }

    private function questionData(string $round, array $changes = []): array
    {
        return $changes + ['id' => fake()->uuid(), 'title' => 'Cik?', 'is_text_answer' => false, 'guidelines' => null, 'round_id' => $round, 'answers' => [
            ['id' => fake()->uuid(), 'text' => '1', 'is_correct' => true],
            ['id' => fake()->uuid(), 'text' => '2', 'is_correct' => false],
        ]];
    }

    private function newRound(array $changes = []): string
    {
        return $this->host()->postJson('/api/rounds', $this->roundData($changes))->assertCreated()->json('round.id');
    }

    private function newQuestion(string $round, array $changes = []): string
    {
        return $this->host()->postJson('/api/questions', $this->questionData($round, $changes))->assertCreated()->json('question.id');
    }

    private function open(array $changes = [])
    {
        return $this->host()->postJson('/api/activate', $changes + ['game_id' => $this->game, 'code' => 'ABC1', 'private' => false, 'end_date' => now()->addDays(2)->toDateString()]);
    }

    private function newPlayer(string $name, string $instance): Player
    {
        return Player::findOrFail($this->postJson('/api/create-player', ['player_name' => $name, 'instance_id' => $instance])->assertSuccessful()->json('id'));
    }

    public function test_a_game_belongs_to_whoever_made_it(): void
    {
        $this->assertSame($this->user->id, Game::findOrFail($this->game)->user_id);
        $this->host()->getJson('/api/games')->assertOk()->assertJsonCount(1, 'games');
        $this->actingAs($this->stranger, 'sanctum')->getJson('/api/games')->assertOk()->assertJsonCount(0, 'games');
    }

    public function test_changing_and_deleting_a_game(): void
    {
        $this->host()->putJson("/api/games/$this->game", $this->gameData(['title' => 'Cits', 'user_id' => $this->stranger->id]))->assertOk();
        $this->host()->getJson("/api/games/$this->game")->assertOk()->assertJsonPath('game.title', 'Cits')->assertJsonPath('game.user_id', $this->user->id);
        $this->host()->putJson("/api/games/$this->game", $this->gameData(['title' => '']))->assertUnprocessable();
        $round = $this->newRound();
        $question = $this->newQuestion($round);
        $this->host()->deleteJson("/api/games/$this->game")->assertOk();
        $this->assertNull(Game::find($this->game));
        $this->assertNull(Round::find($round));
        $this->assertNull(Question::find($question));
    }

    public function test_rounds_keep_their_order(): void
    {
        $first = $this->newRound(['title' => 'A']);
        $second = $this->newRound(['title' => 'B', 'is_test' => true]);
        $this->host()->putJson("/api/rounds/$first", $this->roundData(['id' => $first, 'title' => 'A2', 'points' => 5]))->assertOk();
        $rounds = $this->host()->getJson("/api/full-game/$this->game")->assertOk()->json('rounds');
        $this->assertSame([[$first, 'A2', 5], [$second, 'B', 2]], array_map(fn ($r) => [$r['id'], $r['title'], $r['points']], $rounds));
        $this->host()->deleteJson("/api/rounds/$first")->assertNoContent();
        $this->host()->getJson("/api/rounds/$first")->assertNotFound();
    }

    public function test_questions_and_their_answers(): void
    {
        $round = $this->newRound();
        $id = $this->newQuestion($round);
        $this->host()->putJson("/api/questions/$id", $this->questionData($round, ['id' => $id, 'title' => 'Cik tagad?', 'is_text_answer' => true, 'answers' => [
            ['id' => fake()->uuid(), 'text' => 'trīs', 'is_correct' => true],
        ]]))->assertOk();
        $question = $this->host()->getJson("/api/full-game/$this->game")->json('questions.0');
        $this->assertSame(['Cik tagad?', ['trīs']], [$question['title'], array_column($question['answers'], 'text')]);

        // A broken request changes nothing: the old answers must survive.
        $this->host()->putJson("/api/questions/$id", $this->questionData($round, ['id' => $id, 'answers' => [['id' => fake()->uuid(), 'is_correct' => true]]]))->assertUnprocessable();
        $this->assertSame(['trīs'], Question::find($id)->answers()->pluck('text')->all());

        // New answers come without an id, the server gives them one.
        $this->newQuestion($round, ['answers' => [['id' => '', 'text' => 'jā', 'is_correct' => true]]]);
        $this->assertSame(36, strlen(Question::where('id', '!=', $id)->sole()->answers()->sole()->id));
        $this->host()->deleteJson('/api/questions/'.Question::where('id', '!=', $id)->value('id'))->assertNoContent();

        $this->newQuestion($round, ['answers' => null]);
        $this->host()->deleteJson("/api/questions/$id")->assertNoContent();
        $this->assertSame(1, Question::count());
    }

    public function test_a_copy_has_everything_and_changes_on_its_own(): void
    {
        $question = $this->newQuestion($this->newRound());
        $this->open()->assertCreated();
        $copy = $this->host()->postJson("/api/duplicate-game/$this->game")->assertCreated()->json('game');
        $this->assertSame('Spēle (kopija)', $copy['title']);
        $this->assertNull($copy['last_activation']);
        $full = $this->host()->getJson("/api/full-game/{$copy['id']}")->assertOk()->json();
        $this->assertCount(1, $full['rounds']);
        $this->assertCount(2, $full['questions'][0]['answers']);
        $this->assertNotSame($question, $full['questions'][0]['id']);
        $this->host()->deleteJson("/api/questions/{$full['questions'][0]['id']}")->assertNoContent();
        $this->assertNotNull(Question::find($question));
    }

    public function test_strangers_and_visitors_cannot_touch_a_game(): void
    {
        $round = $this->newRound();
        $question = $this->newQuestion($round);
        $instance = $this->open()->json('id');
        $player = $this->newPlayer('A', $instance);
        $calls = [
            ['get', "games/$this->game"], ['put', "games/$this->game", $this->gameData()], ['delete', "games/$this->game"],
            ['get', "full-game/$this->game"], ['post', "duplicate-game/$this->game"], ['get', "gamerounds/$this->game"],
            ['post', 'rounds', $this->roundData()], ['put', "rounds/$round", $this->roundData(['id' => $round])], ['delete', "rounds/$round"],
            ['post', 'questions', $this->questionData($round)], ['put', "questions/$question", $this->questionData($round)], ['delete', "questions/$question"],
            ['delete', "question-media/$question/image"], ['post', 'activate', ['game_id' => $this->game, 'code' => 'X123', 'private' => false, 'end_date' => '2030-01-01']],
            ['get', "host-state/$instance"], ['post', 'game-flow', ['instance_id' => $instance, 'action' => 'start']], ['get', "instance-game/$instance"],
            ['get', "players/$instance"], ['post', 'disqualify-player', ['player_ids' => $player->id]], ['post', 'requalify-player', ['player_ids' => $player->id]],
            ['post', 'adjust-points', ['player_id' => $player->id, 'amount' => 5]], ['delete', "players/$player->id"],
        ];
        foreach ($calls as $call) {
            [$method, $path, $data] = $call + [2 => []];
            $this->app['auth']->forgetGuards();
            $this->assertSame(401, $this->json($method, "/api/$path", $data)->status(), "visitor: $method $path");
            $status = $this->actingAs($this->stranger, 'sanctum')->json($method, "/api/$path", $data)->status();
            $this->assertContains($status, [403, 404], "stranger: $method $path gave $status");
        }
        $this->assertSame(0, $player->fresh()->points);
        $this->assertSame('Spēle', Game::findOrFail($this->game)->title);
    }

    public function test_opening_a_game(): void
    {
        $this->open(['code' => 'AB'])->assertUnprocessable();
        $this->open()->assertCreated();
        $this->open(['code' => 'XYZ9'])->assertStatus(400)->assertJsonPath('message', 'Game instance already active.');
        $other = fake()->uuid();
        $this->host()->postJson('/api/games', $this->gameData(['id' => $other]))->assertCreated();
        $this->open(['game_id' => $other])->assertStatus(400)->assertJsonPath('message', 'Code already in use.');
        $this->open(['game_id' => $other, 'code' => 'XYZ9', 'private' => true])->assertCreated();

        // Private games are not listed, but the code works.
        $listed = $this->postJson('/api/instance-index')->assertOk()->json('game_instances');
        $this->assertSame(['ABC1'], array_column($listed, 'code'));
        $this->postJson('/api/join', ['code' => 'XYZ9'])->assertOk();
    }

    public function test_joining(): void
    {
        $instance = $this->open()->json('id');
        $this->postJson('/api/join', ['code' => 'ABC1'])->assertOk()->assertJsonPath('id', $instance)->assertJsonPath('title', 'Spēle');
        $this->postJson('/api/join', ['code' => 'NOPE'])->assertNotFound();
        $this->postJson('/api/join', ['code' => 'A'])->assertStatus(400);
        $this->newPlayer('Anna', $instance);
        $this->assertGreaterThanOrEqual(400, $this->postJson('/api/create-player', ['player_name' => 'Anna', 'instance_id' => $instance])->status());
        $this->assertSame(1, Player::count());
        GameInstance::whereKey($instance)->update(['end_date' => now()->subMinute()]);
        $this->postJson('/api/join', ['code' => 'ABC1'])->assertNotFound();
    }

    public function test_managing_players(): void
    {
        $instance = $this->open()->json('id');
        [$a, $b] = [$this->newPlayer('A', $instance), $this->newPlayer('B', $instance)];
        $this->host()->postJson('/api/disqualify-player', ['player_ids' => "$a->id,$b->id"])->assertOk();
        $this->assertSame(2, Player::where('is_disqualified', true)->count());
        $this->host()->postJson('/api/requalify-player', ['player_ids' => $a->id])->assertOk();
        $this->assertFalse((bool) $a->fresh()->is_disqualified);

        $this->host()->postJson('/api/adjust-points', ['player_id' => $a->id, 'amount' => 3])->assertOk();
        $this->host()->postJson('/api/adjust-points', ['player_id' => $a->id, 'amount' => -1])->assertOk()->assertJsonPath('points', 2);
        $this->host()->postJson('/api/adjust-points', ['player_id' => $a->id, 'amount' => 'daudz'])->assertUnprocessable();
        $this->host()->postJson('/api/adjust-points', ['player_id' => $a->id])->assertUnprocessable();

        $this->host()->deleteJson("/api/players/$b->id")->assertOk();
        $this->host()->getJson("/api/players/$instance")->assertOk()->assertJsonCount(1, 'players');
    }

    public function test_live_updates_are_private(): void
    {
        $instance = $this->open()->json('id');
        $reply = $this->postJson('/api/create-player', ['player_name' => 'A', 'instance_id' => $instance])->json();
        config(['broadcasting.default' => 'pusher', 'broadcasting.connections.pusher' => ['driver' => 'pusher', 'key' => 'k', 'secret' => 's', 'app_id' => 'a', 'options' => []]]);
        $auth = function (string $channel, array $headers = []) {
            return $this->flushHeaders()->withHeaders($headers)->postJson('/api/broadcasting/auth', ['socket_id' => '1.2', 'channel_name' => $channel])->status();
        };
        $player = ['X-Player-Id' => $reply['id'], 'X-Player-Token' => $reply['token']];
        $this->app['auth']->forgetGuards();
        $this->assertSame(403, $auth("private-game.$instance"));
        $this->assertSame(200, $auth("private-game.$instance", $player));
        $this->assertSame(200, $auth("private-player.{$reply['id']}", $player));
        $this->assertSame(403, $auth("private-buzzer.$instance", $player));
        $this->assertSame(403, $auth("private-game.$instance", ['X-Player-Token' => 'wrong'] + $player));
        $this->assertSame(403, $auth('private-player.'.fake()->uuid(), $player));
        $this->actingAs($this->stranger, 'sanctum');
        $this->assertSame(403, $auth("private-game.$instance"));
        $this->actingAs($this->user, 'sanctum');
        $this->assertSame(200, $auth("private-buzzer.$instance"));
    }

    public function test_signing_out(): void
    {
        $token = $this->user->createToken('t')->plainTextToken;
        $this->app['auth']->forgetGuards();
        $headers = ['Authorization' => "Bearer $token"];
        $this->withHeaders($headers)->getJson('/api/games')->assertOk();
        $this->withHeaders($headers)->postJson('/api/auth/logout')->assertSuccessful();
        $this->app['auth']->forgetGuards();
        $this->withHeaders($headers)->getJson('/api/games')->assertUnauthorized();
    }
}
