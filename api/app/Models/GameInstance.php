<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class GameInstance extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = [
        'id',
        'private',
        'code',
        'end_date',
        'game_id',
        'current_round',
        'current_question',
        'started_at',
        'game_started',
        'buzzers_mode',
        'phase',
        'extra_seconds',
        'paused_at',
        'auto_mode',
        'flow_settings',
    ];

    protected $attributes = ['phase' => 'lobby', 'state_version' => 0, 'extra_seconds' => 0, 'auto_mode' => true];

    protected $casts = ['flow_settings' => 'array', 'extra_seconds' => 'float', 'auto_mode' => 'boolean'];

    public function game() {
        return $this->belongsTo(Game::class);
    }

    public function players() {
        return $this->hasMany(Player::class);
    }
}
