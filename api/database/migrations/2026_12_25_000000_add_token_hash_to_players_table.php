<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // SHA-256 of the secret each player gets on join. The raw token is only
    // ever returned once, to the player's own browser.
    public function up(): void
    {
        Schema::table('players', function (Blueprint $table) {
            $table->string('token_hash', 64)->nullable()->after('instance_id');
        });
    }

    public function down(): void
    {
        Schema::table('players', function (Blueprint $table) {
            $table->dropColumn('token_hash');
        });
    }
};
