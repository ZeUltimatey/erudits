<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('game_instances', function (Blueprint $table) {
            $table->string('phase', 20)->default('lobby');
            $table->unsignedInteger('state_version')->default(0);
            // Time added by the host or spent paused, on top of the normal length of a step.
            $table->double('extra_seconds')->default(0);
            $table->timestamp('paused_at')->nullable();
            $table->boolean('auto_mode')->default(true);
            $table->json('flow_settings')->nullable();
        });
        Schema::table('questions', function (Blueprint $table) {
            $table->string('audio_url')->nullable();
            $table->string('video_url')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('game_instances', function (Blueprint $table) {
            $table->dropColumn(['phase', 'state_version', 'extra_seconds', 'paused_at', 'auto_mode', 'flow_settings']);
        });
        Schema::table('questions', function (Blueprint $table) {
            $table->dropColumn(['audio_url', 'video_url']);
        });
    }
};
