<?php

namespace App\Http\Controllers\Api;

use App\Services\GameFlow;
use App\Services\GameState;
use App\Http\Controllers\Controller;
use App\Models\GameInstance;
use App\Models\Game;
use App\Models\Round;
use App\Models\Question;
use App\Models\PlayerAnswer;
use App\Models\Player;
use App\Models\Answer;
use App\Http\Controllers\Api\GameController;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use App\Http\Requests\GameInstanceRequest;
use Illuminate\Support\Facades\Validator;
use App\Http\Resources\GameInstanceResource;
use Illuminate\Support\Facades\Log;
use Exception;

class GameInstanceController extends PlayerAnswerController
{
    /**
     * Display a listing of the resource.
     */
    public function indexGameInstances()
    {
        Log::info("Indexing game instances");
        try{
            $gameInstances = GameInstance::where('end_date', '>', now())
                ->where('private', false)
                ->get();
        
            $gameInstanceResource = $gameInstances->map(function ($gameInstance) {
                $game = Game::find($gameInstance->game_id);
                return new GameInstanceResource((object) [
                    'code' => $gameInstance->code,
                    'title' => $game->title,
                    'description' => $game->description,
                ]);
            });
        
            return response()->json(['game_instances' => $gameInstanceResource], 200);
        }
        catch(Exception $e){
            Log::error("Error in indexing game instances: ".$e->getMessage());
            return response()->json(['error' => 'Error in indexing game instances'], 500);
        }
    }
    
    


    public function indexWithPlayerInfo(Request $request) {
        Log::info("Indexing game instances with player info");
        try{
            $instanceId = $request->instance_id;
            $playerId = $request->player_id;

            if(!$instanceId || !$playerId) {
                return $this->indexGameInstances();
            }

            $player = Player::where('id', $playerId)->first();

            if (!$player || $player->is_disqualified) {
                return $this->indexGameInstances();
            }
            
            $startedGame = GameInstance::where('id', $instanceId)
                ->where('end_date', '>', now())
                ->where('private', false)
                ->first();

            return response()->json(['game_instances' => $this->indexGameInstances()->getData()->game_instances, 'started_game_code' => $startedGame?->code], 200);
        }
        catch (Exception $e) {
            Log::error("Error in indexing game instances with player info: ".$e->getMessage());
            return response()->json(['error' => 'Error in indexing game instances with player info'], 500);
        }
    }


    public function activate(GameInstanceRequest $request)
    {
        $this->authorizeGame($request->input('game_id'));

        Log::info("Activating game instance with game id".$request->game_id);
        try{
            $validated = $request->validated();

            if (
                GameInstance::where('game_id', $validated['game_id'])->where(function ($query) {
                    $query->whereNull('end_date')
                        ->orWhere('end_date', '>', now());
                })->exists()
            ) {
                return response()->json(['message' => 'Game instance already active.'], 400);
            }

            if (GameInstance::where('code', '=', $validated['code'])->where('end_date', '>', now())->exists()) {
                return response()->json(['message' => 'Code already in use.'], 400);
            }

            $game = Game::find($validated['game_id']);
            $game->last_activation = now();
            $game->save();

            $gameInstance = [
                'id' => Str::uuid()->toString(),
                'game_id' => $validated['game_id'],
                'code' => $validated['code'],
                'private' => $validated['private'],
                'end_date' => $validated['end_date'],
            ];
            GameInstance::create($gameInstance);

            return response()->json(['message' => 'Game instance successfully created.', 'id' => $gameInstance['id']], 201);
        }
        catch(Exception $e){
            Log::error("Error in activating game instance: ".$e->getMessage());
            return response()->json(['error' => 'Error in activating game instance'], 500);
        }
    }

    public function status(string $gameId)
    {
        $this->authorizeGame($gameId);

        $gameInstance = GameInstance::where('gameId', $gameId)->first();
        if ($gameInstance) {
            return response()->json(['status' => $gameInstance->is_active], 200);
        } else {
            return response()->json(['message' => 'Game instance not found.'], 404);
        }
    }

