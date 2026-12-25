<?php

namespace App\Http\Controllers;

use App\Models\Game;
use App\Models\GameInstance;
use App\Models\Player;
use App\Models\Question;
use App\Models\Round;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Foundation\Validation\ValidatesRequests;
use Illuminate\Routing\Controller as BaseController;

class Controller extends BaseController
{
    use AuthorizesRequests, ValidatesRequests;

    /*
     * Ownership checks for host-only endpoints. Each one 404s on a missing
     * record and 403s unless the signed-in user owns the game behind it
     * (GamePolicy::manage). Call them first, outside any try/catch, so the
     * 403 isn't swallowed into a generic 500.
     */

    protected function authorizeGame(?string $gameId): Game
    {
        $game = Game::findOrFail($gameId);
        $this->authorize('manage', $game);

        return $game;
    }

    protected function authorizeRound(?string $roundId): Round
    {
        $round = Round::findOrFail($roundId);
        $this->authorizeGame($round->game_id);

        return $round;
    }

    protected function authorizeQuestion(?string $questionId): Question
    {
        $question = Question::findOrFail($questionId);
        $this->authorizeRound($question->round_id);

        return $question;
    }

    protected function authorizeInstance(?string $instanceId): GameInstance
    {
        $instance = GameInstance::findOrFail($instanceId);
        $this->authorizeGame($instance->game_id);

        return $instance;
    }

    /**
     * Every player must exist and belong to an instance of a game the user owns.
     * With $instanceId, they must also all belong to that instance.
     */
    protected function authorizePlayers(array|string|null $playerIds, ?string $instanceId = null): void
    {
        $ids = array_values(array_filter(
            is_array($playerIds) ? $playerIds : explode(',', (string) $playerIds),
            fn ($id) => $id !== null && $id !== ''
        ));

        $players = Player::whereIn('id', $ids)->get(['id', 'instance_id']);
        abort_if($ids === [] || $players->count() !== count(array_unique($ids)), 404);

        foreach ($players->pluck('instance_id')->unique() as $playerInstanceId) {
            abort_if($instanceId !== null && $playerInstanceId !== $instanceId, 403);
            $this->authorizeInstance($playerInstanceId);
        }
    }
}
