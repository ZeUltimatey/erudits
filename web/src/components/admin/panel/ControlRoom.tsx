import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, Ban, Bell, BellOff, Check, ChevronRight, Copy, FileText, Film, Image as ImageIcon, Minus, Monitor,
  Music, Pause, PanelsTopLeft, Presentation, Play, Plus, Scale, Settings2, SkipBack, Timer as TimerIcon, Trash2, Undo2, Users, X, Zap,
} from "lucide-react";
import { Logo } from "../../../game/Art";
import { useServerNow } from "../../../game/clock";
import { Stage } from "../../../game/Stage";
import { FlowSettings, GameState, HostPlayer } from "../../../game/types";
import { hostCall } from "../../../game/api";
import { useAutopilot, useHost } from "../../../game/useHost";
import { useConfirmation } from "../../universal/ConfirmationWindowContext";
import { useToast } from "../../universal/Toast";
import { IQuestion } from "../interface/IQuestion";
import { IRound } from "../interface/IRound";

interface Outline {
  rounds: IRound[];
  questions: IQuestion[];
}

/** What the big button does next, in the host's words. */
const nextLabel = (state: GameState, outline?: Outline) => {
  const rounds = outline?.rounds.filter((r) => !r.is_additional) ?? [];
  const questions = outline?.questions.filter((q) => q.round_id === state.round?.id) ?? [];
  const last = !state.question?.number || state.question.number >= questions.length;
  const nextRound = rounds[rounds.findIndex((r) => r.id === state.round?.id) + 1];
  switch (state.phase) {
    case "lobby":
      return "Sākt spēli";
    case "round_intro":
      return state.round?.is_test ? "Sākt testu" : "Rādīt 1. jautājumu";
    case "question":
      return state.round?.is_test ? "Beigt testu" : "Atklāt atbildi";
    case "tiebreak":
      return "Atklāt atbildi";
    case "reveal":
      return last ? "Rādīt rezultātus" : "Nākamais jautājums";
    case "tiebreak_reveal":
      return "Rādīt rezultātus";
    case "standings":
      return nextRound || !state.round?.number ? "Turpināt spēli" : "Turpināt";
    default:
      return "Spēle galā";
  }
};

const phaseName = (state: GameState) => {
  if (state.ended || state.phase === "finished") return "Spēle galā";
  if (state.paused_at) return "Pauze";
  if (state.buzzers.on) return "Zummeri";
  const names: Record<string, string> = {
    lobby: "Gaidām spēlētājus", round_intro: "Sākas kārta", question: state.round?.is_test ? "Tests" : "Jautājums",
    reveal: "Atbilde", tiebreak: "Neizšķirts", tiebreak_reveal: "Atbilde", standings: "Rezultāti",
  };
  return names[state.phase] ?? "";
};

const Outline = ({ outline, state, jump }: { outline: Outline; state: GameState; jump: (data: object, text: string) => void }) => (
  <ol className="cr-outline">
    {outline.rounds.map((round) => {
      const current = state.round?.id === round.id && state.started;
      return (
        <li key={round.id} data-current={current}>
          <button
            type="button"
            disabled={!state.started || round.is_additional}
            onClick={() => jump({ round_id: round.id }, `kārtu "${round.title}"`)}
          >
            <b>{round.title}</b>
            <small>
              {round.is_additional ? "neizšķirtam" : `${round.points} p · ${Number(round.answer_time)} s${round.is_test ? " · tests" : ""}`}
            </small>
          </button>
          <ol>
            {outline.questions
              .filter((q) => q.round_id === round.id)
              .map((q, i) => (
                <li key={q.id} data-current={state.started && state.question?.id === q.id}>
                  <button
                    type="button"
                    disabled={!state.started || round.is_additional || round.is_test}
                    onClick={() => jump({ question_id: q.id }, `jautājumu "${q.title}"`)}
                  >
                    <i>{i + 1}</i>
                    <span>{q.title}</span>
                    {q.image_url && <ImageIcon aria-label="Attēls" />}
                    {q.audio_url && <Music aria-label="Skaņa" />}
                    {q.video_url && <Film aria-label="Video" />}
                    {!!q.is_text_answer && <FileText aria-label="Rakstiska atbilde" />}
                  </button>
                </li>
              ))}
          </ol>
        </li>
      );
    })}
  </ol>
);

