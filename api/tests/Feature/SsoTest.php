<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SsoTest extends TestCase
{
    use RefreshDatabase;

    private const NONCE = 'nonce-from-the-login-page';

    protected function setUp(): void
    {
        parent::setUp();

        config(['app.url' => 'https://e.test', 'services.sso' => ['base_url' => 'https://auth.test', 'client_id' => 'c', 'client_secret' => 's', 'frontend_url' => 'https://e.test']]);
    }

    private function login(array $person, ?string $state = null): string
    {
        Http::fake(['auth.test/application/o/token/' => Http::response(['access_token' => 't']), 'auth.test/application/o/userinfo/' => Http::response($person)]);
        $start = $this->get('/api/auth/sso?nonce=' . self::NONCE)->assertRedirect();
        parse_str(parse_url($start->headers->get('Location'), PHP_URL_QUERY), $query);
        $cookie = $start->headers->getCookies()[0];
        $this->assertTrue($cookie->isHttpOnly() && $cookie->isSecure());

        return $this->withUnencryptedCookie('erudits_sso', $cookie->getValue())
            ->get('/api/auth/sso/callback?code=x&state='.($state ?? $query['state']))->headers->get('Location');
    }

    private function user(string $email, ?string $ssoId): User
    {
        $user = new User;
        $user->forceFill(['email' => $email, 'sso_id' => $ssoId, 'password' => 'x'])->save();

        return $user;
    }

    public function test_linked_user_gets_a_working_token(): void
    {
        $user = $this->user('old@e.test', 'abc');
        parse_str(parse_url($this->login(['sub' => 'abc', 'email' => 'new@e.test']), PHP_URL_FRAGMENT), $result);

        $this->assertSame(self::NONCE, $result['nonce']);
        $this->withToken($result['token'])->getJson('/api/user')->assertOk()->assertJson(['id' => $user->id, 'email' => 'old@e.test'])->assertJsonMissingPath('sso_id');
    }

    public function test_new_person_gets_an_own_account(): void
    {
        $this->assertStringContainsString('#token=', $this->login(['sub' => 'new', 'email' => 'n@e.test']));
        $this->assertSame('new', User::sole()->sso_id);
    }

    public function test_matching_email_does_not_take_over_an_account(): void
    {
        $this->user('a@e.test', null);
        $this->assertStringEndsWith('#error=account', $this->login(['sub' => 'evil', 'email' => 'a@e.test']));
        $this->assertNull(User::sole()->sso_id);
    }

    public function test_wrong_state_or_missing_cookie_is_refused(): void
    {
        $this->assertStringEndsWith('#error=failed', $this->login(['sub' => 'abc', 'email' => 'a@e.test'], 'forged'));
        $this->assertStringEndsWith('#error=failed', $this->get('/api/auth/sso/callback?code=x&state=y')->headers->get('Location'));
        $this->assertSame(0, User::count());
    }

    public function test_passwords_and_registration_are_gone(): void
    {
        $this->postJson('/api/auth/login', ['email' => 'a@e.test', 'password' => 'x'])->assertNotFound();
        $this->postJson('/api/auth/register', ['email' => 'a@e.test', 'password' => 'xxxxxx', 'password_confirmation' => 'xxxxxx'])->assertNotFound();
    }

    public function test_login_needs_a_nonce_and_expires(): void
    {
        $this->get('/api/auth/sso')->assertStatus(400);

        $user = $this->user('old@e.test', 'abc');
        parse_str(parse_url($this->login(['sub' => 'abc', 'email' => 'x']), PHP_URL_FRAGMENT), $result);
        $this->travel(13)->hours();
        $this->withToken($result['token'])->getJson('/api/user')->assertUnauthorized();
    }
}
