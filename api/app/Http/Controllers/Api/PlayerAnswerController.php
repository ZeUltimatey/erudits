<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PlayerAnswer;
use Illuminate\Http\Request;
use App\Http\Requests\PlayerAnswerRequest; 
use Illuminate\Support\Str;
use App\Models\Player;
use App\Models\Answer;
use Illuminate\Support\Facades\Log;
use Exception;
use App\Events\RefreshPlayersEvent;
use App\Events\TiebreakAnswerEvent;
use App\Models\Question;
use App\Models\GameInstance;
use App\Models\UsedAdditionalQuestions;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class PlayerAnswerController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(string $gameInstanceId)
    {
        return PlayerAnswer::where('instance_id', $gameInstanceId)->get();
    }

    /**
     * Show the form for creating a new resource.
     */
    public function create()
    {
        //
    }

    // Phones answer at the last second and their clocks differ a little.
    private const LATE_ANSWER_GRACE_SECONDS = 10;

    /**
     * Store a player's answer. Which round and question are open, whether the
     * answer is right and how many points it is worth are all decided here;
     * nothing the player sends is trusted for that.
     */
    public function store(PlayerAnswerRequest $request)
    {
        $playerId = $this->authorizePlayerToken($request, $request->input('player_id'))->id;
        $question = Question::with('round')->findOrFail($request->input('question_id'));
        $given = trim((string) $request->input('answer', ''));

        [$player, $playerAnswer, $isTiebreak] = DB::transaction(function () use ($playerId, $question, $given) {
            // Locked, so answers sent at the same moment are counted one by one.
            $player = Player::whereKey($playerId)->lockForUpdate()->firstOrFail();
            $instance = GameInstance::findOrFail($player->instance_id);
            $round = $question->round;

            abort_unless($instance->game_started, 409, 'The game is not running.');

            $tiebreak = UsedAdditionalQuestions::where('game_instance_id', $instance->id)
                ->where('question_id', $question->id)->latest('id')->first();
            // Only the tied players may answer. Older rows do not say who they were.
            if ($tiebreak?->player_ids !== null && !in_array($player->id, $tiebreak->player_ids, true)) {
                $tiebreak = null;
            }
            $isOpen = $tiebreak || ($round->id === $instance->current_round
                && ($round->is_test || $question->id === $instance->current_question));
            abort_unless($isOpen, 409, 'This question is not open.');

            $openedAt = $tiebreak ? $tiebreak->created_at : ($instance->started_at ? Carbon::parse($instance->started_at) : null);
            abort_if($openedAt === null
                || now()->greaterThan($openedAt->copy()->addSeconds((int) ceil($round->answer_time) + self::LATE_ANSWER_GRACE_SECONDS)),
                409, 'Time is up.');

            $previous = PlayerAnswer::where('player_id', $player->id)
                ->where('question_id', $question->id)
                ->where('instance_id', $instance->id)
                ->lockForUpdate()->first();
            // Only test rounds let players change an answer, unless the host opened the question again.
            abort_if($previous && !$round->is_test && $previous->created_at->greaterThanOrEqualTo($openedAt),
                409, 'Already answered.');

            $option = null;
            if ($question->is_text_answer) {
                $isCorrect = $given !== '' && Answer::where('question_id', $question->id)->where('is_correct', true)->pluck('text')
                    ->contains(fn ($text) => $this->normalizeAnswer($text) !== '' && $this->normalizeAnswer($text) === $this->normalizeAnswer($given));
            } else {
                $option = Str::isUuid($given) ? Answer::where('question_id', $question->id)->find($given) : null;
                $isCorrect = (bool) $option?->is_correct;
            }

            $points = $isCorrect && !$player->is_disqualified ? $round->points : 0;
            $player->points += $points - ($previous?->points_awarded ?? 0);
            if (!$round->is_test) {
                $player->round_finished = true;
            }
            $player->save();

            $previous?->delete();
            $playerAnswer = PlayerAnswer::create([
                'id' => Str::uuid()->toString(),
                'player_id' => $player->id,
                'question_id' => $question->id,
                'instance_id' => $instance->id,
                'answer_id' => $option?->id,
                'answer_text' => $question->is_text_answer ? mb_substr($given, 0, 48) : null,
                'is_answer_correct' => $isCorrect,
                'points_awarded' => $points,
            ]);

            return [$player, $playerAnswer, (bool) $tiebreak];
        });

        if ($isTiebreak) {
            broadcast(new TiebreakAnswerEvent(
                $player->instance_id,
                $player->id,
                $player->player_name,
                $question->title,
                $playerAnswer->answer_id ? Answer::find($playerAnswer->answer_id)->text : (string) $playerAnswer->answer_text,
                (string) Answer::where('question_id', $question->id)->where('is_correct', true)->value('text'),
                $playerAnswer->is_answer_correct,
                now()->timestamp
            ));
        }

        return response()->json(200);
    }

    /** Ignores punctuation and extra spaces, keeps letters of every alphabet. */
    private function normalizeAnswer(?string $text): string
    {
        return trim(preg_replace('/\s+/u', ' ', preg_replace('/[^\p{L}\p{M}\p{N}\s]/u', '', mb_scrub((string) $text))));
    }

    public function getInstanceAnswers(string $gameInstanceId)
    {   
        $this->authorizeInstance($gameInstanceId);

        Log::info('Getting answers for game instance ' . $gameInstanceId);
        try{
            $instancePlayers = Player::where('instance_id', $gameInstanceId)->get();
            $answers = PlayerAnswer::with(['player', 'question'])
                ->where('instance_id', $gameInstanceId)
                ->get()
                ->groupBy('player_id');

            $results = [];

            foreach ($instancePlayers as $player) {
                $playerId = $player->id;
                $playerAnswers = $answers[$playerId] ?? [];
                $questions = [];

                foreach ($playerAnswers as $answer) {
                    $answerModel = Answer::find($answer->answer_id);

                    $questions[] = [
                        'id' => $answer->question->id,
                        'title' => $answer->question->title,
                        'answer' => $answerModel?->text ?? $answer->answer_text,
                        'is_correct' => $answerModel?->is_correct ?? $answer->is_answer_correct,
                    ];
                }


                $results[] = [
                    'player_name' => $player->player_name ?? 'Unknown Player',
                    'questions' => $questions,
                    'round_finished' => $player->round_finished,
                ];
            }

            return response()->json($results);
        }
        catch(\Exception $e) {
            Log::error('Error getting answers for game instance ' . $gameInstanceId . ': ' . $e->getMessage());
            return response()->json(['message' => 'Error getting answers for game instance.'], 500);
        }
    }


    /**
     * Display the specified resource.
     */
    public function show(PlayerAnswer $playerAnswer)
    {
        //
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(PlayerAnswer $playerAnswer)
    {
        //
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(PlayerAnswerRequest $request)
    {
        $this->authorizePlayers($request->input('player_id'));

        $playerAnswer = PlayerAnswer::where('question_id', $request->question_id)->where('player_id', $request->player_id);

        if($playerAnswer->exists()) {
            $playerAnswer->update($request->only(['is_answer_correct']));
            return response()->json(['message' => 'Player answer successfully updated.'], 200);
        } else {
            return response()->json(['message' => 'Player answer not found.'], 404);
        }
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(PlayerAnswer $playerAnswer)
    {
        //
    }
}
