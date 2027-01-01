import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Film, Image as ImageIcon, Music, Plus, Settings2, Trash2 } from "lucide-react";
import { v4 as uuid } from "uuid";
import { Logo } from "../../../game/Art";
import { hostCall } from "../../../game/api";
import { useConfirmation } from "../../universal/ConfirmationWindowContext";
import { useToast } from "../../universal/Toast";
import { IGame } from "../interface/IGame";
import { IQuestion } from "../interface/IQuestion";
import { IRound } from "../interface/IRound";
import { GameForm, QuestionForm, RoundForm } from "../ui/forms";
import { MediaChanges, saveMedia } from "../ui/MediaFields";

type Draft<T> = T & { isNew?: boolean; changed?: boolean };
type DraftQuestion = Draft<IQuestion> & { files?: MediaChanges };

const replace = <T extends { id: string }>(list: T[], item: T) =>
  list.map((old) => (old.id === item.id ? item : old));

/**
 * Game, rounds and questions on one page. What is typed stays in memory until
 * it is saved, so moving between questions loses nothing.
 */
export const GameEditor = () => {
  const { gameId, kind, itemId } = useParams();
  const [game, setGame] = useState<Draft<IGame>>();
  const [rounds, setRounds] = useState<Draft<IRound>[]>([]);
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);
  // A phone shows either the list or one form. A bigger screen shows both.
  const [listed, setListed] = useState(!itemId);
  useEffect(() => setListed(!itemId), [itemId]);
  const navigate = useNavigate();
  const showToast = useToast();
  const confirm = useConfirmation();

  useEffect(() => {
    setGame(undefined);
    setFailed("");
    hostCall(`full-game/${gameId}`).then(({ ok, status, data, error }) => {
      if (status === 401) return navigate("/admin/login");
      if (status === 403 || status === 404) return navigate("/admin/games");
      if (!ok) return setFailed(error);
      setRounds(data.rounds ?? []);
      setQuestions(data.questions ?? []);
      setGame(data.game);
    });
  }, [gameId, attempt]);

  const unsaved =
    !!game?.changed || [...rounds, ...questions].some((item) => item.changed);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  if (failed)
    return (
      <div className="cr-loading">
        <p>{failed}</p>
        <button className="btn btn-primary" onClick={() => setAttempt(attempt + 1)}>Mēģināt vēlreiz</button>
      </div>
    );
  if (!game) return <div className="cr-loading">Ielādē spēli…</div>;

  const base = `/admin/games/${gameId}`;
  const round = kind === "round" ? rounds.find((r) => r.id === itemId) : undefined;
  const question = kind === "question" ? questions.find((q) => q.id === itemId) : undefined;

  const changeGame = (part: Partial<IGame>) => setGame({ ...game, ...part, changed: true });
  const changeRound = (part: Partial<IRound>) =>
    setRounds((list) => list.map((r) => (r.id === itemId ? { ...r, ...part, changed: true } : r)));
  const changeQuestion = (part: Partial<DraftQuestion>) =>
    setQuestions((list) => list.map((q) => (q.id === itemId ? { ...q, ...part, changed: true } : q)));

  /** Sends one item. Tells the host what went wrong and returns null if it failed. */
  const send = async (path: string, method: string, body?: unknown) => {
    const { ok, data, error } = await hostCall(path, method, body);
    if (ok) return data;
    showToast(false, error);
    return null;
  };

  const saving = (save: () => Promise<string | null>) => async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const error = await save();
      if (error) showToast(false, error);
    } catch {
      showToast(false, "Nav savienojuma ar serveri. Nekas nav zudis, mēģini vēlreiz.");
    } finally {
      setBusy(false);
    }
  };

  const saveGame = async () => {
    if (!game.title.trim()) return "Ieraksti spēles nosaukumu.";
    const { id, title, description, user_id } = game;
    if (!(await send(`games/${id}`, "PUT", { id, title, description, user_id: String(user_id) }))) return null;
    setGame({ ...game, changed: false });
    showToast(true, "Spēle saglabāta");
    return null;
  };

  const storeRound = async (r: Draft<IRound>) => {
    if (!r.title.trim()) return "Ieraksti kārtas nosaukumu.";
    if (!(r.answer_time > 0)) return "Kārtai vajag laiku atbildei.";
    const { id, title, disqualify_amount, answer_time, points, is_additional, is_test } = r;
    const body = {
      id, title, answer_time,
      points: points || 0,
      disqualify_amount: disqualify_amount || 0,
      is_additional: !!is_additional, is_test: !!is_test, game_id: gameId,
    };
    if (!(await send(r.isNew ? "rounds" : `rounds/${id}`, r.isNew ? "POST" : "PUT", body))) return "";
    setRounds((list) => replace(list, { ...r, ...body, isNew: false, changed: false }));
    return null;
  };
  const saveRound = async () => {
    const error = await storeRound(round!);
    if (error === null) showToast(true, "Kārta saglabāta");
    return error;
  };

  const saveQuestion = async () => {
    const q = question!;
    const answers = q.answers
      .filter((a) => a.text?.trim())
      .map((a) => ({ text: a.text.trim(), is_correct: !!q.is_text_answer || !!a.is_correct }));
    if (!q.title.trim()) return "Ieraksti jautājumu.";
    if (q.is_text_answer && !answers.length) return "Ieraksti vismaz vienu pareizo atbildi.";
    if (answers.length && !answers.some((a) => a.is_correct)) return "Atzīmē pareizo atbildi.";
    // A new round has to exist before its question does.
    const parent = rounds.find((r) => r.id === q.round_id)!;
    if (parent.isNew) {
      const error = await storeRound(parent);
      if (error !== null) return error;
    }
    const body = {
      id: q.id, title: q.title.trim(), is_text_answer: !!q.is_text_answer,
      guidelines: q.guidelines || null, round_id: q.round_id, answers,
    };
    if (!(await send(q.isNew ? "questions" : `questions/${q.id}`, q.isNew ? "POST" : "PUT", body))) return null;
    let saved = { ...q, ...body, answers: q.answers, isNew: false, changed: false } as DraftQuestion;
    setQuestions((list) => replace(list, { ...saved, changed: !!q.files }));
    if (q.files) {
      const { urls, error } = await saveMedia(q.id, q.files);
      const left = Object.fromEntries(Object.entries(q.files).filter(([name]) => !(`${name}_url` in urls)));
      saved = { ...saved, ...urls, files: error ? left : undefined, changed: !!error };
      setQuestions((list) => replace(list, saved));
      if (error) return error;
    }
    showToast(true, "Jautājums saglabāts");
    return null;
  };

  const addRound = () => {
    const id = uuid();
    setRounds([...rounds, {
      id, title: `${rounds.filter((r) => !r.is_additional).length + 1}. kārta`, answer_time: 30, points: 1,
      disqualify_amount: 0, is_additional: false, is_test: false, game_id: gameId, isNew: true, changed: true,
    }]);
    navigate(`${base}/round/${id}`);
  };
  const addQuestion = (roundId: string) => {
    const id = uuid();
    const blank = (is_correct: boolean) => ({ id: "", text: "", is_correct });
    setQuestions([...questions, {
      id, title: "", is_text_answer: false, guidelines: "", image_url: "", open_answers: "", round_id: roundId,
      answers: [blank(true), blank(false), blank(false), blank(false)], isNew: true, changed: true,
    }]);
    navigate(`${base}/question/${id}`);
  };
  const remove = async (path: "rounds" | "questions", item: Draft<{ id: string; title: string }>) => {
    const what = path === "rounds" ? "kārtu un visus tās jautājumus" : "jautājumu";
    if (!(await confirm(`Dzēst ${what}: "${item.title || "bez teksta"}"?`))) return;
    if (!item.isNew) {
      const { ok, error } = await hostCall(`${path}/${item.id}`, "DELETE");
      if (!ok) return showToast(false, error);
    }
    if (path === "rounds") {
      setRounds(rounds.filter((r) => r.id !== item.id));
      setQuestions(questions.filter((q) => q.round_id !== item.id));
    } else {
      setQuestions(questions.filter((q) => q.id !== item.id));
    }
    if (item.id === itemId || question?.round_id === item.id) navigate(base);
  };
  const leave = async (e: React.MouseEvent) => {
    if (!unsaved) return;
    e.preventDefault();
    if (await confirm("Ir nesaglabātas izmaiņas. Vai iziet bez saglabāšanas?")) navigate("/admin/games");
  };
  const toggleKind = async () => {
    const q = question!;
    if (q.answers.some((a) => a.text) && !(await confirm("Mainīt atbildes veidu? Ierakstītās atbildes tiks dzēstas."))) return;
    const is_text_answer = !q.is_text_answer;
    changeQuestion({ is_text_answer, answers: [{ id: "", text: "", is_correct: true }, ...(is_text_answer ? [] : [{ id: "", text: "", is_correct: false }])] });
  };

  return (
    <div className="ed" data-view={listed ? "list" : "form"}>
      <header className="cr-top">
        <button type="button" className="btn btn-quiet ed-back" onClick={() => { setListed(true); navigate(base); }}><ArrowLeft /> Saturs</button>
        <Logo />
        <h1>{game.title}</h1>
        <Link className="btn btn-quiet" to="/admin/games" onClick={leave}>Uz spēlēm</Link>
      </header>
      <aside>
        <nav className="ed-nav" aria-label="Spēles saturs">
          <section>
            <div data-current={!kind}>
              <Link className="ed-open" to={base} onClick={() => setListed(false)}><Settings2 /> <b>Par spēli</b> {game.changed && <em title="Nesaglabāts" />}</Link>
            </div>
          </section>
          {rounds.map((r) => (
            <section key={r.id}>
              <div data-current={r.id === itemId}>
                <Link className="ed-open" to={`${base}/round/${r.id}`} title={r.title}><b>{r.title || "Bez nosaukuma"}</b> <small>{r.is_additional ? "neizšķirtam" : `${r.is_test ? "tests · " : ""}${Number(r.answer_time) || 0} s · ${r.points || 0} p`}</small> {r.changed && <em title="Nesaglabāts" />}</Link>
                <button type="button" className="icon-btn" aria-label={`Dzēst kārtu: ${r.title}`} onClick={() => remove("rounds", r)}><Trash2 /></button>
              </div>
              {questions.filter((q) => q.round_id === r.id).map((q, i) => (
                <div key={q.id} data-current={q.id === itemId}>
                  <Link className="ed-open" to={`${base}/question/${q.id}`} title={q.title}>
                    <i>{i + 1}</i> <span>{q.title || "Jauns jautājums"}</span>
                    {q.changed && <em title="Nesaglabāts" />}
                    {q.image_url && <ImageIcon aria-label="Attēls" />}
                    {q.audio_url && <Music aria-label="Skaņa" />}
                    {q.video_url && <Film aria-label="Video" />}
                  </Link>
                  <button type="button" className="icon-btn" aria-label={`Dzēst jautājumu: ${q.title}`} onClick={() => remove("questions", q)}><Trash2 /></button>
                </div>
              ))}
              <button type="button" className="ed-add" onClick={() => addQuestion(r.id)}><Plus /> Jauns jautājums</button>
            </section>
          ))}
          <button type="button" className="btn" onClick={addRound}><Plus /> Jauna kārta</button>
        </nav>
      </aside>
      <main>
        {question ? (
          <QuestionForm
            key={question.id}
            question={question.title}
            setQuestion={(title) => changeQuestion({ title })}
            isOpenAnswer={!!question.is_text_answer}
            toggleOpenAnswer={toggleKind}
            guidelines={question.guidelines}
            setGuidelines={(guidelines) => changeQuestion({ guidelines })}
            answers={question.answers}
            setAnswers={(answers) => changeQuestion({ answers })}
            mediaUrls={{ image: question.image_url, audio: question.audio_url, video: question.video_url }}
            media={question.files ?? {}}
            setMedia={(files) => changeQuestion({ files })}
            onError={(message) => showToast(false, message)}
            busy={busy}
            onSubmit={saving(saveQuestion)}
          />
        ) : round ? (
          <RoundForm key={round.id} round={round} change={changeRound} busy={busy} onSubmit={saving(saveRound)} />
        ) : (
          <GameForm
            title={game.title}
            setTitle={(title) => changeGame({ title })}
            description={game.description ?? ""}
            setDescription={(description) => changeGame({ description })}
            busy={busy}
            onSubmit={saving(saveGame)}
          />
        )}
      </main>
    </div>
  );
};
