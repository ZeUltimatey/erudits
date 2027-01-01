import { useNavigate } from "react-router-dom";
import { constants } from "../../../constants";
import { v4 as uuid } from "uuid";
import { hostFetch } from "../../../game/useHost";
import { useToast } from "../../universal/Toast";
import { AdminGameTableItem } from "../ui/table/AdminGameTableItem";
import { LogOut, Plus } from "lucide-react";
import { Logo, Owl } from "../../../game/Art";
import { useEffect, useState } from "react";
import { IGame } from "../interface/IGame";
import { ActivationModal } from "../ui/ActivationModal";

export const AdminGames = () => {
  const [games, setGames] = useState<IGame[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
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
    const response = await fetch(`${constants.baseApiUrl}/auth/logout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${localStorage.getItem(
          constants.localStorage.TOKEN
        )}`,
      },
    });

    if (response.ok) {
      localStorage.removeItem(constants.localStorage.TOKEN);
      navigate("/");
    }
    setIsLoading(false);
  };

  const createGame = async () => {
    setIsLoading(true);
    try {
      const response = await hostFetch("games", "POST", {
        id: uuid(),
        title: `Spēle nr. ${(games?.length ?? 0) + 1}`,
        description: "",
        user_id: "me", // The server puts in the signed-in user.
      });
      if (!response.ok) throw new Error();
      navigate(`/admin/games/${(await response.json()).game.id}`);
    } catch {
      showToast(false, "Neizdevās izveidot spēli. Mēģini vēlreiz.");
      setIsLoading(false);
    }
  };

  const fetchGames = async () => {
    const response = await fetch(`${constants.baseApiUrl}/games`, {
      method: "get",
      headers: {
        Authorization: `Bearer ${localStorage.getItem(
          constants.localStorage.TOKEN
        )}`,
      },
    });

    if (response.ok) {
      const data = await response.json();
      setAuthorized(true);
      setGames(data.games);
      return;
    }

    navigate("/admin/login");
  };

  if (!authorized) return <div className="cr-loading">Ielādē spēles…</div>;

  const shown = (games ?? []).filter((game) =>
    game.title.toLocaleLowerCase("lv").includes(search.trim().toLocaleLowerCase("lv"))
  );

  return (
    <div className="games">
      <header className="cr-top">
        <Logo />
        <h1>Manas spēles</h1>
        <button className="btn btn-quiet" disabled={isLoading} onClick={logout}>
          <LogOut /> <span>Iziet</span>
        </button>
        <button className="btn btn-primary" disabled={isLoading} onClick={createGame}>
          <Plus /> Jauna spēle
        </button>
      </header>
      <main>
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
        <ul>
          {shown.map((game) => (
            <AdminGameTableItem
              key={game.id}
              game={game}
              onActivationModalOpen={setSelectedGame}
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
