import { FormEvent, useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, LogOut, Pause, Send, WifiOff, X } from "lucide-react";
import { Logo, Owl, Shape } from "../../../game/Art";
import { timeLeft, useServerNow } from "../../../game/clock";
import { Media } from "../../../game/Media";
import { Podium, Timer } from "../../../game/Stage";
import { GameQuestion, Me } from "../../../game/types";
import { usePlay } from "../../../game/usePlay";
import { useConfirmation } from "../../universal/ConfirmationWindowContext";
import { useToast } from "../../universal/Toast";

const JoinForm = ({
  title,
  join,
}: {
  title?: string;
  join: (name: string) => Promise<string | null>;
}) => {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Ieraksti savu vārdu.");
    setBusy(true);
    setError(await join(name.trim()).catch(() => "Nav savienojuma. Mēģini vēlreiz."));
    setBusy(false);
  };

  return (
    <form className="pl-card pl-join" onSubmit={submit}>
      <Owl />
      <h1>{title}</h1>
      <label htmlFor="playername">Kā tevi sauc?</label>
      <input
        id="playername"
        value={name}
        maxLength={24}
        autoComplete="off"
        autoFocus
        placeholder="Vārds vai komanda"
        onChange={(e) => setName(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <button className="btn btn-primary btn-big" disabled={busy}>
        {busy ? "Pievienojas…" : "Pievienoties"}
      </button>
    </form>
  );
};

const Options = ({
  question,
  chosen,
  right,
  disabled,
  onPick,
}: {
  question: GameQuestion;
  chosen?: string;
  right?: Set<string>;
  disabled: boolean;
  onPick: (id: string) => void;
}) => (
  <div className="pl-options">
    {question.options.map((option, i) => (
      <button
        key={option.id}
        type="button"
        data-color={i % 4}
        data-chosen={chosen === option.id}
        data-state={right ? (right.has(option.id) ? "right" : "wrong") : chosen && disabled && chosen !== option.id ? "other" : ""}
        aria-pressed={chosen === option.id}
        disabled={disabled}
        onClick={() => onPick(option.id)}
      >
        <Shape index={i} />
        <span>{option.text}</span>
        {right?.has(option.id) ? <Check /> : right && chosen === option.id ? <X /> : null}
      </button>
    ))}
  </div>
);

const TextAnswer = ({
  question,
  closing,
  onSend,
}: {
  question: GameQuestion;
  closing: boolean;
  onSend: (value: string) => void;
}) => {
  const [text, setText] = useState("");
  const sent = useRef(false);
  const send = () => {
    if (sent.current || !text.trim()) return;
    sent.current = true;
    onSend(text.trim());
  };
  // What is typed when the time runs out still counts.
  useEffect(() => {
    if (closing) send();
  }, [closing]);

  return (
    <form
      className="pl-text"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor="answer">{question.guidelines || "Ieraksti savu atbildi"}</label>
      <div>
        <input
          id="answer"
          value={text}
          maxLength={48}
          autoComplete="off"
          placeholder="Tava atbilde"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn btn-primary" disabled={!text.trim()}>
          <Send /> Iesniegt
        </button>
      </div>
    </form>
  );
};

const TestRound = ({
  questions,
  me,
  closed,
  answer,
  finish,
}: {
  questions: GameQuestion[];
  me: Me;
  closed: boolean;
  answer: (questionId: string, value: string) => void;
  finish: () => void;
}) => {
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const confirm = useConfirmation();
  const question = questions[Math.min(index, questions.length - 1)];
  const given = (q: GameQuestion) => draft[q.id] ?? me.answers[q.id];
  const missing = questions.filter((q) => !given(q)).length;

  const saveDraft = () => {
    const value = draft[question.id]?.trim();
    if (value && value !== me.answers[question.id]) answer(question.id, value);
  };
  useEffect(() => {
    if (closed) saveDraft();
  }, [closed]);
  // A typed answer is sent after a short pause, without pressing anything.
  useEffect(() => {
    const timer = setTimeout(saveDraft, 800);
    return () => clearTimeout(timer);
  }, [draft]);

  const go = (to: number) => {
    saveDraft();
    setIndex(to);
  };
  const done = async () => {
    saveDraft();
    if (!missing || (await confirm(`Nav atbildēts uz ${missing} no ${questions.length} jautājumiem. Vai iesniegt testu?`)))
      finish();
  };

  return (
    <div className="pl-question">
      <nav className="pl-steps" aria-label="Jautājumi">
        {questions.map((q, i) => (
          <button
            key={q.id}
            type="button"
            aria-label={`${i + 1}. jautājums`}
            aria-current={i === index}
            data-done={!!given(q)}
            onClick={() => go(i)}
          >
            {i + 1}
          </button>
        ))}
      </nav>
      <h1>{question.title}</h1>
      <Media key={question.id} question={question} zoom />
      {question.is_text_answer ? (
        <div className="pl-text">
          <label htmlFor="answer">{question.guidelines || "Ieraksti savu atbildi"}</label>
          <div>
            <input
              id="answer"
              key={question.id}
              value={given(question) ?? ""}
              maxLength={48}
              autoComplete="off"
              placeholder="Tava atbilde"
              disabled={closed}
              onChange={(e) => setDraft({ ...draft, [question.id]: e.target.value })}
              onBlur={saveDraft}
            />
          </div>
        </div>
      ) : (
        <Options
          question={question}
          chosen={me.answers[question.id]}
          disabled={closed}
          onPick={(id) => answer(question.id, id)}
        />
      )}
      <div className="pl-nav">
        <button type="button" className="btn" disabled={index === 0} onClick={() => go(index - 1)}>
          <ArrowLeft /> Iepriekšējais
        </button>
        {index < questions.length - 1 ? (
          <button type="button" className="btn btn-primary" onClick={() => go(index + 1)}>
            Nākamais <ArrowRight />
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={closed} onClick={done}>
            <Check /> Iesniegt testu
          </button>
        )}
      </div>
    </div>
  );
};

const Message = ({
  mood = "idle",
  title,
  children,
}: {
  mood?: "idle" | "happy" | "sad" | "think";
  title: string;
  children?: React.ReactNode;
}) => (
  <div className="pl-message">
    <Owl mood={mood} />
    <h1>{title}</h1>
    {children}
  </div>
);

export const Play = () => {
  const play = usePlay();
  const { game, playerId, state, me, online, gone } = play;
  const now = useServerNow(state)();
  const showToast = useToast();
  const confirm = useConfirmation();
  const left = state ? timeLeft(state, now) : null;
  const closed = left !== null && left <= 0;

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code === "Space" && state?.buzzers.on && me?.buzzer_enabled && !me.out) {
        e.preventDefault();
        play.buzz();
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });

  if (!game.id) return <Navigate to="/" replace />;

  const send = async (questionId: string, value: string) => {
    const error = await play.answer(questionId, value);
    if (error) showToast(false, error);
  };
  const leave = async () => {
    if (state?.ended || gone || (await confirm("Vai tiešām pamest spēli? Atgriezties savā vietā vairs nevarēs.")))
      play.leave();
  };

  const body = () => {
    if (!playerId) return <JoinForm title={game.title} join={play.join} />;
    if (gone)
      return (
        <Message mood="sad" title="Tu vairs neesi šajā spēlē">
          <button className="btn btn-primary" onClick={play.leave}>Uz sākumu</button>
        </Message>
      );
    if (!state || !me) return <Message title="Pievienojas spēlei…" />;

    const { phase, round, question, standings, buzzers } = state;
    const place = standings?.filter((p) => !p.out).findIndex((p) => p.id === me.id) ?? -1;

    if (phase === "lobby")
      return (
        <Message title={`Čau, ${me.name}!`}>
          <p>Tu esi spēlē. Gaidi, kad vadītājs to sāks.</p>
        </Message>
      );
    if (phase === "round_intro" && round)
      return (
        <Message mood="think" title={round.title}>
          <p>{round.number}. kārta no {round.total}</p>
        </Message>
      );
    if (phase === "standings" || phase === "finished")
      return (
        <div className="pl-message">
          {phase === "finished" && standings ? <Podium standings={standings} /> : <Owl mood={place === 0 ? "happy" : "idle"} />}
          <h1>{me.out ? "Tu esi izstājies" : place >= 0 ? `${place + 1}. vieta` : "Rezultāti"}</h1>
          <p>Punkti: <b>{me.points ?? 0}</b></p>
          {phase === "standings" && standings && (
            <ol className="pl-ranking">
              {standings.slice(0, 5).map((p, i) => (
                <li key={p.id} data-me={p.id === me.id}>
                  <b>{i + 1}</b> <span>{p.name}</span> <strong>{p.points}</strong>
                </li>
              ))}
            </ol>
          )}
          {state.ended && (
            <button className="btn btn-primary" onClick={play.leave}>Uz sākumu</button>
          )}
        </div>
      );

    if (buzzers.on && (phase === "question" || phase === "tiebreak")) {
      const mine = buzzers.player?.id === me.id;
      return (
        <div className="pl-buzz">
          {question && <h1>{question.title}</h1>}
          <button type="button" data-mine={mine} disabled={!me.buzzer_enabled || !!buzzers.player || me.out} onClick={play.buzz}>
            {mine ? "Tava kārta!" : buzzers.player ? buzzers.player.name : me.buzzer_enabled && !me.out ? "Spied!" : "Gaidi"}
          </button>
          <p>{mine ? "Saki atbildi skaļi." : "Datorā vari spiest arī atstarpi."}</p>
        </div>
      );
    }

    if (state.test_questions && phase === "question")
      return me.finished ? (
        <Message mood="happy" title="Tests iesniegts"><p>Gaidi, kamēr pabeidz pārējie.</p></Message>
      ) : (
        <TestRound key={round?.id} questions={state.test_questions} me={me} closed={closed} answer={send} finish={play.finish} />
      );

    if (!question) return <Message title="Lūdzu, uzgaidi" />;

    if (phase === "tiebreak" && !state.tied?.includes(me.id))
      return (
        <Message mood="think" title="Neizšķirts">
          <p>Uz papildjautājumu atbild tikai spēlētāji ar vienādu punktu skaitu.</p>
        </Message>
      );

    const chosen = me.answers[question.id];
    const revealed = phase === "reveal" || phase === "tiebreak_reveal";
    return (
      <div className="pl-question" key={question.id}>
        {phase.startsWith("tiebreak") && <p className="pl-tag">Neizšķirts: papildjautājums</p>}
        {revealed && me.result && (
          <div className="pl-result" data-right={me.result.correct}>
            <Owl mood={me.result.correct ? "happy" : "sad"} />
            <div>
              <strong>{me.result.correct ? "Pareizi!" : "Šoreiz nē"}</strong>
              <span>{me.result.correct ? `+${me.result.points} · ` : ""}Kopā {me.points}</span>
            </div>
          </div>
        )}
        {revealed && !me.result && state.tied?.includes(me.id) !== false && (
          <div className="pl-result" data-right="false">
            <Owl mood="sad" />
            <div><strong>Nav atbildes</strong><span>Kopā {me.points ?? 0}</span></div>
          </div>
        )}
        <h1>{question.title}</h1>
        <Media question={question} zoom stop={revealed} />
        {question.is_text_answer ? (
          revealed ? (
            <p className="pl-correct">Pareizā atbilde <b>{state.correct?.map((a) => a.text).join(" / ")}</b>{chosen && <span>Tava atbilde: {chosen}</span>}</p>
          ) : chosen ? (
            <p className="pl-sent"><Check /> Iesniegts: <b>{chosen}</b></p>
          ) : closed ? (
            <p className="pl-sent">Laiks ir beidzies</p>
          ) : (
            <TextAnswer question={question} closing={left !== null && left < 400} onSend={(v) => send(question.id, v)} />
          )
        ) : (
          <>
            <Options
              question={question}
              chosen={chosen}
              right={revealed ? new Set(state.correct?.map((a) => a.id)) : undefined}
              disabled={revealed || !!chosen || closed || !!state.paused_at}
              onPick={(id) => send(question.id, id)}
            />
            {!revealed && (chosen ? <p className="pl-sent"><Check /> Atbilde iesniegta</p> : closed ? <p className="pl-sent">Laiks ir beidzies</p> : null)}
          </>
        )}
      </div>
    );
  };

  return (
    <div className={`player phase-${playerId ? state?.phase : "join"}`} data-tone={((state?.round?.number ?? 1) - 1) % 3}>
      <header>
        <Logo />
        {state?.round && left !== null && !state.buzzers.on && <Timer left={left} total={state.round.answer_time * 1000} />}
        {me && (
          <div className="pl-me">
            <span>{me.name}</span>
            <button type="button" onClick={leave} aria-label="Pamest spēli"><LogOut /></button>
          </div>
        )}
      </header>
      {!online && <p className="pl-banner"><WifiOff /> Nav savienojuma. Mēģinām vēlreiz…</p>}
      {me?.out && !state?.ended && <p className="pl-banner">Tu esi diskvalificēts: punkti vairs netiek skaitīti.</p>}
      <main>{body()}</main>
      {state?.paused_at && !state.ended && playerId && (
        <div className="pl-paused"><Pause fill="currentColor" /> Pauze</div>
      )}
    </div>
  );
};
