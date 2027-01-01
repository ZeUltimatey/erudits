<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\Support\Providers\RouteServiceProvider as ServiceProvider;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;

class RouteServiceProvider extends ServiceProvider
{
    /**
     * The path to the "home" route for your application.
     *
     * Typically, users are redirected here after authentication.
     *
     * @var string
     */
    public const HOME = '/';

    /**
     * Define your route model bindings, pattern filters, and other route configuration.
     */
    public function boot(): void
    {
        $this->configureRateLimiting();

        $this->routes(function () {
            Route::middleware('api')
                ->prefix('api')
                ->group(base_path('routes/api.php'));

            Route::middleware('web')
                ->group(base_path('routes/web.php'));
        });
    }

    /**
     * Configure the rate limiters for the application.
     */
    protected function configureRateLimiting(): void
    {
        RateLimiter::for('api', function (Request $request) {
            // A whole class plays from one school address, so the limit per address is high.
            return $request->user()
                ? Limit::perMinute(600)->by('user:'.$request->user()->id)
                : Limit::perMinute(3000)->by('ip:'.$request->ip());
        });

        // Slows down guessing of game codes.
        RateLimiter::for('join', fn (Request $request) => Limit::perMinute(90)->by('join:'.$request->ip()));

        // New players per game. A few classes behind one address still fit in a minute.
        RateLimiter::for('create-player', function (Request $request) {
            $instance = strtolower((string) $request->string('instance_id'));
            $tooMany = fn () => response()->json(['error' => 'Pārāk daudz spēlētāju vienlaikus. Mēģini pēc minūtes.'], 429);

            return [
                Limit::perMinute(100)->by("create-player:$instance:".$request->ip())->response($tooMany),
                Limit::perMinute(200)->by("create-player:$instance")->response($tooMany),
            ];
        });
    }
}
