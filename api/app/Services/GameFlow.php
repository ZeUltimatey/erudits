<?php

namespace App\Services;

use App\Events\GameStateEvent;
use App\Models\Buzzer;
use App\Models\GameInstance;
use App\Models\Player;
use App\Models\Question;
use App\Models\Round;
use App\Models\UsedAdditionalQuestions;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Moves a game from step to step:
 *
 *   lobby > round_intro > question > reveal > question > ... > standings > round_intro > ... > finished
 *
 * A test round has one long question step and no reveal. A tiebreak can be
 * started at any time and ends in the standings, from where the game goes on.
 *
 * The main screen and the host's page both ask for the next automatic step.
 * They send the version they saw, so a step is never taken twice.
 */
class GameFlow
{
    /** Run one action and tell everybody the new state. */
    public function run(string $instanceId, string $action, array $input = []): GameState
    {
        DB::transaction(function () use ($instanceId, $action, $input) {
            $instance = GameInstance::whereKey($instanceId)->lockForUpdate()->firstOrFail();
            if (isset($input['version']) && (int) $input['version'] !== (int) $instance->state_version) {
                throw new HttpException(409, 'Spēle jau ir pagājusi tālāk.');
            }
            if (!empty($input['auto'])) {
                $this->checkAutomaticStep($instance);
            }
            if (!$instance->game_started && !in_array($action, ['start', 'settings', 'end'], true)) {
                $this->refuse('Spēle nav sākta.');
            }

            match ($action) {
                'start' => $this->start($instance),
                'next' => $this->next($instance),
                'previous' => $this->previous($instance),
                'goto' => $this->goto($instance, $input),
                'standings' => $this->enter($instance, 'standings'),
                'pause' => $this->pause($instance),
                'resume' => $this->resume($instance),
                'add-time' => $this->addTime($instance, (int) ($input['seconds'] ?? 10)),
                'settings' => $this->settings($instance, $input),
                'tiebreak' => $this->tiebreak($instance, $input['player_ids'] ?? []),
                'buzzers-on' => $this->buzzers($instance, true),
                'buzzers-off' => $this->buzzers($instance, false),
                'buzzers-clear' => $this->clearBuzzers($instance),
                'buzz-right' => $this->judgeBuzz($instance, true),
                'buzz-wrong' => $this->judgeBuzz($instance, false),
                'end' => $instance->fill(['phase' => 'finished', 'end_date' => now(), 'started_at' => null, 'paused_at' => null, 'game_started' => false, 'buzzers_mode' => false]),
            };

            $instance->state_version++;
            $instance->save();
        });

        return $this->broadcast($instanceId);
    }

    /** A live update that fails must not undo the step: phones also ask by themselves. */
    public function broadcast(string $instanceId): GameState
    {
        $state = new GameState(GameInstance::findOrFail($instanceId));
        try {
            broadcast(new GameStateEvent($instanceId, $state->toArray()));
        } catch (\Throwable $e) {
            report($e);
        }

        return $state;
    }

    private function refuse(string $message): never
    {
        throw new HttpException(422, $message);
    }

    /** The server decides whether it is time, whatever clock the browser has. */
    private function checkAutomaticStep(GameInstance $instance): void
    {
        $state = new GameState($instance);
        $nextAt = $state->nextAt();
        if ($nextAt !== null && now()->getTimestampMs() >= $nextAt - 250) {
            return;
        }
        if ($instance->auto_mode && !$instance->paused_at && !$instance->buzzers_mode
            && $state->isAnswering() && $state->settings()['on_all_answered']) {
            $host = $state->forHost();
            if ($host['expected'] > 0 && $host['answered'] >= $host['expected']) {
                return;
            }
        }
        throw new HttpException(409, 'Vēl nav laiks.');
    }

    private function rounds(GameInstance $instance): Collection
    {
        return Round::where('game_id', $instance->game_id)->where('is_additional', false)->orderBy('order')->get();
    }

    private function questions(?string $roundId): Collection
    {
        return $roundId ? Question::where('round_id', $roundId)->orderBy('order')->get() : collect();
    }

