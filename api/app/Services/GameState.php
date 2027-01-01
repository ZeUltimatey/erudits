<?php

namespace App\Services;

use App\Models\Answer;
use App\Models\Buzzer;
use App\Models\Game;
use App\Models\GameInstance;
use App\Models\Player;
use App\Models\PlayerAnswer;
use App\Models\Question;
use App\Models\Round;
use App\Models\UsedAdditionalQuestions;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * What everybody may see of a running game. Phones, the main screen and the
 * host all draw from this, so they always show the same step.
 *
 * Right answers are only in here once they have been revealed.
 */
class GameState
{
    /** Seconds per step before the game moves on by itself. null waits for the host. */
    public const DEFAULT_SETTINGS = [
        'intro_seconds' => 5,
        'reveal_seconds' => 8,
        'standings_seconds' => null,
        'on_time_up' => true,
        'on_all_answered' => true,
    ];

    // Lets answers typed at the last second arrive before the question closes.
    private const CLOSE_DELAY_MS = 1500;

    public GameInstance $instance;
    public Game $game;
    public ?Round $round;
    public ?Question $question;
    public ?UsedAdditionalQuestions $tiebreak = null;

    public function __construct(GameInstance $instance)
    {
        $this->instance = $instance;
        $this->game = Game::findOrFail($instance->game_id);
        $this->round = $instance->current_round ? Round::find($instance->current_round) : null;
        $this->question = $instance->current_question ? Question::find($instance->current_question) : null;

        if ($this->isTiebreak()) {
            $this->tiebreak = UsedAdditionalQuestions::where('game_instance_id', $instance->id)->latest('id')->first();
            $this->question = $this->tiebreak ? Question::find($this->tiebreak->question_id) : null;
            $this->round = $this->question ? Round::find($this->question->round_id) : $this->round;
        }
    }

    public function isTiebreak(): bool
    {
        return in_array($this->instance->phase, ['tiebreak', 'tiebreak_reveal'], true);
    }

    public function isAnswering(): bool
    {
        return in_array($this->instance->phase, ['question', 'tiebreak'], true);
    }

    public static function ms(?string $time): ?int
    {
        return $time ? Carbon::parse($time)->getTimestampMs() : null;
    }

    public function settings(): array
    {
        return array_merge(self::DEFAULT_SETTINGS, $this->instance->flow_settings ?? []);
    }

    /** When the open question closes, in milliseconds. */
    public function deadline(): ?int
    {
        if (!$this->isAnswering() || $this->instance->buzzers_mode || !$this->instance->started_at || !$this->round) {
            return null;
        }

        return self::ms($this->instance->started_at) + (int) (($this->round->answer_time + $this->instance->extra_seconds) * 1000);
    }

    /** When the game moves on by itself, or null if it waits for the host. */
    public function nextAt(): ?int
    {
        $i = $this->instance;
        if (!$i->auto_mode || $i->paused_at || $i->buzzers_mode || !$i->game_started || !$i->started_at) {
            return null;
        }
        $settings = $this->settings();
        if ($this->isAnswering()) {
            return $settings['on_time_up'] ? $this->deadline() + self::CLOSE_DELAY_MS : null;
        }
        $seconds = match ($i->phase) {
            'round_intro' => $settings['intro_seconds'],
            'reveal', 'tiebreak_reveal' => $settings['reveal_seconds'],
            'standings' => $settings['standings_seconds'],
            default => null,
        };

        return $seconds === null ? null : self::ms($i->started_at) + (int) (($seconds + $i->extra_seconds) * 1000);
    }

    private function questionData(Question $question): array
    {
        return [
            'id' => $question->id,
            'title' => $question->title,
            'is_text_answer' => (bool) $question->is_text_answer,
            'guidelines' => $question->guidelines,
            'image_url' => $question->image_url,
            'audio_url' => $question->audio_url,
            'video_url' => $question->video_url,
            'order' => $question->order,
            // Never the right answers of a typed question.
            'options' => $question->is_text_answer ? [] : Answer::where('question_id', $question->id)
                ->orderBy('created_at')->orderBy('id')->get(['id', 'text'])->toArray(),
        ];
    }

