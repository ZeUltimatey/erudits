<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\DeployController;
use App\Http\Controllers\Api\QuestionController;

/*
|--------------------------------------------------------------------------
| Web Routes
|--------------------------------------------------------------------------
|
| Here is where you can register web routes for your application. These
| routes are loaded by the RouteServiceProvider and all of them will
| be assigned to the "web" middleware group. Make something great!
|
*/

Route::get('/', function () {
    return view('welcome');
});

// Pictures, sound and video of questions. No session or cookies needed.
Route::get('/images/{name}', [QuestionController::class, 'media'])
    ->where('name', '[A-Za-z0-9]{40}\.(jpg|jpeg|png|webp|gif|mp3|m4a|aac|ogg|oga|wav|mp4|m4v|mov|webm)')
    ->withoutMiddleware('web');


