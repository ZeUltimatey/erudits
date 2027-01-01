import { call, readStored } from "../../../game/api";
import { useNavigate } from "react-router-dom";
import InstanceCard from "../../ui/InstanceCard";
import { useEffect, useState } from "react";
import { useToast } from "../../universal/Toast";
import { RotateCcw, Settings2 } from "lucide-react";
import { Logo, Owl, Terminal } from "../../../game/Art";
import { PlayerLocalStorage } from "../enum/PlayerLocalStorage";
import { playerHeaders } from "../../../playerAuth";

interface IGameInstance {
  title: string;
  description: string;
  code: string;
}

export const LandingPage = () => {
  const navigate = useNavigate();
  // The QR code on the main screen carries the game code.
  const [code, setCode] = useState(() =>
    (new URLSearchParams(window.location.search).get("kods") ?? "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 6)
      .toUpperCase()
  );
  const showToast = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [existingGameCode, setExistingGameCode] = useState("");
  const [gameInstances, setGameInstances] = useState<IGameInstance[]>([]);
  const [version, setVersion] = useState<string>();

  const handleJoin = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (code.length < 3) return showToast(false, "Kodā ir vismaz 3 zīmes.");
    postJoin(code);
  };

  const postJoin = async (gameCode: string) => {
    if (isLoading) return;
    setIsLoading(true);
    const { ok, data, error } = await call("join", {
      method: "POST",
      headers: playerHeaders(),
      body: { code: gameCode, player_id: readStored(PlayerLocalStorage.currentPlayer).id },
    });
    setIsLoading(false);
    if (!ok) return showToast(false, error);

    if (data.id !== readStored(PlayerLocalStorage.currentGame).id) {
      localStorage.removeItem(PlayerLocalStorage.answers);
      localStorage.removeItem(PlayerLocalStorage.currentPlayer);
    }
    localStorage.setItem(
      PlayerLocalStorage.currentGame,
      JSON.stringify({ id: data.id, end_date: data.end_date, title: data.title })
    );
    navigate("/play");
  };

  const setCodeValue = (e: {
    target: {
      value: string;
    };
  }) => {
    if (
      e.target.value === "" ||
      (/^[a-zA-Z0-9]+$/.test(e.target.value) && e.target.value.length <= 6)
    ) {
      setCode(e.target.value.toUpperCase());
    }
  };

  useEffect(() => {
    call("instance-index", {
      method: "POST",
      body: {
        instance_id: readStored(PlayerLocalStorage.currentGame).id,
        player_id: readStored(PlayerLocalStorage.currentPlayer).id,
      },
    }).then(({ ok, data, error }) => {
      if (!ok) return showToast(false, error);
      setGameInstances(data.game_instances ?? []);
      setExistingGameCode(data.started_game_code);
    });
    call("version").then(({ data }) => setVersion(data.version));
  }, []);

  return (
    <div className="landing">
      <header>
        <Logo />
        <button className="btn btn-quiet" onClick={() => navigate("/admin/games")}>
          <Settings2 /> Vadītājiem
        </button>
      </header>
      <main>
        <div className="landing-join">
          <p className="prompt">$ erudīts --spēlēt</p>
          <h1>Cik daudz tu zini?</h1>
          <p>Ievadi kodu no lielā ekrāna un spēlē līdzi savā telefonā vai datorā.</p>
          <form onSubmit={handleJoin}>
            <label htmlFor="code">Spēles kods</label>
            <div>
              <input
                id="code"
                placeholder="ABC123"
                autoComplete="off"
                autoCapitalize="characters"
                value={code}
                onChange={setCodeValue}
              />
              <button className="btn btn-primary" disabled={isLoading}>
                {isLoading ? "Meklē…" : "Spēlēt"}
              </button>
            </div>
          </form>
          {!!existingGameCode && (
            <button className="landing-resume" onClick={() => postJoin(existingGameCode)}>
              <RotateCcw /> Tev ir iesākta spēle. <b>Turpināt</b>
            </button>
          )}
        </div>
        <Terminal className="landing-window" title="erudits.sh">
          <Owl className="landing-owl" />
          <ol>
            <li>ievadi kodu</li>
            <li>atbildi telefonā</li>
            <li>uzvari</li>
          </ol>
        </Terminal>
      </main>
      {!!gameInstances.length && (
        <section>
          <h2>Spēles, kas gaida spēlētājus</h2>
          <div>
            {gameInstances.map((instance) => (
              <InstanceCard key={instance.code} {...instance} postJoin={postJoin} />
            ))}
          </div>
        </section>
      )}
      <footer>{version && version !== "unknown" ? `Erudīts ${version}` : "Erudīts"}</footer>
    </div>
  );
};
