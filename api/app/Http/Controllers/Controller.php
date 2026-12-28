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
     * The request must carry the secret token issued to this player on join,
     * in the X-Player-Token header.
     */
    protected function authorizePlayerToken(\Illuminate\Http\Request $request, ?string $playerId): Player
    {
        $player = Player::findOrFail($playerId);
        $token = (string) $request->header('X-Player-Token', '');

        abort_unless(
            $player->token_hash && $token !== '' && hash_equals($player->token_hash, hash('sha256', $token)),
            403,
            'Invalid player token.'
        );

        return $player;
    }

    /**
     * Players may read the running round of their own game only. They send
     * X-Player-Id and X-Player-Token.
     */
    protected function authorizeInstancePlayer(\Illuminate\Http\Request $request, string $instanceId): GameInstance
    {
        $player = $this->authorizePlayerToken($request, (string) $request->header('X-Player-Id', ''));
        abort_unless($player->instance_id === $instanceId, 403);

        return GameInstance::findOrFail($instanceId);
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
