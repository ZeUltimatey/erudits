<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Buzzer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Models\GameInstance;
use App\Services\GameFlow;
use App\Events\BuzzerEvent;
use Illuminate\Support\Str;
use App\Http\Requests\BuzzerRequest;
use Carbon;
use App\Models\Player;
use App\Events\PlayerEvent;


class BuzzerController extends Controller
{

    public function buzz(BuzzerRequest $request) {
        $buzzingPlayer = $this->authorizePlayerToken($request, $request->input('player_id'));
        abort_if($buzzingPlayer->instance_id !== $request->input('instance_id'), 403);

        // One buzz at a time per game, so only one player can be first. The player
        // is locked before the game, in the same order as when an answer is stored.
        [$player, $error] = DB::transaction(function () use ($buzzingPlayer) {
            $player = Player::whereKey($buzzingPlayer->id)->lockForUpdate()->firstOrFail();
            $instance = GameInstance::whereKey($player->instance_id)->lockForUpdate()->firstOrFail();

            abort_if($player->is_disqualified || !$player->buzzer_enabled, 403, 'Buzzer is disabled.');

            if ($instance->buzzers_mode == 0) {
                return [$player, 'Buzzers are not initialized'];
            }

            if (Buzzer::where('instance_id', $instance->id)->where('active', true)->exists()) {
                return [$player, 'Another buzzer was faster!'];
            }

            Buzzer::create([
                'id' => Str::uuid()->toString(),
                'instance_id' => $instance->id,
                'player_id' => $player->id,
                'buzzed_at' => now()->getTimestampMs(),
                'active' => 1,
            ]);

            $player->buzzer_enabled = false;
            $player->save();
            $instance->increment('state_version');

            return [$player, null];
        });

        if ($error) {
            return response()->json(['message' => $error], 400);
        }

        broadcast(new BuzzerEvent($player->instance_id, $player->id, $player->player_name));
        app(GameFlow::class)->broadcast($player->instance_id); // Everybody sees who was first.
    
        return response()->json(['message' => 'Buzzed']);
    }
    

    public function toggleBuzzers(Request $request) {
        $this->authorizeInstance($request->input('instance_id'));
        $this->authorizePlayers($request->input('player_id'), $request->input('instance_id'));

        $instance = GameInstance::find($request->instance_id);
        if($instance->buzzers_mode == 0) {
            return response()->json(['message' => 'Buzzers are not initialized']);
        }
        $player = Player::find($request->player_id);
        if(!$player) {
            return response()->json(['message' => 'Player not found']);
        }
        $player->buzzer_enabled = !$player->buzzer_enabled;
        $player->save();

        if($player->buzzer_enabled) {
            broadcast(new PlayerEvent($player->id, 'buzzer-enabled'));
        } else {
            broadcast(new PlayerEvent($player->id, 'buzzer-disabled'));
        }


        return response()->json(['message' => 'Buzzers toggled']);
    }

    /**
     * Display a listing of the resource.
     */
    public function index()
    {
        //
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
    public function show(Buzzer $buzzer)
    {
        //
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(Buzzer $buzzer)
    {
        //
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, Buzzer $buzzer)
    {
        //
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Buzzer $buzzer)
    {
        //
    }
}
