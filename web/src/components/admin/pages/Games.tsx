import { useNavigate } from "react-router-dom";
import { constants } from "../../../constants";
import { v4 as uuid } from "uuid";
import { hostCall } from "../../../game/api";
import { useToast } from "../../universal/Toast";
import { AdminGameTableItem } from "../ui/table/AdminGameTableItem";
import { LogOut, Plus } from "lucide-react";
import { Logo, Owl } from "../../../game/Art";
import { useEffect, useState } from "react";
import { IGame } from "../interface/IGame";
import { count } from "../../../game/words";
import { ActivationModal } from "../ui/ActivationModal";

export const AdminGames = () => {
  const [games, setGames] = useState<IGame[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [failed, setFailed] = useState("");
  const [search, setSearch] = useState("");
  const [selectedGame, setSelectedGame] = useState<IGame | null>(null);
  const [authorized, setAuthorized] = useState(false);

  const navigate = useNavigate();
  const showToast = useToast();
  useEffect(() => {
    fetchGames();
  }, []);

  const logout = async () => {
    setIsLoading(true);
    const { ok, status, error } = await hostCall("auth/logout", "POST");
    setIsLoading(false);
    if (!ok && status !== 401) return showToast(false, error);
    localStorage.removeItem(constants.localStorage.TOKEN);
    navigate("/");
  };

  const createGame = async () => {
    setIsLoading(true);
    const { ok, data, error } = await hostCall("games", "POST", {
      id: uuid(),
      title: `Spēle nr. ${(games?.length ?? 0) + 1}`,
      description: "",
      user_id: "me", // The server puts in the signed-in user.
    });
    setIsLoading(false);
    if (ok) navigate(`/admin/games/${data.game.id}`);
    else showToast(false, error);
  };

  const fetchGames = async () => {
    setFailed("");
    const { ok, status, data, error } = await hostCall("games");
    if (status === 401) return navigate("/admin/login");
    if (!ok) return setFailed(error);
    setAuthorized(true);
    setGames(data.games);
  };

  if (failed)
    return (
      <div className="cr-loading">
        <p>{failed}</p>
        <button className="btn btn-primary" onClick={fetchGames}>Mēģināt vēlreiz</button>
      </div>
    );
  if (!authorized) return <div className="cr-loading">Ielādē spēles…</div>;

  // A game that is being played comes first.
  const shown = (games ?? [])
    .filter((game) => game.title.toLocaleLowerCase("lv").includes(search.trim().toLocaleLowerCase("lv")))
    .sort((a, b) => Number(!!b.activeGameInstance) - Number(!!a.activeGameInstance));
  const running = (games ?? []).filter((game) => game.activeGameInstance).length;
  const questions = (games ?? []).reduce((sum, game) => sum + Number(game.questionCount ?? 0), 0);

  return (
    <div className="games">
      <header className="cr-top">
        <Logo />
        <span className="cr-top-gap" />
        <button className="btn btn-quiet" disabled={isLoading} onClick={logout}>
          <LogOut /> <span>Iziet</span>
        </button>
      </header>
      <main>
        <div className="games-head">
          <div>
            <h1>Manas spēles</h1>
            <p>
              {count(games?.length ?? 0, "spēle", "spēles")} · {count(questions, "jautājums", "jautājumi")}
              {running > 0 && <b> · {running} notiek tagad</b>}
            </p>
          </div>
          <button className="btn btn-primary btn-big" disabled={isLoading} onClick={createGame}>
            <Plus /> Jauna spēle
          </button>
        </div>
        {(games?.length ?? 0) > 5 && (
          <input
            type="search"
            aria-label="Meklēt spēli"
            placeholder="Meklēt spēli"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        {games?.length === 0 && (
          <div className="games-empty">
            <Owl mood="think" />
            <p>Te vēl nav nevienas spēles. Izveido pirmo!</p>
          </div>
        )}
        {games?.length !== 0 && shown.length === 0 && <p className="games-none">Nevienas spēles ar šādu nosaukumu nav.</p>}
        <ul>
          {shown.map((game) => (
            <AdminGameTableItem
              key={game.id}
              game={game}
              onActivationModalOpen={setSelectedGame}
              onChanged={fetchGames}
            />
          ))}
        </ul>
      </main>
      {selectedGame && (
        <ActivationModal game={selectedGame} onClose={() => setSelectedGame(null)} />
      )}
    </div>
  );
};
