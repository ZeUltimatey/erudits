import { QRCodeSVG } from "qrcode.react";
import { Bell, Check, Clock, Pause, Smartphone, Users } from "lucide-react";
import { Logo, Owl, Shape, Terminal } from "./Art";
import { formatTime, timeLeft, useServerNow } from "./clock";
import { hasMedia, Media } from "./Media";
import { HostState, Standing } from "./types";

const plural = (n: number, one: string, many: string) =>
  `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : many}`;

export const Timer = ({ left, total }: { left: number; total: number }) => (
  <div className="timer" data-low={left <= 5000} data-long={left >= 60_000}>
    <svg viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="44" />
      <circle
        cx="50"
        cy="50"
        r="44"
        pathLength={100}
        strokeDasharray={`${Math.min(100, (left / total) * 100)} 100`}
      />
    </svg>
    <b>{formatTime(left)}</b>
  </div>
);

export const Podium = ({ standings }: { standings: Standing[] }) => {
  const top = standings.filter((p) => !p.out).slice(0, 3);
  return (
    <div className="podium">
      {[1, 0, 2].map((i) =>
        top[i] ? (
          <div key={top[i].id} className={`podium-${i + 1}`}>
            <strong>{top[i].name}</strong>
            <span>{top[i].points}</span>
            <div>{i + 1}</div>
          </div>
        ) : null
      )}
    </div>
  );
};

/**
 * What the audience sees. Everything is sized relative to its box, so the main
 * screen and the small copy in the control room look the same.
 */
