<?php
// Creates the test game with every kind of question.
// Usage: SUFFIX=" 1" php seed.php <api folder> <user email> <media folder>
[$_, $api, $email, $img] = $argv;
require "$api/vendor/autoload.php"; $app = require "$api/bootstrap/app.php";
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use App\Models\{Game,Round,Question,Answer,User}; use Illuminate\Support\Facades\{DB,Storage}; use Illuminate\Support\Str;
$id = fn () => (string) Str::uuid();
$user = User::where('email', $email)->firstOrFail();
$title = 'TESTA SPĒLE - visi gadījumi'.(getenv('SUFFIX') ?: '');
if (Game::where('title', $title)->where('user_id', $user->id)->exists()) exit("already exists\n");
// [title, seconds, points, is_test, is_additional, questions]; question: [title, [answers, first is right] | text => [...], image, hint]
$rounds = [
 ['1. Izvēles jautājumi', 30, 1, 0, 0, [
  ['Kura ir Latvijas galvaspilsēta?', ['Rīga','Liepāja','Daugavpils','Ventspils']],
  ['Kuras valsts karogs redzams attēlā?', ['Latvijas','Austrijas','Polijas','Dānijas'], 'karogs.png'],
  ['Vai Saule ir zvaigzne? (tikai 2 atbildes)', ['Jā','Nē']],
  ['Garš jautājums, lai pārbaudītu, kā tas izskatās telefonā: kura no šīm upēm ir garākā, ja skaita tikai to daļu, kas atrodas Latvijas teritorijā?', ['Gauja','Daugava','Lielupe','Venta, kas tek cauri Kuldīgai un Ventspilij']],
 ]],
 ['2. Teksta atbildes', 45, 2, 0, 0, [
  ['Cik ir 7 x 8?', 'text' => ['56','piecdesmit seši'], 'hint' => 'Raksti skaitli'],
  ['Cik apļu ir attēlā?', 'text' => ['7','septiņi'], 'img' => 'apli.png', 'hint' => 'Raksti skaitli'],
  ['Kā sauc Latvijas naudu?', 'text' => ['eiro','euro','EUR'], 'hint' => 'Viens vārds'],
 ]],
 ['3. Laika beigas (10 s)', 10, 1, 0, 0, [
  ['Neatbildi! Pārbaudi, kas notiek, kad beidzas laiks.', ['Pareizi','Nepareizi A','Nepareizi B','Nepareizi C']],
  ['Atbildi ātri: cik ir 2 + 2?', ['4','3','5','22']],
 ]],
 ['4. Tests', 180, 1, 1, 0, [
  ['Kura planēta ir vistuvāk Saulei?', ['Merkurs','Venera','Zeme','Marss']],
  ['Kāda figūra redzama attēlā?', ['Trijstūris','Kvadrāts','Aplis','Zvaigzne'], 'trijsturis.png'],
  ['Cik dienu ir garajā gadā?', 'text' => ['366'], 'hint' => 'Raksti skaitli'],
  ['Kurā mēnesī ir Līgo diena?', ['Jūnijā','Maijā','Jūlijā','Augustā']],
 ]],
 ['5. Zummeri', 60, 3, 0, 0, [
  ['Ieslēdz zummerus vadības panelī. Kurš pirmais?', ['Es','Tu','Viņi','Neviens']],
  ['Notīri zummerus un mēģini vēlreiz. Kurš tagad?', ['Es','Tu','Viņi','Neviens']],
 ]],
 ['Neizšķirts (papildu)', 30, 1, 0, 1, [
  ['Neizšķirts: cik minūšu ir divās stundās?', 'text' => ['120'], 'hint' => 'Raksti skaitli'],
  ['Neizšķirts: kura krāsa rodas no zilās un dzeltenās?', ['Zaļa','Sarkana','Violeta','Oranža']],
  ['Neizšķirts: cik stūru ir kubam?', ['8','6','12','4']],
 ]],
];
DB::transaction(function () use ($rounds, $id, $user, $title, $img) {
 $g = Game::create(['id'=>$id(),'title'=>$title,'description'=>'Izvēles, teksta un attēlu jautājumi, laika beigas, tests, zummeri un neizšķirts.','user_id'=>$user->id]);
 foreach ($rounds as $ri => [$t,$sec,$pts,$test,$add,$qs]) {
  $r = Round::create(['id'=>$id(),'title'=>$t,'answer_time'=>$sec,'points'=>$pts,'is_test'=>$test,'is_additional'=>$add,'disqualify_amount'=>$ri===2?1:0,'game_id'=>$g->id,'order'=>$ri+1]);
  foreach ($qs as $qi => $q) {
   $file = $q['img'] ?? $q[2] ?? null; $url = null;
   if ($file) { $n = Str::random(40).'.png'; Storage::disk('local')->put("images/$n", file_get_contents("$img/$file")) || throw new Exception('image'); $url = "/images/$n"; }
   $m = Question::create(['id'=>$id(),'title'=>$q[0],'is_text_answer'=>isset($q['text']),'guidelines'=>$q['hint']??null,'image_url'=>$url,'round_id'=>$r->id,'order'=>$qi+1]);
   $opts = array_map(fn($k,$a)=>[$a, isset($q['text']) || $k===0], array_keys($q['text']??$q[1]), $q['text']??$q[1]);
   if (!isset($q['text']) && count($opts)>1) { $x=array_splice($opts,0,1); array_splice($opts,($qi+$ri)%(count($opts)+1),0,$x); }
   foreach ($opts as [$a,$ok]) Answer::create(['id'=>$id(),'text'=>$a,'is_correct'=>$ok,'question_id'=>$m->id]);
  }
 }
 echo $g->id;
});

