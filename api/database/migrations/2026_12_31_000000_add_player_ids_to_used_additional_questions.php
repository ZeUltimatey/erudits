<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The players a tiebreak question was sent to. Null in older rows.
        Schema::table('used_additional_questions', function (Blueprint $table) {
            $table->json('player_ids')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('used_additional_questions', function (Blueprint $table) {
            $table->dropColumn('player_ids');
        });
    }
};
