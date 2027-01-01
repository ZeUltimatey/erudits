import { hostCall } from "../../../../game/api";
import { CalendarDays, CircleHelp, Copy, Gamepad2, Layers, Pencil, Play, Trash2 } from "lucide-react";
import { count } from "../../../../game/words";
import { IGame } from "../../interface/IGame";
import { useToast } from "../../../universal/Toast";
import { useConfirmation } from "../../../universal/ConfirmationWindowContext";
import { useNavigate } from "react-router-dom";

export const AdminGameTableItem = ({
  game,
  onActivationModalOpen,
  onChanged,
}: {
  game: IGame;
  onActivationModalOpen: (game: IGame) => void;
  onChanged: () => void;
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
    if (!(await confirm(`Dzēst spēli "${game.title}"? To vairs nevarēs atgūt.`))) return;
    const { ok, error } = await hostCall(`games/${game.id}`, "DELETE");
    showToast(ok, ok ? "Spēle izdzēsta" : error);
    if (ok) onChanged();
  };

  const duplicateGame = async () => {
    if (!(await confirm(`Kopēt spēli "${game.title}"?`))) return;
    const { ok, error } = await hostCall(`duplicate-game/${game.id}`, "POST");
    showToast(ok, ok ? "Spēle nokopēta" : error);
    if (ok) onChanged();
  };

  const active = !!game.activeGameInstance;
  const locked = active ? "Vispirms beidz aktīvo spēli" : undefined;
  return (
    <li className="game-card" data-active={active}>
      <div>
        {active && <strong className="game-live">Notiek tagad</strong>}
        <h2>{game.title}</h2>
        {game.description && <p>{game.description}</p>}
        <ul className="game-facts">
          <li><Layers /> {count(Number(game.roundCount), "kārta", "kārtas")}</li>
          <li><CircleHelp /> {count(Number(game.questionCount), "jautājums", "jautājumi")}</li>
          <li><CalendarDays /> {game.last_activation ? game.last_activation.slice(0, 10).split("-").reverse().join(".") : "vēl nav spēlēta"}</li>
        </ul>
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
