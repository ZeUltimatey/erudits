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

// Question images. No session or cookies needed.
Route::get('/images/{name}', [QuestionController::class, 'image'])
    ->where('name', '[A-Za-z0-9]{40}\.(jpg|jpeg|png)')
    ->withoutMiddleware('web');


