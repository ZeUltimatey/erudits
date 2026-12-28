<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // What an answer earned, so changing it can take the points back.
        Schema::table('player_answers', function (Blueprint $table) {
            $table->integer('points_awarded')->default(0);
        });

        // Logins from before single sign-on never expired. Hosts log in once more.
        DB::table('personal_access_tokens')->delete();
    }

    public function down(): void
    {
        Schema::table('player_answers', function (Blueprint $table) {
            $table->dropColumn('points_awarded');
        });
    }
};