    public function join(Request $request)
    {
        Log::info("Joining game instance with code ".$request->code);
        try{
            $validator = Validator::make($request->all(), [
                'code' => 'required|min:3',
                'player_id' => 'nullable',
            ]);

            if ($validator->fails()) {
                return response()->json(['error' => 'Invalid code.'], 400);
            }

            $gameInstance = GameInstance::where('code', $request->code)
                ->where(function ($query) {
                    $query->whereNull('end_date')
                        ->orWhere('end_date', '>', now());
                })->first();
            if ($gameInstance && $gameInstance->game_started != false) { // if game already started
                $player = Player::where('id', $request->player_id)
                    ->where('instance_id', $gameInstance->id)
                    ->first();
                $token = (string) $request->header('X-Player-Token', '');
                // Rejoining a started game needs this player's own token.
                if (!$player || !$player->token_hash || $token === '' || !hash_equals($player->token_hash, hash('sha256', $token))) {
                    return response()->json(['error' => 'Game already started'], 400);
                }
                if ($player->is_disqualified) { // if found but disqualified
                    return response()->json(['error' => 'Player disqualified'], 400);
                }
            }
            if ($gameInstance) {
                $game = Game::where('id', $gameInstance->game_id)->first();
                return response()->json(['message' => 'Game instance found.', 'id' => $gameInstance['id'], 'end_date' => $gameInstance['end_date'], 'title' => $game['title']], 200);
            } else {
                return response()->json(['error' => 'Game instance not found.'], 404);
            }
        }
        catch(Exception $e){
            Log::error("Error in joining game instance: ".$e->getMessage());
            return response()->json(['error' => 'Error in joining game instance'], 500);
        }
    }

    public function instanceGame(Request $request, string $id)
    {
        $this->authorizeInstance($id);

        $gameInstance = GameInstance::findOrFail($id);
        $game = Game::where('id', $gameInstance->game_id)->first();
        $gameController = new GameController();
        $fullIndex = $gameController->fullIndex($request, $game->id);
        return response()->json(['game' => $fullIndex->original, 'instance' => $gameInstance], 200);
    }

    /** The state of the game and of this player. Phones ask for it on start and after a lost connection. */
    public function playState(Request $request, string $instanceId)
    {
        $instance = $this->authorizeInstancePlayer($request, $instanceId);
        $player = Player::findOrFail((string) $request->header('X-Player-Id'));
        $state = new GameState($instance);

        return response()->json(['state' => $state->toArray(), 'me' => $state->forPlayer($player)]);
    }

    public function hostState(string $instanceId)
    {
        return response()->json((new GameState($this->authorizeInstance($instanceId)))->forHost());
    }

    public function flow(Request $request, GameFlow $flow)
    {
        $input = $request->validate([
            'instance_id' => 'required|string',
            'action' => 'required|in:start,next,previous,goto,standings,pause,resume,add-time,settings,tiebreak,buzzers-on,buzzers-off,buzzers-clear,buzz-right,buzz-wrong,end',
            'version' => 'nullable|integer',
            'auto' => 'nullable|boolean',
            'seconds' => 'nullable|integer',
            'question_id' => 'nullable|string',
            'round_id' => 'nullable|string',
            'player_ids' => 'nullable|array',
            'player_ids.*' => 'string',
            'auto_mode' => 'nullable|boolean',
            'settings' => 'nullable|array',
            'settings.intro_seconds' => 'nullable|integer|min:1|max:600',
            'settings.reveal_seconds' => 'nullable|integer|min:1|max:600',
            'settings.standings_seconds' => 'nullable|integer|min:1|max:600',
            'settings.on_time_up' => 'nullable|boolean',
            'settings.on_all_answered' => 'nullable|boolean',
        ]);
        $this->authorizeInstance($input['instance_id']);

        return response()->json($flow->run($input['instance_id'], $input['action'], $input)->forHost());
    }
}