    private function enter(GameInstance $instance, string $phase): void
    {
        $instance->fill(['phase' => $phase, 'started_at' => now(), 'extra_seconds' => 0, 'paused_at' => null]);
    }

    private function enterRound(GameInstance $instance, Round $round): void
    {
        $this->enter($instance, 'round_intro');
        $instance->fill(['current_round' => $round->id, 'current_question' => null, 'buzzers_mode' => false]);
    }

    private function open(GameInstance $instance, ?Question $question, string $phase = 'question'): void
    {
        $this->enter($instance, $phase);
        if ($phase === 'question') {
            $instance->current_question = $question?->id;
        }
        Player::where('instance_id', $instance->id)->where('round_finished', 1)->update(['round_finished' => 0]);
        if ($instance->buzzers_mode) {
            $this->clearBuzzers($instance);
        }
    }

    private function start(GameInstance $instance): void
    {
        if ($instance->game_started) {
            $this->refuse('Spēle jau ir sākta.');
        }
        if ($instance->end_date && now()->greaterThanOrEqualTo($instance->end_date)) {
            $this->refuse('Spēle ir noslēgusies.');
        }
        if (Player::where('instance_id', $instance->id)->count() < 2) {
            $this->refuse('Vajag vismaz divus spēlētājus.');
        }
        $round = $this->rounds($instance)->first() ?? $this->refuse('Spēlē nav nevienas kārtas.');
        $instance->game_started = true;
        $this->enterRound($instance, $round);
    }

    private function next(GameInstance $instance): void
    {
        $questions = $this->questions($instance->current_round);
        $isTest = (bool) Round::whereKey($instance->current_round)->value('is_test');
        $position = $questions->search(fn ($q) => $q->id === $instance->current_question);
        $following = $isTest || $position === false ? null : $questions->get($position + 1);

        match ($instance->phase) {
            'round_intro' => $questions->isEmpty()
                ? $this->enter($instance, 'standings')
                : $this->open($instance, $isTest ? null : $questions->first()),
            'question' => $this->enter($instance, $isTest ? 'standings' : 'reveal'),
            'reveal' => $following ? $this->open($instance, $following) : $this->enter($instance, 'standings'),
            'tiebreak' => $this->enter($instance, 'tiebreak_reveal'),
            'tiebreak_reveal' => $this->enter($instance, 'standings'),
            'standings' => $this->afterStandings($instance, $following),
            default => $this->refuse('Spēle ir noslēgusies.'),
        };
    }

    private function afterStandings(GameInstance $instance, ?Question $following): void
    {
        if ($following) {
            $this->open($instance, $following);

            return;
        }
        $rounds = $this->rounds($instance);
        $round = $rounds->get($rounds->search(fn ($r) => $r->id === $instance->current_round) + 1);
        $round ? $this->enterRound($instance, $round) : $this->enter($instance, 'finished');
    }

    /** Open the question before this one. From the standings that is the one just played. */
    private function previous(GameInstance $instance): void
    {
        $steps = $this->rounds($instance)->flatMap(fn ($round) => $round->is_test
            ? [[$round, null]]
            : $this->questions($round->id)->map(fn ($q) => [$round, $q])->all())->values();
        $played = $steps->search(fn ($s) => $s[0]->id === $instance->current_round && $s[1]?->id === $instance->current_question);

        if ($instance->phase === 'round_intro') {
            $order = $this->rounds($instance)->pluck('id')->flip();
            $target = $steps->filter(fn ($s) => $order[$s[0]->id] < $order[$instance->current_round])->last();
        } elseif ($played === false) {
            $target = null;
        } else {
            $target = $steps->get(in_array($instance->phase, ['question', 'reveal'], true) ? $played - 1 : $played);
        }
        if (!$target) {
            $this->refuse('Šis ir pirmais jautājums.');
        }
        $this->openStep($instance, ...$target);
    }

    private function openStep(GameInstance $instance, Round $round, ?Question $question): void
    {
        $instance->current_round = $round->id;
        $this->open($instance, $question);
    }

