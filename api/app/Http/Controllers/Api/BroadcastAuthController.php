<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Game;
use App\Models\GameInstance;
use App\Models\Player;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;

/**
 * Signs private-channel subscriptions for Soketi (Pusher protocol).
 *
 * Two kinds of callers: the host, with their Sanctum bearer token, and players,
 * with X-Player-Id + X-Player-Token from join. Rules:
 *   private-game.{instance}             host of the game, or a player in that instance
 *   private-player.{player}             that player, or the host of their game
 *   private-buzzer|refresh-players|tiebreak-answer.{instance}   host only
 */
class BroadcastAuthController extends Controller
{
    public function __invoke(Request $request)
    {
        $data = $request->validate([
            'socket_id' => ['required', 'string', 'regex:/^\d+\.\d+$/'],
            'channel_name' => ['required', 'string', 'max:200'],
        ]);

        abort_unless(preg_match('/^private-([a-z-]+)\.([0-9a-f-]{36})$/', $data['channel_name'], $m), 403);
        [, $kind, $id] = $m;

        $allowed = match ($kind) {
            'game' => $this->ownsInstance($id) || $this->player($request)?->instance_id === $id,
            'player' => $this->player($request)?->id === $id
                || (($p = Player::find($id)) && $this->ownsInstance($p->instance_id)),
            'buzzer', 'refresh-players', 'tiebreak-answer' => $this->ownsInstance($id),
            default => false,
        };

        abort_unless($allowed, 403);

        $auth = Broadcast::driver()->getPusher()->authorizeChannel($data['channel_name'], $data['socket_id']);

        return response($auth, 200)->header('Content-Type', 'application/json');
    }

    private function ownsInstance(?string $instanceId): bool
    {
        $user = Auth::guard('sanctum')->user();
        if (!$user || !$instanceId) {
            return false;
        }

        $gameId = GameInstance::whereKey($instanceId)->value('game_id');

        return $gameId && Game::whereKey($gameId)->where('user_id', $user->id)->exists();
    }

    private function player(Request $request): ?Player
    {
        $token = (string) $request->header('X-Player-Token', '');
        $player = Player::find((string) $request->header('X-Player-Id', ''));

        if (!$player || !$player->token_hash || $token === '' || !hash_equals($player->token_hash, hash('sha256', $token))) {
            return null;
        }

        return $player;
    }
}
