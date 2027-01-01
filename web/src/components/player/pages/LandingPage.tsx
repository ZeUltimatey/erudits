import { useNavigate } from "react-router-dom";
import InstanceCard from "../../ui/InstanceCard";
import { useEffect, useState } from "react";
import { useToast } from "../../universal/Toast";
import { constants } from "../../../constants";
import { RotateCcw, Settings2 } from "lucide-react";
import { Backdrop, Logo, Owl } from "../../../game/Art";
import { PlayerLocalStorage } from "../enum/PlayerLocalStorage";
import { IGameSessionStorage } from "../interface/IGameSessionStorage";
import { localizeError } from "../../../localization";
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

  const handleJoin = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setIsLoading(true);
    if (code.length < 3 && !existingGameCode) {
      showToast(false, "Kods nedrīkst būt īsāks par 3 rakstzīmēm");
      setIsLoading(false);
      return;
    }

    await postJoin(code);

    setIsLoading(false);
  };

  const handleJoinExisting = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setIsLoading(true);

    await postJoin(existingGameCode);

    setIsLoading(false);
  };

  const postJoin = async (gameCode: string) => {
    const currentPlayer = JSON.parse(
      localStorage.getItem(PlayerLocalStorage.currentPlayer) ?? "{}"
    );

    const currentGame = JSON.parse(
      localStorage.getItem(PlayerLocalStorage.currentGame) ?? "{}"
    );

    const response = await fetch(`${constants.baseApiUrl}/join`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...playerHeaders(),
      },
      body: JSON.stringify({
        code: gameCode,
        player_id: currentPlayer?.id,
      }),
    });

    const data = await response.json();
    if (response.ok) {
      if (data.id !== currentGame.id) {
        localStorage.removeItem(PlayerLocalStorage.answers);
        localStorage.removeItem(PlayerLocalStorage.currentGame);
        localStorage.removeItem(PlayerLocalStorage.currentPlayer);
      }

      localStorage.setItem(
        PlayerLocalStorage.currentGame,
        JSON.stringify({
          id: data.id,
          end_date: data.end_date,
          title: data.title,
        })
      );

      navigate("/play");
      setIsLoading(false);
      return;
    }

    setIsLoading(false);
    showToast(false, localizeError(data?.error) ?? "Kļūda meklējot spēli");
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
    getInstancesAndPlayerStatus();
    getVersion();
  }, []);

  const getInstancesAndPlayerStatus = async () => {
    const currentInstance = JSON.parse(
      localStorage.getItem(PlayerLocalStorage.currentGame) ?? "{}"
    ) as IGameSessionStorage;

    const currentPlayer = JSON.parse(
      localStorage.getItem(PlayerLocalStorage.currentPlayer) ?? "{}"
    );

    const response = await fetch(`${constants.baseApiUrl}/instance-index`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        instance_id: currentInstance?.id,
        player_id: currentPlayer?.id,
      }),
    });

    if (response.ok) {
      const data = await response.json();
      setGameInstances(data.game_instances);
      setExistingGameCode(data.started_game_code);
      return;
    }
    showToast(false, "Kļūda atlasot pieejamās spēles");
  };

  const getVersion = async () => {
    const response = await fetch(`${constants.baseApiUrl}/version`);

    const data = await response.json();
    setVersion(data.version);
  };

  return (
    <div className="landing">
      <Backdrop />
      <header>
        <Logo />
        <button className="btn btn-quiet" onClick={() => navigate("/admin/games")}>
          <Settings2 /> Vadītājiem
        </button>
      </header>
      <main>
        <div className="landing-join">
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
            <button className="landing-resume" onClick={handleJoinExisting}>
              <RotateCcw /> Tev ir iesākta spēle. <b>Turpināt</b>
            </button>
          )}
        </div>
        <Owl className="landing-owl" />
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
