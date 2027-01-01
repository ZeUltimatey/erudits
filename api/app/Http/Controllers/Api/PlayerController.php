<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Player;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use App\Http\Requests\PlayerRequest;
use Illuminate\Support\Facades\Validator;
use App\Events\PlayerEvent;
use App\Models\GameInstance;
use App\Http\Resources\PlayerResource;
use App\Events\RefreshPlayersEvent;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Exception;

class PlayerController extends Controller
{
    // Far above any real game, stops a stranger from filling the lobby endlessly.
    private const MAX_PLAYERS = 300;

    public function createPlayer(PlayerRequest $request)
    {
        $instance = GameInstance::findOrFail($request->input('instance_id'));
        $instanceId = $instance->id;
        if ($instance->game_started || ($instance->end_date && now()->greaterThanOrEqualTo($instance->end_date))) {
            return response()->json(['error' => 'Spēle jau ir sākusies vai beigusies.'], 400);
        }

        Log::info('Creating player ' . $request->player_name . ' for instance ' . $request->instance_id);
        try{
            $validated = $request->validated();

            // Secret proving this browser is this player. Only its hash is stored.
            $token = Str::random(48);

            $player = new Player([
                'id' => Str::uuid()->toString(),
                'player_name' => $validated['player_name'],
                'instance_id' => $instanceId,
            ]);
            $player->token_hash = hash('sha256', $token);

            // Joins to one game run one by one, so the player count is exact.
            $error = DB::transaction(function () use ($instanceId, $player) {
                $instance = GameInstance::whereKey($instanceId)->lockForUpdate()->firstOrFail();
                $players = Player::where('instance_id', $instanceId);

                if ($instance->game_started) {
                    return 'Spēle jau ir sākusies vai beigusies.';
                }
                if ((clone $players)->where('player_name', $player->player_name)->exists()) {
                    return 'Player already exists.';
                }
                if ($players->count() >= self::MAX_PLAYERS) {
                    return 'Spēle ir pilna.';
                }
                $player->save();

                return null;
            });

            if ($error) {
                return response()->json(['error' => $error], 400);
            }

            broadcast(new RefreshPlayersEvent($instanceId, $player));

            return response()->json(['message' => 'Player created successfully.', 'id' => $player['id'], 'token' => $token], 201);
        }
        catch(Exception $e) {
            Log::error('Error while creating player ' . $request->player_name . ' for instance ' . $request->instance_id . ': ' . $e->getMessage());
            return response()->json(['message' => 'Error while creating player.'], 500);
        }
    }
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request, string $instanceId)
    {
        $this->authorizeInstance($instanceId);

        $players = Player::where('instance_id', $instanceId)->get();
        return response()->json(['players' => $players], 200);
    }

    public function disqualify(Request $request) {
        $this->authorizePlayers($request->input('player_ids'));

        $players = explode(',', $request->player_ids);

        Log::info('Disqualifying players ' . $request->player_ids);
        foreach ($players as $playerId) {
            try {
                $player = Player::where('id', $playerId)->first();
                if($player && !$player->is_disqualified) {
                    $player->is_disqualified = true;
                    $player->save();
                    event(new PlayerEvent($playerId, 'disqualified'));
                }
            } catch(Exception $e) {
                Log::error('Error while disqualifying player ' . $playerId . ': ' . $e->getMessage());
            }
        }
        return response()->json(['message' => 'Players disqualified.'], 200);
    }

    public function requalify(Request $request) {
        $this->authorizePlayers($request->input('player_ids'));


        $players = explode(',', $request->player_ids);

        Log::info('Requalifying players ' . $request->player_ids);
        foreach ($players as $playerId) {
            try {
                $player = Player::where('id', $playerId)->first();
                if($player && $player->is_disqualified) {
                    $player->is_disqualified = false;
                    $player->save();
                    event(new PlayerEvent($playerId, 'requalified'));
                }
            } catch(Exception $e) {
                Log::error('Error while requalifying player ' . $playerId . ': ' . $e->getMessage());
            }
        }
        return response()->json(['message' => 'Players requalified.'], 200);
    }

    public function adjustPoints(Request $request) {
        $this->authorizePlayers($request->input('player_id'));
        $request->validate(['amount' => 'required|integer|between:-10000,10000']);

        $player = Player::where('id', $request->player_id)->first();
        if($player) {
            $player->points = $player->points + $request->amount;
            $player->save();

            return response()->json(['points' => $player->points], 200);
        }
        return response()->json(['error' => 'Player not found.'], 404);
    }

    public function finishRound(Request $request) {
        $this->authorizePlayerToken($request, $request->input('player_id'));

        $player = Player::find($request->player_id);
        if($player) {
            $player->round_finished = true;
            $player->save();
            broadcast(new RefreshPlayersEvent($player->instance_id, null));
            return response()->json(['message' => 'Player round finished.'], 200);
        }
        return response()->json(['error' => 'Player not found.'], 404);
    }

    /**
     * Show the form for creating a new resource.
     */
    public function create()
    {
        //
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        //
    }

    /**
     * Display the specified resource.
     */
    public function show(Request $request, string $id)
    {
        $this->authorizePlayerToken($request, $id);

        $player = Player::findOrFail($id);
        if($player) {
            $instance = GameInstance::where('id', $player->instance_id)->first(['started_at', 'game_started', 'buzzers_mode']);
            return response()->json(['player' => new PlayerResource($player), 'instance' => $instance], 200);
        }
        return response()->json(['error' => 'Player not found.'], 404);
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(Player $player)
    {
        //
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, Player $player)
    {
        //
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(string $ids)
    {
        $this->authorizePlayers($ids);

        $playerIds = explode(',', $ids);
        Log::info('Deleting players ' . $ids);
        foreach ($playerIds as $id) {
            try {
                $player = Player::where('id', $id)->first();
                if($player) {
                    $player->delete();
                }
            } catch(Exception $e) {
                Log::error('Error while deleting player ' . $id . ': ' . $e->getMessage());
            }
        }
        return response()->json(['message' => 'Players deleted.'], 200);
    }
}
