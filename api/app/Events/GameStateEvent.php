<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;

/** The whole public state of a game, sent to every player and screen. */
class GameStateEvent implements ShouldBroadcast
{
    use Dispatchable;

    public function __construct(public string $instanceId, public array $state)
    {
    }

    public function broadcastOn(): array
    {
        return [new PrivateChannel("game.{$this->instanceId}")];
    }

    public function broadcastAs(): string
    {
        return 'state';
    }

    public function broadcastWith(): array
    {
        return $this->state;
    }
}