export const Stage = ({
  host,
  preview = false,
}: {
  host: HostState;
  preview?: boolean;
}) => {
  const { state, players } = host;
  const now = useServerNow(state)();
  const left = timeLeft(state, now);
  const { phase, round, question } = state;
  const revealed = phase === "reveal" || phase === "tiebreak_reveal";
  const tiebreak = phase === "tiebreak" || phase === "tiebreak_reveal";
  const active = players.filter((p) => !p.out);

  const body = () => {
    if (phase === "lobby") {
      const url = `${window.location.origin}/?kods=${state.code}`;
      return (
        <div className="st-lobby">
          <div className="st-lobby-main">
            <div>
              <h1>{state.title}</h1>
              <p>
                Ej uz <b>{window.location.host}</b> un ievadi kodu
              </p>
              <div className="st-code">{state.code}</div>
            </div>
            <div className="st-qr">
              <QRCodeSVG title="QR kods, kas atver spēli" value={url} bgColor="#ffffff" fgColor="#0f172a" level="M" />
            </div>
          </div>
          <Terminal className="st-players" title={`speletaji.log: ${plural(players.length, "spēlētājs", "spēlētāji")}`}>
            <ul>
              {players.slice(0, 40).map((p) => (
                <li key={p.id}>{p.name}</li>
              ))}
              {players.length > 40 && <li>+{players.length - 40}</li>}
              {players.length === 0 && <em>Gaidām pirmo spēlētāju…</em>}
            </ul>
          </Terminal>
        </div>
      );
    }

    if (phase === "round_intro" && round) {
      return (
        <div className="st-intro" key={round.id}>
          {state.next_at !== null && !state.paused_at ? (
            <div className="st-count" key={Math.ceil((state.next_at - now) / 1000)}>
              {Math.max(1, Math.ceil((state.next_at - now) / 1000))}
            </div>
          ) : (
            <Owl mood="think" />
          )}
          <div>
            <p>
              {round.number}. kārta no {round.total}
            </p>
            <h1>{round.title}</h1>
            <ul>
              <li>{plural(round.question_count, "jautājums", "jautājumi")}</li>
              <li>{plural(round.points, "punkts", "punkti")} par pareizu</li>
              <li>{round.answer_time} s {round.is_test ? "visam testam" : "atbildei"}</li>
            </ul>
          </div>
        </div>
      );
    }

    if (phase === "question" && round?.is_test) {
      return (
        <div className="st-test">
          <Smartphone />
          <h1>Atbildi savā telefonā</h1>
          <p>Visi {round.question_count} jautājumi ir tavā ekrānā. Atbilžu secību izvēlies pats.</p>
          <div className="st-progress">
            <i style={{ width: `${host.expected ? (host.answered / host.expected) * 100 : 0}%` }} />
          </div>
          <p>
            Pabeiguši {host.answered} no {host.expected}
          </p>
        </div>
      );
    }

    if (question) {
      const media = hasMedia(question);
      const right = new Set(state.correct?.map((a) => a.id));
      return (
        <div className={`st-question ${media ? "has-media" : ""}`} key={question.id}>
          <h1 data-long={question.title.length > 90}>{question.title}</h1>
          <div className="st-main">
            {media && (
              <Media question={question} autoPlay muted={preview} stop={revealed || !!state.paused_at} />
            )}
            {question.is_text_answer ? (
              <div className="st-text">
                {revealed ? (
                  <>
                    <span>Pareizā atbilde</span>
                    <strong>{state.correct?.[0]?.text}</strong>
                    {(state.correct?.length ?? 0) > 1 && (
                      <em>arī: {state.correct!.slice(1).map((a) => a.text).join(", ")}</em>
                    )}
                  </>
                ) : (
                  <>
                    <Smartphone />
                    <p>Ieraksti atbildi savā telefonā</p>
                  </>
                )}
              </div>
            ) : (
              <ol className="st-options">
                {question.options.map((option, i) => (
                  <li
                    key={option.id}
                    data-color={i % 4}
                    data-state={revealed ? (right.has(option.id) ? "right" : "wrong") : ""}
                  >
                    <Shape index={i} />
                    <span>{option.text}</span>
                    {revealed && (
                      <b>
                        {right.has(option.id) && <Check />}
                        {active.filter((p) => p.answer?.option_id === option.id).length}
                      </b>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      );
    }

    if (phase === "standings" && state.standings) {
      const best = Math.max(1, ...state.standings.map((p) => p.points));
      return (
        <div className="st-standings">
          <h1>Rezultāti</h1>
          <ol>
            {state.standings.slice(0, 8).map((p, i) => (
              <li key={p.id} data-out={p.out} style={{ animationDelay: `${i * 0.07}s` }}>
                <b>{p.out ? "–" : i + 1}</b>
                <span>{p.name}</span>
                <i>
                  <u style={{ width: `${(Math.max(0, p.points) / best) * 100}%` }} />
                </i>
                <strong>{p.points}</strong>
              </li>
            ))}
          </ol>
          {state.standings.length > 8 && <p>un vēl {state.standings.length - 8}</p>}
        </div>
      );
    }

    if (phase === "finished" && state.standings) {
      return (
        <div className="st-finished">
          <h1>{state.started || state.standings.some((p) => p.points) ? "Uzvarētāji" : "Spēle ir noslēgusies"}</h1>
          <Podium standings={state.standings} />
          <Owl mood="happy" />
        </div>
      );
    }
    return <div className="st-intro"><Owl /></div>;
  };

  return (
    <div className="stage-box">
      <div className={`stage phase-${phase} ${state.buzzers.on ? "has-buzzers" : ""}`} data-tone={((round?.number ?? 1) - 1) % 3}>
        <header>
          <Logo />
          {round && !["standings", "finished", "round_intro"].includes(phase) && (
            <p className={tiebreak ? "is-tiebreak" : ""}>
              {tiebreak ? "Neizšķirts" : round.title}
              {question?.number && !tiebreak && (
                <b>
                  {question.number}/{round.question_count}
                </b>
              )}
            </p>
          )}
          {left !== null && round ? (
            <Timer left={left} total={round.answer_time * 1000} />
          ) : (
            phase !== "lobby" && <span className="st-join">{state.code}</span>
          )}
        </header>
        <main>{body()}</main>
        {(phase === "question" || phase === "tiebreak") && !state.buzzers.on && !round?.is_test && (
          <footer>
            <Users /> Atbildējuši {host.answered} no {host.expected}
          </footer>
        )}
        {state.buzzers.on && (
          <div className="st-buzz" data-hit={!!state.buzzers.player} key={state.buzzers.player?.id ?? "-"}>
            <Bell />
            {state.buzzers.player ? <strong>{state.buzzers.player.name}</strong> : "Kurš pirmais nospiedīs pogu?"}
          </div>
        )}
        {state.paused_at && !state.ended && (
          <div className="st-paused">
            <Pause fill="currentColor" /> Pauze
          </div>
        )}
        {state.next_at !== null && ["reveal", "standings", "tiebreak_reveal"].includes(phase) && (
          <div className="st-next">
            <Clock /> {Math.max(0, Math.ceil((state.next_at - now) / 1000))}
          </div>
        )}
      </div>
    </div>
  );
};