    private function goto(GameInstance $instance, array $input): void
    {
        $question = isset($input['question_id']) ? Question::find($input['question_id']) : null;
        $round = $this->rounds($instance)->firstWhere('id', $question?->round_id ?? $input['round_id'] ?? null)
            ?? $this->refuse('Šo jautājumu nevar atvērt.');
        $question ? $this->openStep($instance, $round, $round->is_test ? null : $question) : $this->enterRound($instance, $round);
    }

    private function pause(GameInstance $instance): void
    {
        $instance->paused_at ??= now();
    }

    private function resume(GameInstance $instance): void
    {
        if ($instance->paused_at) {
            $instance->extra_seconds += max(0, (now()->getTimestampMs() - GameState::ms($instance->paused_at)) / 1000);
            $instance->paused_at = null;
        }
    }

    private function addTime(GameInstance $instance, int $seconds): void
    {
        $state = new GameState($instance);
        if (!$state->isAnswering()) {
            $this->refuse('Laiku var pievienot tikai jautājumam.');
        }
        // Time that ran out while the question stayed open does not eat the new time.
        $overdue = max(0, ((GameState::ms($instance->paused_at) ?? now()->getTimestampMs()) - ($state->deadline() ?? PHP_INT_MAX)) / 1000);
        $instance->extra_seconds += $overdue + max(5, min(600, $seconds));
    }

    private function settings(GameInstance $instance, array $input): void
    {
        if (isset($input['auto_mode'])) {
            $instance->auto_mode = (bool) $input['auto_mode'];
        }
        if (isset($input['settings'])) {
            $instance->flow_settings = array_merge(
                (new GameState($instance))->settings(),
                array_intersect_key($input['settings'], GameState::DEFAULT_SETTINGS)
            );
        }
    }

    private function tiebreak(GameInstance $instance, array $playerIds): void
    {
        $tied = Player::where('instance_id', $instance->id)->where('is_disqualified', false)->whereIn('id', $playerIds)->pluck('id')->all();
        if (count($tied) < 2) {
            $this->refuse('Izvēlies vismaz divus spēlētājus.');
        }
        $question = Question::whereIn('round_id', Round::where('game_id', $instance->game_id)->where('is_additional', true)->pluck('id'))
            ->whereNotIn('id', UsedAdditionalQuestions::where('game_instance_id', $instance->id)->pluck('question_id'))
            ->get()->shuffle()->first() ?? $this->refuse('Papildjautājumu vairs nav.');

        UsedAdditionalQuestions::create(['game_instance_id' => $instance->id, 'question_id' => $question->id, 'player_ids' => $tied]);
        $instance->buzzers_mode = false;
        $this->open($instance, null, 'tiebreak');
    }

    private function buzzers(GameInstance $instance, bool $on): void
    {
        $instance->buzzers_mode = $on;
        $this->clearBuzzers($instance);
        if (!$on && in_array($instance->phase, ['question', 'tiebreak'], true)) {
            // The clock stood still meanwhile, so the question starts afresh.
            $this->enter($instance, $instance->phase);
        }
    }

    private function clearBuzzers(GameInstance $instance): void
    {
        Buzzer::where('instance_id', $instance->id)->where('active', true)->update(['active' => 0]);
        Player::where('instance_id', $instance->id)->update(['buzzer_enabled' => (bool) $instance->buzzers_mode]);
    }

    private function judgeBuzz(GameInstance $instance, bool $right): void
    {
        $buzz = Buzzer::where('instance_id', $instance->id)->where('active', true)->orderBy('buzzed_at')->first()
            ?? $this->refuse('Neviens vēl nav nospiedis pogu.');
        $buzz->update(['active' => 0]);
        if (!$right) {
            return; // The others can still press. This player's buzzer stays off.
        }
        $state = new GameState($instance);
        Player::whereKey($buzz->player_id)->increment('points', (int) $state->round?->points);
        if ($state->isAnswering()) {
            $this->enter($instance, $state->isTiebreak() ? 'tiebreak_reveal' : 'reveal');
        }
    }
}