$g = Game::where('title', 'TESTA SPĒLE - visi gadījumi'.(getenv('SUFFIX') ?: ''))->where('user_id', $user->id)->firstOrFail();
$title = '6. Attēls, skaņa un video';
$qs = [
 ['Klausies! Vai melodijas beigās skaņa ir augstāka nekā sākumā?', ['Jā, augstāka','Nē, zemāka','Tieši tāda pati','Skaņas nebija'], ['audio'=>'melodija.mp3']],
 ['Skaties video! Kādā krāsā ir kvadrāts, kas kustas?', ['Dzeltenā','Sarkanā','Zilā','Zaļā'], ['video'=>'kustiba.mp4']],
 ['Attēls un skaņa kopā: kuras valsts karogs tas ir?', null, ['image'=>'karogs.png','audio'=>'melodija.mp3'], ['Latvijas','Latvija']],
];
DB::transaction(function () use ($qs, $id, $g, $title, $img) {
 $r = Round::create(['id'=>$id(),'title'=>$title,'answer_time'=>40,'points'=>2,'is_test'=>0,'is_additional'=>0,'disqualify_amount'=>0,'game_id'=>$g->id,'order'=>Round::where('game_id',$g->id)->max('order')+1]);
 foreach ($qs as $i => $q) {
  $urls = [];
  foreach ($q[2] as $kind => $file) { $n = Str::random(40).'.'.pathinfo($file, PATHINFO_EXTENSION); Storage::disk('local')->put("images/$n", file_get_contents("$img/$file")) || throw new Exception('file'); $urls[$kind.'_url'] = "/images/$n"; }
  $m = Question::create(['id'=>$id(),'title'=>$q[0],'is_text_answer'=>isset($q[3]),'guidelines'=>isset($q[3])?'Raksti valsts nosaukumu':null,'round_id'=>$r->id,'order'=>$i+1] + $urls);
  $opts = isset($q[3]) ? array_map(fn($a)=>[$a,true], $q[3]) : array_map(fn($k,$a)=>[$a,$k===0], array_keys($q[1]), $q[1]);
  if (!isset($q[3])) { $x=array_splice($opts,0,1); array_splice($opts,$i+1,0,$x); }
  foreach ($opts as [$a,$ok]) Answer::create(['id'=>$id(),'text'=>$a,'is_correct'=>$ok,'question_id'=>$m->id]);
 }
});