    public function toArray(): array
    {
        $i = $this->instance;
        $phase = $i->phase;
        $showsQuestion = in_array($phase, ['question', 'reveal', 'tiebreak', 'tiebreak_reveal'], true);
        $questions = $this->round ? Question::where('round_id', $this->round->id)->orderBy('order')->get() : collect();
        $isTest = (bool) $this->round?->is_test;
        $rounds = Round::where('game_id', $this->game->id)->where('is_additional', false)->orderBy('order')->pluck('id');
        $question = $showsQuestion && !$isTest ? $this->question : null;
        $revealed = in_array($phase, ['reveal', 'tiebreak_reveal'], true) && $question;
        $buzzed = $i->buzzers_mode
            ? Buzzer::with('player:id,player_name')->where('instance_id', $i->id)->where('active', true)->orderBy('buzzed_at')->first()?->player
            : null;

        return [
            'id' => $i->id,
            'version' => (int) $i->state_version,
            'now' => now()->getTimestampMs(),
            'phase' => $phase,
            'title' => $this->game->title,
            'code' => $i->code,
            'started' => (bool) $i->game_started,
            'ended' => $i->end_date && now()->greaterThanOrEqualTo($i->end_date),
            'paused_at' => self::ms($i->paused_at),
            'auto' => (bool) $i->auto_mode,
            'next_at' => $this->nextAt(),
            'deadline' => $this->deadline(),
            'round' => $this->round && $phase !== 'lobby' ? [
                'id' => $this->round->id,
                'title' => $this->round->title,
                'number' => $this->round->is_additional ? null : $rounds->search($this->round->id) + 1,
                'total' => $rounds->count(),
                'is_test' => $isTest,
                'points' => (int) $this->round->points,
                'answer_time' => (float) $this->round->answer_time,
                'question_count' => $questions->count(),
            ] : null,
            'question' => $question ? $this->questionData($question) + [
                'number' => $questions->search(fn ($q) => $q->id === $question->id) + 1,
            ] : null,
            'test_questions' => $isTest && $phase === 'question'
                ? $questions->map(fn ($q) => $this->questionData($q))->values()->all() : null,
            'correct' => $revealed ? Answer::where('question_id', $question->id)->where('is_correct', true)
                ->get(['id', 'text'])->toArray() : null,
            'tied' => $this->isTiebreak() ? ($this->tiebreak?->player_ids ?? []) : null,
            'buzzers' => ['on' => (bool) $i->buzzers_mode, 'player' => $buzzed ? ['id' => $buzzed->id, 'name' => $buzzed->player_name] : null],
            'standings' => in_array($phase, ['standings', 'finished'], true) ? $this->standings() : null,
        ];
    }

    private function standings(): array
    {
        return Player::where('instance_id', $this->instance->id)
            ->orderBy('is_disqualified')->orderByDesc('points')->orderBy('player_name')->get()
            ->map(fn ($p) => ['id' => $p->id, 'name' => $p->player_name, 'points' => (int) $p->points, 'out' => (bool) $p->is_disqualified])
            ->all();
    }

    /** Answers given to what is open or shown now, one per player and question. */
    public function answers(): Collection
    {
        if (!in_array($this->instance->phase, ['question', 'reveal', 'tiebreak', 'tiebreak_reveal'], true)) {
            return collect();
        }
        $ids = $this->round?->is_test
            ? Question::where('round_id', $this->round->id)->pluck('id')
            : array_filter([$this->question?->id]);

        return PlayerAnswer::where('instance_id', $this->instance->id)->whereIn('question_id', $ids)
            // Opening a question again starts it afresh.
            ->when($this->isAnswering() && $this->instance->started_at, fn ($q) => $q->where('created_at', '>=', Carbon::parse($this->instance->started_at)))
            ->get();
    }

    /** What one player may see about themselves. */
    public function forPlayer(Player $player): array
    {
        $revealed = !$this->isAnswering();
        $answers = $this->answers()->where('player_id', $player->id)->values();

        return [
            'id' => $player->id,
            'name' => $player->player_name,
            'out' => (bool) $player->is_disqualified,
            'buzzer_enabled' => (bool) $player->buzzer_enabled,
            'finished' => (bool) $player->round_finished,
            // Points would give away whether the answer was right.
            'points' => $revealed ? (int) $player->points : null,
            'answers' => (object) $answers->mapWithKeys(fn ($a) => [$a->question_id => $a->answer_id ?? (string) $a->answer_text])->all(),
            'result' => $revealed && $answers->isNotEmpty() && $this->question
                ? ['correct' => $answers[0]->is_answer_correct, 'points' => $answers[0]->points_awarded] : null,
        ];
    }

    /** Everything, for the host only. */
    public function forHost(): array
    {
        $isTest = (bool) $this->round?->is_test;
        $answers = $this->answers();
        $options = Answer::whereIn('id', $answers->pluck('answer_id')->filter())->pluck('text', 'id');
        $byPlayer = $answers->sortBy('created_at')->groupBy('player_id');
        $tied = $this->isTiebreak() ? ($this->tiebreak?->player_ids ?? []) : null;

        $players = Player::where('instance_id', $this->instance->id)->orderBy('created_at')->get()->map(function ($p) use ($byPlayer, $options, $isTest, $tied) {
            $given = $byPlayer->get($p->id, collect());
            $last = $given->last();

            return [
                'id' => $p->id,
                'name' => $p->player_name,
                'points' => (int) $p->points,
                'out' => (bool) $p->is_disqualified,
                'buzzer_enabled' => (bool) $p->buzzer_enabled,
                'expected' => !$p->is_disqualified && ($tied === null || in_array($p->id, $tied, true)),
                'answered' => $isTest ? (bool) $p->round_finished : $given->isNotEmpty(),
                'progress' => $isTest ? $given->count() : null,
                'answer' => $last && !$isTest ? [
                    'text' => $last->answer_id ? $options->get($last->answer_id) : $last->answer_text,
                    'option_id' => $last->answer_id,
                    'correct' => $last->is_answer_correct,
                    'points' => $last->points_awarded,
                ] : null,
            ];
        });
        $expected = $this->isAnswering() ? $players->where('expected', true) : collect();

        return [
            'state' => $this->toArray(),
            'players' => $players->all(),
            'answered' => $expected->where('answered', true)->count(),
            'expected' => $expected->count(),
            'settings' => $this->settings(),
        ];
    }
}
