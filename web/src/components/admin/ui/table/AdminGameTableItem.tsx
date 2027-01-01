import { Copy, Gamepad2, Pencil, Play, Trash2 } from "lucide-react";
import { IGame } from "../../interface/IGame";
import { constants } from "../../../../constants";
import { useToast } from "../../../universal/Toast";
import { useConfirmation } from "../../../universal/ConfirmationWindowContext";
import { useNavigate } from "react-router-dom";
import { localizeError, localizeSuccess } from "../../../../localization";

export const AdminGameTableItem = ({
  game,
  onActivationModalOpen,
}: {
  game: IGame;
  onActivationModalOpen: (game: IGame) => void;
}) => {
  const showToast = useToast();
  const confirm = useConfirmation();
  const navigate = useNavigate();

  const openEditor = async () => {
    if (!!game.activeGameInstance) {
      return;
    }


    navigate("/admin/games/" + game.id);
  };

  const gameAction = async () => {
    if (game.activeGameInstance) {
      navigate("/admin/panel/" + game.activeGameInstance);
      return;
    }
    onActivationModalOpen(game);
  };

  const deleteGame = async () => {
    if (!!game.activeGameInstance) {
      return;
    }
    if (await confirm(`Dzēst spēli ${game.title}?`)) {
      const response = await fetch(`${constants.baseApiUrl}/games/${game.id}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem(
            constants.localStorage.TOKEN
          )}`,
        },
      });
      if (response.ok) {
        const data = await response.json();
        showToast(true, localizeSuccess(data.message));
        setTimeout(() => window.location.reload(), 1000);
      } else {
        const data = await response.json();
        showToast(true, localizeError(data?.message) ?? "Sistēmas kļūda");
      }
    }
    return;
  };

  const duplicateGame = async () => {
    if (!!game.activeGameInstance) {
      return;
    }
    if (await confirm(`Kopēt spēli ${game.title}?`)) {
      const response = await fetch(
        `${constants.baseApiUrl}/duplicate-game/${game.id}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem(
              constants.localStorage.TOKEN
            )}`,
          },
        }
      );
      if (response.ok) {
        const data = await response.json();
        showToast(true, localizeSuccess(data.message));
        setTimeout(() => window.location.reload(), 1000);
      } else {
        const data = await response.json();
        showToast(true, localizeError(data?.message) ?? "Sistēmas kļūda");
      }
    }
    return;
  };

  const active = !!game.activeGameInstance;
  const locked = active ? "Vispirms beidz aktīvo spēli" : undefined;
  return (
    <li className="game-card" data-active={active}>
      <div>
        <h2>{game.title}</h2>
        <p>{game.description}</p>
        <small>
          {game.roundCount} kārtas · {game.questionCount} jautājumi ·{" "}
          {game.last_activation ? `spēlēta ${game.last_activation.slice(0, 10)}` : "vēl nav spēlēta"}
        </small>
      </div>
      <div className="game-card-actions">
        <button className="icon-btn" aria-label="Labot spēli" title={locked ?? "Labot"} disabled={active} onClick={openEditor}><Pencil /></button>
        <button className="icon-btn" aria-label="Kopēt spēli" title={locked ?? "Kopēt"} disabled={active} onClick={duplicateGame}><Copy /></button>
        <button className="icon-btn" aria-label="Dzēst spēli" title={locked ?? "Dzēst"} disabled={active} onClick={deleteGame}><Trash2 /></button>
        <button className={`btn ${active ? "btn-gold" : "btn-primary"}`} onClick={gameAction}>
          {active ? <><Gamepad2 /> Vadīt spēli</> : <><Play /> Sākt</>}
        </button>
      </div>
    </li>
  );
};