const Seconds = ({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) => (
  <label className="cr-setting">
    <span>{label}</span>
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">gaidīt mani</option>
      {Array.from(new Set([3, 5, 8, 10, 15, 20, 30, 60, ...(value ? [value] : [])]))
        .sort((a, b) => a - b)
        .map((s) => (
          <option key={s} value={s}>pēc {s} s</option>
        ))}
    </select>
  </label>
);

const PlayerRow = ({
  player, answering, selected, onSelect, onPoints,
}: {
  player: HostPlayer; answering: boolean; selected: boolean; onSelect: () => void; onPoints: (amount: number) => void;
}) => (
  <li data-out={player.out} data-selected={selected}>
    <label>
      <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Izvēlēties ${player.name}`} />
      <span>
        <b>{player.name}</b>
        <small data-right={player.answer?.correct} data-wrong={player.answer && !player.answer.correct}>
          {player.out
            ? "diskvalificēts"
            : player.answer
            ? player.answer.text || "–"
            : answering && player.expected
            ? player.answered
              ? "pabeidza"
              : player.progress !== null
              ? `atbildēti ${player.progress}`
              : "domā…"
            : ""}
        </small>
      </span>
    </label>
    <div className="cr-points">
      <button type="button" aria-label={`Atņemt punktu: ${player.name}`} onClick={() => onPoints(-1)}><Minus /></button>
      <strong>{player.points}</strong>
      <button type="button" aria-label={`Pielikt punktu: ${player.name}`} onClick={() => onPoints(1)}><Plus /></button>
    </div>
  </li>
);

export const ControlRoom = () => {
  const { instanceId } = useParams();
  const api = useHost(instanceId!);
  const { host, act, refresh, online } = api;
  useAutopilot(api);
  const [outline, setOutline] = useState<Outline>();
  const [selected, setSelected] = useState<string[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [tab, setTab] = useState<"players" | "outline">("players");
  // The audience view fills this page, as on a projector. On a small screen the host sees the controls.
  const [present, setPresent] = useState(() => window.innerWidth >= 1080);
  const busy = useRef(false);
  const navigate = useNavigate();
  const showToast = useToast();
  const confirm = useConfirmation();
  const now = useServerNow(host?.state, 250)();

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const { ok, data } = await hostCall(`instance-game/${instanceId}`);
      if (stop) return;
      if (ok) setOutline({ rounds: data.game.rounds, questions: data.game.questions });
      else setTimeout(load, 5000);
    };
    load();
    return () => {
      stop = true;
    };
  }, [instanceId]);

  const run = async (action: string, data: Record<string, unknown> = {}) => {
    if (busy.current) return;
    busy.current = true;
    const error = await act(action, data);
    busy.current = false;
    if (error) showToast(false, error);
  };

  const state = host?.state;
  const answering = state?.phase === "question" || state?.phase === "tiebreak";
  const next = () => {
    if (!state || state.phase === "finished") return;
    if (state.phase === "lobby" && present && !document.fullscreenElement)
      document.documentElement.requestFullscreen?.().catch(() => {});
    run(state.phase === "lobby" ? "start" : "next", { version: state.version });
  };
  const previous = () => state?.started && run("previous", { version: state.version });
  const togglePause = () => state?.started && run(state.paused_at ? "resume" : "pause");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || target.closest("input,select,textarea,button,a,[role=dialog]")) return;
      if (e.key === "ArrowRight" || e.key === " ") next();
      else if (e.key === "ArrowLeft") previous();
      else if (e.key.toLowerCase() === "p") togglePause();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const players = useMemo(
    () => [...(host?.players ?? [])].sort((a, b) => Number(a.out) - Number(b.out) || b.points - a.points || a.name.localeCompare(b.name, "lv")),
    [host?.players]
  );

  if (!host || !state) return <div className="cr-loading">{online ? "Ielādē spēli…" : "Nav savienojuma ar serveri. Mēģinām vēlreiz…"}</div>;

  const secret = outline?.questions.find((q) => q.id === state.question?.id)?.answers.filter((a) => a.is_correct).map((a) => a.text).join(" / ");
  const chosen = players.filter((p) => selected.includes(p.id));
  const seconds = state.next_at === null ? null : Math.max(0, Math.ceil((state.next_at - now) / 1000));
  const settings = (change: Partial<FlowSettings>) => run("settings", { settings: { ...host.settings, ...change } });

  const jump = async (data: object, text: string) => {
    if (await confirm(`Pāriet uz ${text}?`)) run("goto", data as Record<string, unknown>);
  };
  const points = async (player: HostPlayer, amount: number) => {
    const { ok, error } = await hostCall("adjust-points", "POST", { player_id: player.id, amount });
    if (!ok) showToast(false, error);
    refresh();
  };
  const withChosen = async (path: string, question?: string) => {
    if (question && !(await confirm(question))) return;
    const ids = chosen.map((p) => p.id).join(",");
    const { ok, error } = path === "delete"
      ? await hostCall(`players/${ids}`, "DELETE")
      : await hostCall(path, "POST", { player_ids: ids });
    if (!ok) return showToast(false, error);
    setSelected([]);
    refresh();
  };
  const copyCode = () =>
    navigator.clipboard?.writeText(`${window.location.origin}/?kods=${state.code}`)
      .then(() => showToast(true, "Saite nokopēta"))
      .catch(() => showToast(false, "Neizdevās nokopēt saiti."));
  const end = async () => {
    if (await confirm("Beigt spēli visiem? Atsākt to vairs nevarēs.")) run("end");
  };

  const transport = (
        <div className="cr-transport">
          <button type="button" className="btn" onClick={previous} disabled={!state.started || state.phase === "lobby"} title="Iepriekšējais (←)">
            <SkipBack /> <span>Atpakaļ</span>
          </button>
          <button type="button" className="btn" onClick={togglePause} disabled={!state.started || state.phase === "finished"} title="Pauze (P)">
            {state.paused_at ? <Play /> : <Pause />} <span>{state.paused_at ? "Turpināt" : "Pauze"}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary cr-next"
            onClick={next}
            disabled={state.phase === "finished" || state.ended || (state.phase === "lobby" && players.length < 2)}
            title="Tālāk (→ vai atstarpe)"
          >
            {nextLabel(state, outline)}
            {seconds !== null && !answering && <em>{seconds}</em>}
            <ChevronRight />
          </button>
        </div>
  );
  const tools = (
    <>
          {answering && !state.buzzers.on && (
            <button type="button" className="chip" onClick={() => run("add-time", { seconds: 15 })}><TimerIcon /> +15 s</button>
          )}
          {state.started && ["question", "reveal", "tiebreak"].includes(state.phase) && !state.round?.is_test && (
            <button type="button" className="chip" aria-pressed={state.buzzers.on} onClick={() => run(state.buzzers.on ? "buzzers-off" : "buzzers-on")}>
              {state.buzzers.on ? <BellOff /> : <Bell />} {state.buzzers.on ? "Izslēgt zummerus" : "Zummeri"}
            </button>
          )}
    </>
  );
  const judge = (
            <div>
              <button type="button" className="btn btn-right" disabled={!state.buzzers.player} onClick={() => run("buzz-right")}><Check /> Pareizi{state.round ? ` +${state.round.points}` : ""}</button>
              <button type="button" className="btn btn-wrong" disabled={!state.buzzers.player} onClick={() => run("buzz-wrong")}><X /> Nepareizi</button>
              <button type="button" className="btn" onClick={() => run("buzzers-clear")}><Undo2 /> Notīrīt</button>
            </div>
  );
  const showPanel = () => {
    setPresent(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };

  if (present)
    return (
      <div className="present">
        {!online && <p className="pl-banner">Nav savienojuma. Mēģinām vēlreiz…</p>}
        <div className="present-stage">
          <Stage host={host} />
        </div>
        <footer className="present-bar">
          <button type="button" className="btn btn-quiet" onClick={showPanel}>
            <PanelsTopLeft /> Vadības panelis
          </button>
          {state.buzzers.player ? judge : tools}
          {state.ended ? (
            <button type="button" className="btn btn-primary" onClick={() => navigate("/admin/games")}>Aizvērt spēli</button>
          ) : (
            transport
          )}
        </footer>
      </div>
    );

  return (
    <div className="cr">
      <header className="cr-top">
        <Link to="/admin/games" className="icon-btn" aria-label="Uz spēļu sarakstu"><ArrowLeft /></Link>
        <Logo />
        <h1>{state.title}</h1>
        <button type="button" className="cr-code" onClick={copyCode} title="Kopēt saiti spēlētājiem">
          <small>Kods</small> {state.code} <Copy />
        </button>
        <button type="button" className="btn btn-primary" aria-label="Rādīt šeit" onClick={() => setPresent(true)}>
          <Presentation /> <span>Rādīt šeit</span>
        </button>
        <button type="button" className="btn btn-gold cr-window" title="Atver otrā logā televizoram vai projektoram" onClick={() => window.open(`/admin/screen/${instanceId}`, `screen-${instanceId}`, "popup,width=1280,height=720")}>
          <Monitor /> <span>Otrs logs</span>
        </button>
        {state.ended ? (
          <button type="button" className="btn" onClick={() => navigate("/admin/games")}>Aizvērt</button>
        ) : (
          <button type="button" className="btn btn-quiet" aria-label="Beigt spēli" onClick={end}>Beigt <span>spēli</span></button>
        )}
      </header>
      {!online && <p className="pl-banner">Nav savienojuma. Mēģinām vēlreiz…</p>}

      <div className="cr-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "players"} onClick={() => setTab("players")}>Spēlētāji ({players.length})</button>
        <button type="button" role="tab" aria-selected={tab === "outline"} onClick={() => setTab("outline")}>Spēles gaita</button>
      </div>

      <aside className="cr-left" data-tab={tab === "outline"}>
        <h2>Spēles gaita</h2>
        <p>Uzklikšķini, lai pārietu uzreiz.</p>
        {outline && <Outline outline={outline} state={state} jump={jump} />}
      </aside>

      <section className="cr-center">
        <div className="cr-preview">
          <Stage host={host} preview />
        </div>

        <div className="cr-status">
          <p>
            <b>{phaseName(state)}</b>
            {state.round && state.phase !== "finished" && <span>{state.round.title}{state.question?.number ? `, ${state.question.number}. jautājums no ${state.round.question_count}` : ""}</span>}
          </p>
          {answering && !state.buzzers.on && host.expected > 0 && (
            <p><span>Atbildēja {host.answered} no {host.expected}</span><meter min={0} max={host.expected} value={host.answered} aria-label="Cik spēlētāju atbildēja" /></p>
          )}
        </div>

        <div className="cr-dock">
          {state.buzzers.on && (
            <div className="cr-buzz">
              <p>{state.buzzers.player ? <><b>{state.buzzers.player.name}</b> nospieda pirmais</> : "Gaidām, kurš nospiedīs pirmais…"}</p>
              {judge}
            </div>
          )}
          {transport}
        </div>
        {state.phase === "lobby" && players.length < 2 && (
          <p className="cr-hint">Spēli var sākt, kad pievienojušies vismaz divi spēlētāji. Spied "Rādīt šeit", lai visi redz kodu.</p>
        )}

        <div className="cr-tools">
          <button type="button" className="chip" aria-pressed={state.auto} onClick={() => run("settings", { auto_mode: !state.auto })}>
            <Zap /> {state.auto ? "Turpinās pati" : "Vadu pats"}
          </button>
          <button type="button" className="chip" aria-expanded={showSettings} onClick={() => setShowSettings(!showSettings)}>
            <Settings2 /> Kad turpināt
          </button>
          {tools}
        </div>

        {showSettings && (
          <div className="cr-settings">
            <label className="cr-check">
              <input type="checkbox" checked={host.settings.on_all_answered} onChange={(e) => settings({ on_all_answered: e.target.checked })} />
              Atklāt atbildi, kad visi atbildējuši
            </label>
            <label className="cr-check">
              <input type="checkbox" checked={host.settings.on_time_up} onChange={(e) => settings({ on_time_up: e.target.checked })} />
              Atklāt atbildi, kad beidzas laiks
            </label>
            <Seconds label="No atbildes uz nākamo jautājumu" value={host.settings.reveal_seconds} onChange={(v) => settings({ reveal_seconds: v })} />
            <Seconds label="No rezultātiem uz nākamo kārtu" value={host.settings.standings_seconds} onChange={(v) => settings({ standings_seconds: v })} />
            <Seconds label="No kārtas nosaukuma uz jautājumu" value={host.settings.intro_seconds} onChange={(v) => settings({ intro_seconds: v })} />
          </div>
        )}

        {secret && answering && <p className="cr-secret"><small>Redzi tikai tu</small> Pareizā atbilde: <b>{secret}</b></p>}
      </section>

      <aside className="cr-right" data-tab={tab === "players"}>
        <h2>
          <Users /> Spēlētāji
          <span>{answering && !state.buzzers.on ? `atbildēja ${host.answered}/${host.expected}` : players.length}</span>
        </h2>
        {players.length === 0 && <p>Vēl neviens nav pievienojies.</p>}
        <ul>
          {players.map((p) => (
            <PlayerRow
              key={p.id}
              player={p}
              answering={answering && !state.buzzers.on}
              selected={selected.includes(p.id)}
              onSelect={() => setSelected((old) => (old.includes(p.id) ? old.filter((id) => id !== p.id) : [...old, p.id]))}
              onPoints={(amount) => points(p, amount)}
            />
          ))}
        </ul>
        {chosen.length > 0 && (
          <div className="cr-actions">
            <button type="button" className="chip" disabled={!state.started || chosen.filter((p) => !p.out).length < 2} onClick={() => { run("tiebreak", { player_ids: chosen.map((p) => p.id) }); setSelected([]); }}>
              <Scale /> Neizšķirts
            </button>
            {chosen.some((p) => !p.out) && <button type="button" className="chip" onClick={() => withChosen("disqualify-player", "Diskvalificēt izvēlētos?")}><Ban /> Diskvalificēt</button>}
            {chosen.some((p) => p.out) && <button type="button" className="chip" onClick={() => withChosen("requalify-player")}><Undo2 /> Atgriezt</button>}
            <button type="button" className="chip" onClick={() => withChosen("delete", "Dzēst izvēlētos spēlētājus un viņu punktus?")}><Trash2 /> Dzēst</button>
          </div>
        )}
        {chosen.length === 0 && players.length > 1 && <p className="cr-hint">Atzīmē spēlētājus, lai uzdotu papildjautājumu vai diskvalificētu.</p>}
      </aside>
    </div>
  );
};
