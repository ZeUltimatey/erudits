<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Question;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use App\Models\Round;
use App\Http\Requests\QuestionRequest;
use App\Models\Game;
use App\Models\Answer;


class QuestionController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $question_group = $request->question_group()->id;
        $questions = Question::where('question_group_id', $question_group)->get();
        foreach ($questions as $question) {
            $question['answers'] = Answer::where('question_id', $question->id)->get();
        }
        return response()->json($questions);
    }

    /**
     * Show the form for creating a new resource.
     */
    public function create(string $roundId)
    {
        if(!$roundId) {
            return response()->json(['message' => 'Round ID is required.'], 400);
        }


        $question = [
            'id' => Str::uuid()->toString(), 
            'title' => 'Spēles jautājums', 
            'is_text_answer' => false, 
            'guidelines' => null, 
            'image' => null, 
            'round_id' => $roundId,
            'answers' => []
        ];

        return response()->json(['message' => 'Question is ready for creation.', 'question' => $question], 201);
        }

    /**
     * Store a newly created resource in storage.
     */
    public function store(QuestionRequest $request)
    {
        $this->authorizeRound($request->input('round_id'));

        $validated = $request->validated();

        $questionCount = Question::where('round_id', $request->round_id)->count();
        $validated['order'] = $questionCount + 1;
        
        $question = Question::create($validated);
        
        $answers = $validated['answers'] ?? [];
        foreach ($answers as $answer) {
            $answer['question_id'] = $question->id;
            Answer::create($answer);
        }
        
        $question['answers'] = $answers;
    
        return response()->json(['message' => 'Question successfully created.', 'question' => $question], 201);
    }

    /**
     * Display the specified resource.
     */
    public function show(string $id)
    {
        $this->authorizeQuestion($id);

        $question = Question::findOrFail($id);

        return response()->json($question, 200);
        
    }


    /**
     * Update the specified resource in storage.
     */
    public function update(QuestionRequest $request, string $id)
    {
        $question = Question::findOrFail($id);

        $round = Round::findOrFail($question->round_id);

        $this->authorize('manage', Game::findOrFail($round->game_id));
        $this->authorizeRound($request->input('round_id'));

        $validated = $request->validated();
        $answers = $validated['answers'] ?? [];
        Answer::where('question_id', $question->id)->delete();
        foreach ($answers as $answer) {
            $answer['question_id'] = $question->id;
            Answer::create($answer);     
        }
        
        $question->update($validated);

        $question['answers'] = $answers;
        
        return response()->json(['message' => "Question successfully updated.", 'question' => $question], 200);
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(string $id)
    {
        $question = Question::findOrFail($id);

        $round = Round::findOrFail($question->round_id);

        $this->authorize('manage', Game::findOrFail($round->game_id));

        $question->delete();
        return response()->json(null, 204);
    }

    /** What may be added to a question: file types and the largest size in kilobytes. */
    private const MEDIA = [
        'image' => ['types' => 'jpeg,png,jpg,webp,gif', 'max' => 102400],
        'audio' => ['types' => 'mp3,m4a,aac,ogg,oga,wav', 'max' => 102400],
        'video' => ['types' => 'mp4,m4v,webm,mov', 'max' => 102400],
    ];

    public function uploadMedia(Request $request, string $question_id, string $kind)
    {
        $question = $this->authorizeQuestion($question_id);
        ['types' => $types, 'max' => $max] = self::MEDIA[$kind];
        $request->validate([$kind => "required|file|extensions:$types|mimetypes:".($kind === 'image' ? 'image/jpeg,image/png,image/webp,image/gif' : 'audio/*,video/*,application/ogg,application/octet-stream')."|max:$max"]);
        $file = $request->file($kind);

        // Random name, so media of coming questions cannot be guessed. Kept in
        // storage, which the web server can already write; media() serves it.
        $name = Str::random(40).'.'.strtolower($file->getClientOriginalExtension());
        abort_unless($file->storeAs('images', $name, 'local'), 500, 'File could not be saved.');
        $question->update(["{$kind}_url" => "/images/$name"]);

        return response()->json(['message' => 'Image uploaded successfully.', "{$kind}_url" => $question["{$kind}_url"]]);
    }

    /** Only takes it off the question: copies of the game may still use the file. */
    public function removeMedia(string $question_id, string $kind)
    {
        $this->authorizeQuestion($question_id)->update(["{$kind}_url" => null]);

        return response()->json(['message' => 'Question successfully updated.']);
    }

    public function uploadImage(Request $request)
    {
        return $this->uploadMedia($request, $request->question_id, 'image');
    }

    public function media(string $name)
    {
        $path = Storage::disk('local')->path("images/$name");
        abort_unless(is_file($path), 404);

        $types = ['mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4', 'aac' => 'audio/aac', 'ogg' => 'audio/ogg', 'oga' => 'audio/ogg', 'wav' => 'audio/wav',
            'mp4' => 'video/mp4', 'm4v' => 'video/mp4', 'mov' => 'video/quicktime', 'webm' => 'video/webm'];
        $type = $types[pathinfo($name, PATHINFO_EXTENSION)] ?? null;

        // Answers range requests, which phones need to play sound and video.
        return response()->file($path, ['Cache-Control' => 'public, max-age=86400'] + ($type ? ['Content-Type' => $type] : []));
    }
}
