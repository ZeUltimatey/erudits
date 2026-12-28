<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Throwable;

/**
 * Host login through authentik (auth.edijs.org), the only way to log in.
 * authentik decides who may open erudits: members of its "app: erudits" group.
 */
class SsoController extends Controller
{
    private const COOKIE = 'erudits_sso';

    private const COOKIE_PATH = '/api/auth/sso';

    public function redirect(Request $request): RedirectResponse
    {
        abort_if(blank(config('services.sso.client_id')), 404);

        // Made by the login page, which accepts a token only together with it.
        $nonce = (string) $request->query('nonce');
        abort_unless(preg_match('/^[A-Za-z0-9-]{20,64}$/', $nonce), 400);

        $state = Str::random(40);
        $verifier = Str::random(96);

        $url = $this->endpoint('authorize').'?'.http_build_query([
            'client_id' => config('services.sso.client_id'),
            'redirect_uri' => $this->callbackUrl(),
            'response_type' => 'code',
            'scope' => 'openid profile email',
            'state' => $state,
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='),
            'code_challenge_method' => 'S256',
        ]);

        // The API has no sessions, so the state travels in an encrypted cookie.
        $value = Crypt::encryptString(json_encode(['state' => $state, 'verifier' => $verifier, 'nonce' => $nonce, 'expires' => time() + 600]));

        return redirect()->away($url)->withCookie(cookie(self::COOKIE, $value, 10, self::COOKIE_PATH, null, true, true, false, 'lax'));
    }

    public function callback(Request $request): RedirectResponse
    {
        try {
            $saved = json_decode(Crypt::decryptString((string) $request->cookie(self::COOKIE)), true);

            if ($saved['expires'] < time() || ! hash_equals($saved['state'], (string) $request->query('state')) || ! $request->query('code')) {
                return $this->finish(['error' => 'failed']);
            }

            $token = Http::asForm()->timeout(15)->post($this->endpoint('token'), [
                'grant_type' => 'authorization_code',
                'client_id' => config('services.sso.client_id'),
                'client_secret' => config('services.sso.client_secret'),
                'redirect_uri' => $this->callbackUrl(),
                'code' => $request->query('code'),
                'code_verifier' => $saved['verifier'],
            ])->throw()->json('access_token');

            $person = Http::withToken($token)->timeout(15)->get($this->endpoint('userinfo'))->throw()->json();
            $user = $this->findOrCreate($person['sub'] ?? null, $person['email'] ?? null);
        } catch (Throwable $e) {
            report($e);

            return $this->finish(['error' => 'failed']);
        }

        if (! $user) {
            return $this->finish(['error' => 'account']);
        }

        // After the # so the token never reaches a server log.
        return $this->finish(['token' => $user->createToken('TOKEN')->plainTextToken, 'nonce' => $saved['nonce']]);
    }

    private function findOrCreate(?string $ssoId, ?string $email): ?User
    {
        if (blank($ssoId)) {
            return null;
        }

        if ($user = User::where('sso_id', $ssoId)->first()) {
            return $user;
        }

        // Never take over an existing account just because the email matches.
        if (blank($email) || User::where('email', $email)->exists()) {
            return null;
        }

        $user = new User;
        $user->forceFill(['email' => $email, 'sso_id' => $ssoId, 'password' => bcrypt(Str::random(64))])->save();

        return $user;
    }

    private function finish(array $result): RedirectResponse
    {
        return redirect()->away(rtrim(config('services.sso.frontend_url'), '/').'/admin/login#'.http_build_query($result))
            ->withCookie(cookie(self::COOKIE, '', -60, self::COOKIE_PATH, null, true, true, false, 'lax'));
    }

    private function callbackUrl(): string
    {
        return rtrim(config('app.url'), '/').'/api/auth/sso/callback';
    }

    private function endpoint(string $name): string
    {
        return rtrim(config('services.sso.base_url'), '/')."/application/o/{$name}/";
    }
}
