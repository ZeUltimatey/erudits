<?php

namespace Tests\Feature;

use App\Events\BuzzerEvent;
use App\Models\Answer;
use App\Models\Buzzer;
use App\Models\Game;
use App\Models\GameInstance;
use App\Models\Player;
use App\Models\PlayerAnswer;
use App\Models\Question;
use App\Models\Round;
use App\Models\UsedAdditionalQuestions;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class FairPlayTest extends TestCase
{
    use RefreshDatabase;

    private Game $game;

    private GameInstance $instance;

    private Player $player;

    protected function setUp(): void
    {
        parent::setUp();

        $user = new User;
        $user->forceFill(['email' => 'h@e.test', 'password' => 'x'])->save();
        $this->game = new Game;
        $this->game->forceFill(['id' => fake()->uuid(), 'title' => 'G', 'description' => 'D', 'user_id' => $user->id])->save();
        $this->instance = GameInstance::create(['game_id' => $this->game->id, 'code' => 'abc', 'private' => false, 'end_date' => now()->addDays(2), 'game_started' => true]);
        $this->player = $this->player('A');
    }

    private function player(string $name): Player
    {
        $player = new Player(['player_name' => $name, 'instance_id' => $this->instance->id]);
        $player->token_hash = hash('sha256', "token-$name");
        $player->save();

        return $player;
    }

    /** @return array{Question, Answer, Answer} question, right answer, wrong answer */
    private function question(array $round = [], bool $text = false, string $right = 'Rīga', ?Round $in = null): array
    {
        $in ??= Round::create($round + ['title' => 'R', 'points' => 5, 'answer_time' => 30, 'game_id' => $this->game->id, 'order' => 1]);
        $question = Question::create(['title' => 'Q', 'is_text_answer' => $text, 'round_id' => $in->id, 'order' => 1]);
        $a = Answer::create(['text' => $right, 'is_correct' => true, 'question_id' => $question->id]);
        $b = Answer::create(['text' => 'Wrong', 'is_correct' => false, 'question_id' => $question->id]);

        return [$question, $a, $b];
    }

    private function open(Question $question): void
    {
        $this->instance->update(['current_round' => $question->round_id, 'current_question' => $question->id, 'started_at' => now()]);
    }

    private function answer(Question $question, ?string $answer, array $extra = [])
    {
        return $this->withHeaders(['X-Player-Id' => $this->player->id, 'X-Player-Token' => 'token-A'])
            ->postJson('/api/player-answers', $extra + ['player_id' => $this->player->id, 'question_id' => $question->id, 'round_id' => $question->round_id, 'answer' => $answer]);
    }

    private function assertPoints(int $points): void
    {
        $this->assertSame($points, (int) $this->player->fresh()->points);
    }

    public function test_right_answer_counts_once(): void
    {
        [$q, $right] = $this->question();
        $this->open($q);
        $this->answer($q, $right->id)->assertOk();
        $this->answer($q, $right->id)->assertStatus(409);
        $this->answer($q, $right->id)->assertStatus(409);
        $this->assertPoints(5);
        $this->assertTrue((bool) $this->player->fresh()->round_finished);
    }

    public function test_option_sent_as_text_is_wrong(): void
    {
        [$q] = $this->question();
        $this->open($q);
        $this->answer($q, 'Wrong')->assertOk();
        $this->assertPoints(0);
        $this->assertFalse(PlayerAnswer::sole()->is_answer_correct);
    }

    public function test_answer_and_round_of_another_question_do_not_count(): void
    {
        [$q] = $this->question();
        [$other, $otherRight] = $this->question(['points' => 100, 'order' => 2]);
        $this->open($q);
        $this->answer($other, $otherRight->id)->assertStatus(409);
        $this->answer($q, $otherRight->id, ['round_id' => $other->round_id])->assertOk();
        $this->assertPoints(0);
    }

    public function test_late_answers_and_stopped_games_do_not_count(): void
    {
        [$q, $right] = $this->question();
        $this->open($q);
        $this->travel(35)->seconds();
        $this->answer($q, $right->id)->assertOk();
        [$q2, $right2] = $this->question();
        $this->open($q2);
        $this->travel(41)->seconds();
        $this->answer($q2, $right2->id)->assertStatus(409);
        $this->open($q2);
        $this->instance->update(['game_started' => false]);
        $this->answer($q2, $right2->id)->assertStatus(409);
        $this->assertPoints(5);
    }

    public function test_test_round_answers_can_change_without_extra_points(): void
    {
        [$q, $right, $wrong] = $this->question(['is_test' => true]);
        $this->instance->update(['current_round' => $q->round_id, 'started_at' => now()]);
        foreach ([[$right, 5], [$right, 5], [$wrong, 0], [$right, 5]] as [$answer, $points]) {
            $this->answer($q, $answer->id)->assertOk();
            $this->assertPoints($points);
        }
        $this->assertSame(1, PlayerAnswer::count());
        $this->assertFalse((bool) $this->player->fresh()->round_finished);
    }

    public function test_host_can_open_a_question_again(): void
    {
        [$q, $right] = $this->question();
        $this->open($q);
        $this->answer($q, $right->id)->assertOk();
        $this->travel(5)->seconds();
        $this->open($q);
        $this->answer($q, $right->id)->assertOk();
        $this->assertPoints(5);
    }

    public function test_text_answers(): void
    {
        foreach ([['Rīga!', 'Rīga', 5], ['  Vecā   Rīga ', 'Vecā Rīga', 5], ['Rga', 'Rīga', 0], ['Волга', 'Москва', 0], ['', 'Москва', 0], ['Wrong', 'Rīga', 0], [str_repeat('ā', 300), 'Rīga', 0]] as [$given, $right, $points]) {
            $this->player->refresh()->update(['points' => 0]);
            [$q] = $this->question([], true, $right);
            $this->open($q);
            $this->answer($q, $given)->assertOk();
            $this->assertPoints($points);
        }
    }

    public function test_tiebreak_counts_once_and_disqualified_get_nothing(): void
    {
        [$q] = $this->question();
        $this->open($q);
        [$extra, $right] = $this->question(['is_additional' => true, 'points' => 3]);
        $this->answer($extra, $right->id)->assertStatus(409);
        UsedAdditionalQuestions::create(['game_instance_id' => $this->instance->id, 'question_id' => $extra->id]);
        $this->answer($extra, $right->id)->assertOk();
        $this->answer($extra, $right->id)->assertStatus(409);
        $this->assertPoints(3);

        $this->player->update(['is_disqualified' => true]);
        $this->answer($q, Answer::where('question_id', $q->id)->where('is_correct', true)->value('id'))->assertOk();
        $this->assertPoints(3);
    }

    public function test_only_open_questions_can_be_read_and_only_by_players(): void
    {
        [$q] = $this->question();
        [$later] = $this->question(in: $q->round);
        $this->open($q);
        $id = $this->instance->id;
        foreach (['round-info', 'round-questions', 'current-question'] as $page) {
            $this->getJson("/api/$page/$id")->assertNotFound();
            $this->withHeaders(['X-Player-Id' => $this->player->id, 'X-Player-Token' => 'bad'])->getJson("/api/$page/$id")->assertForbidden();
            $this->withHeaders(['X-Player-Id' => $this->player->id, 'X-Player-Token' => 'token-A']);
            $this->assertStringNotContainsString($later->id, $this->getJson("/api/$page/$id")->assertOk()->assertSee($q->id)->getContent());
            $this->flushHeaders();
        }

        $q->round->update(['is_test' => true]);
        $this->withHeaders(['X-Player-Id' => $this->player->id, 'X-Player-Token' => 'token-A'])
            ->getJson("/api/round-questions/$id")->assertSee($later->id);
    }

    public function test_disqualified_player_cannot_buzz_or_come_back(): void
    {
        $this->instance->update(['buzzers_mode' => 1]);
        $buzz = fn () => $this->withHeaders(['X-Player-Token' => 'token-A'])->postJson('/api/buzz', ['player_id' => $this->player->id, 'instance_id' => $this->instance->id]);
        $buzz()->assertForbidden();
        $this->player->update(['buzzer_enabled' => true, 'is_disqualified' => true]);
        $buzz()->assertForbidden();
        $this->player->update(['is_disqualified' => false]);
        $buzz()->assertOk();

        $new = ['player_name' => 'New', 'instance_id' => $this->instance->id];
        $this->postJson('/api/create-player', $new)->assertStatus(400);
        $this->instance->update(['game_started' => false]);
        $this->postJson('/api/create-player', $new)->assertCreated();
        $this->instance->update(['end_date' => now()->subDay()]);
        $this->postJson('/api/create-player', ['player_name' => 'Late'] + $new)->assertStatus(400);
    }

    public function test_visitors_have_their_own_request_limit(): void
    {
        $from = fn (string $ip) => $this->withServerVariables(['REMOTE_ADDR' => '172.18.0.1'])->withHeaders(['X-Forwarded-For' => "9.9.9.9, $ip"]);
        for ($i = 0; $i < 90; $i++) {
            $from('192.0.2.1')->postJson('/api/join', ['code' => 'zzz'])->assertNotFound();
        }
        $from('192.0.2.1')->postJson('/api/join', ['code' => 'zzz'])->assertStatus(429);
        $from('192.0.2.2')->postJson('/api/join', ['code' => 'zzz'])->assertNotFound();
    }

    private function host(string $url, array $data = [])
    {
        return $this->actingAs(User::sole(), 'sanctum')->postJson("/api/$url", $data + ['instance_id' => $this->instance->id]);
    }

    public function test_next_on_the_last_question_does_not_open_it_again(): void
    {
        [$q, $right, $wrong] = $this->question();
        $this->instance->update(['current_round' => $q->round_id]);
        $this->host('next-question')->assertOk();
        $openedAt = $this->instance->fresh()->started_at;
        $this->assertNotNull($openedAt);
        $this->answer($q, $wrong->id)->assertOk();
        $this->travel(5)->seconds();

        foreach (['next-question', 'previous-question'] as $button) {
            $this->host($button)->assertStatus(400);
            $this->assertEquals($openedAt, $this->instance->fresh()->started_at);
            $this->answer($q, $right->id)->assertStatus(409);
        }
        $this->assertPoints(0);
    }

    public function test_next_and_previous_question_start_the_clock(): void
    {
        [$first] = $this->question();
        $second = Question::create(['title' => 'Q2', 'is_text_answer' => false, 'round_id' => $first->round_id, 'order' => 2]);
        $this->open($first);
        foreach (['next-question' => $second, 'previous-question' => $first] as $button => $question) {
            $this->travel(60)->seconds();
            $this->host($button)->assertOk();
            $this->assertSame($question->id, $this->instance->fresh()->current_question);
            $this->assertEqualsWithDelta(now()->timestamp, Carbon::parse($this->instance->fresh()->started_at)->timestamp, 1);
        }
    }

    public function test_only_the_first_buzz_counts_and_is_broadcast(): void
    {
        Event::fake([BuzzerEvent::class]);
        $this->instance->update(['buzzers_mode' => 1]);
        $buzz = fn (Player $player, string $name) => $this->withHeaders(['X-Player-Token' => "token-$name"])
            ->postJson('/api/buzz', ['player_id' => $player->id, 'instance_id' => $this->instance->id]);
        $other = $this->player('B');
        Player::query()->update(['buzzer_enabled' => true]);

        $buzz($this->player, 'A')->assertOk();
        $buzz($other, 'B')->assertStatus(400)->assertJson(['message' => 'Another buzzer was faster!']);
        $this->assertSame($this->player->id, Buzzer::sole()->player_id);
        Event::assertDispatchedTimes(BuzzerEvent::class, 1);
        $this->assertTrue((bool) $other->fresh()->buzzer_enabled);

        $this->host('buzzer-clear')->assertOk();
        $buzz($other, 'B')->assertOk();
        Event::assertDispatchedTimes(BuzzerEvent::class, 2);

        $this->host('buzzer-clear')->assertOk();
        $this->instance->update(['buzzers_mode' => 0]);
        $buzz($other, 'B')->assertStatus(400)->assertJson(['message' => 'Buzzers are not initialized']);
    }

    public function test_only_tied_players_can_answer_a_tiebreak(): void
    {
        [$q, $right] = $this->question(['is_additional' => true, 'points' => 3]);
        $tied = $this->player('B');
        $this->host('tiebreak', ['player_ids' => [$tied->id]])->assertOk();
        $this->assertSame([$tied->id], UsedAdditionalQuestions::sole()->player_ids);
        $this->answer($q, $right->id)->assertStatus(409);
        $this->assertPoints(0);

        UsedAdditionalQuestions::sole()->update(['player_ids' => [$tied->id, $this->player->id]]);
        $this->answer($q, $right->id)->assertOk();
        $this->assertPoints(3);
    }

    public function test_a_game_has_a_player_limit(): void
    {
        $this->instance->update(['game_started' => false]);
        $new = fn (string $name) => $this->postJson('/api/create-player', ['player_name' => $name, 'instance_id' => $this->instance->id]);
        for ($i = Player::count(); $i < 299; $i++) {
            $this->player("P$i");
        }
        $new('P5')->assertStatus(400)->assertJson(['error' => 'Player already exists.']);
        $new('Last')->assertCreated();
        $new('Extra')->assertStatus(400)->assertJson(['error' => 'Spēle ir pilna.']);
        $this->assertSame(300, Player::count());
    }

    public function test_new_players_are_limited_per_game_and_address(): void
    {
        $this->instance->update(['game_started' => false]);
        $game2 = GameInstance::create(['game_id' => $this->game->id, 'code' => 'def', 'private' => false, 'end_date' => now()->addDays(2)]);
        $join = fn (string $ip, string $instance) => $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->postJson('/api/create-player', ['player_name' => 'A', 'instance_id' => $instance]);
        for ($i = 0; $i < 100; $i++) {
            $join('192.0.2.1', $this->instance->id)->assertStatus(400);
        }
        $join('192.0.2.1', $this->instance->id)->assertStatus(429)->assertJsonStructure(['error']);
        $join('192.0.2.1', strtoupper($this->instance->id))->assertStatus(429);
        $join('192.0.2.1', $game2->id)->assertCreated();
        for ($i = 0; $i < 100; $i++) {
            $join('192.0.2.2', $this->instance->id)->assertStatus(400);
        }
        $join('192.0.2.3', $this->instance->id)->assertStatus(429);
    }
}
