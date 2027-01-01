import { useEffect, useState } from "react";
import { constants } from "../../../constants";
import { IGame } from "../interface/IGame";
import { useToast } from "../../universal/Toast";
import { useNavigate } from "react-router-dom";
import { localizeError } from "../../../localization";

// No letters and digits that look alike on a projector.
const randomCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(4)),
    (n) => "ABCDEFGHJKLMNPRSTUVZ23456789"[n % 28]
  ).join("");

export const ActivationModal = ({
  game,
  onClose,
}: {
  game: IGame;
  onClose: () => void;
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [code, setCode] = useState(randomCode);
  const navigate = useNavigate();
  const [privateGame, setPrivateGame] = useState(false);
  const [expiryDate, setExpiryDate] = useState(new Date());
  const showToast = useToast();

  const getTomorrow = () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow;
  };

  useEffect(() => {
    setExpiryDate(getTomorrow());
  }, []);

  const handleConfirm = async () => {
    setIsLoading(true);
    if (code.length < 3) {
      showToast(false, "Kods nedrīkst būt īsāks par 3 rakstzīmēm");
      setIsLoading(false);
      return;
    }

    const response = await fetch(`${constants.baseApiUrl}/activate`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${localStorage.getItem(
          constants.localStorage.TOKEN
        )}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        code: code,
        private: privateGame,
        game_id: game.id,
        end_date: expiryDate.toISOString().split("T")[0],
      }),
    });

    const data = await response.json();
    setIsLoading(false);
    if (response.ok) {
      navigate(`/admin/panel/${data.id}`);
    } else {
      showToast(false, localizeError(data.message));
    }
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

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Sākt spēli">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleConfirm();
        }}
      >
        <h2>Sākt spēli</h2>
        <p>{game.title}</p>
        <label htmlFor="code">Kods, ar ko spēlētāji pievienosies</label>
        <input id="code" className="modal-code" autoComplete="off" value={code} onChange={setCodeValue} />
        <label htmlFor="expiryDate">Aktīva līdz</label>
        <input
          id="expiryDate"
          min={getTomorrow().toISOString().split("T")[0]}
          type="date"
          value={expiryDate.toISOString().split("T")[0]}
          onChange={(e) => {
            if (e.target.valueAsDate) setExpiryDate(e.target.valueAsDate);
          }}
        />
        <label className="cr-check">
          <input type="checkbox" checked={privateGame} onChange={() => setPrivateGame(!privateGame)} />
          Nerādīt sākumlapā (pievienoties var tikai ar kodu)
        </label>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={isLoading} onClick={() => onClose()}>Atcelt</button>
          <button className="btn btn-primary" disabled={isLoading}>{isLoading ? "Atver…" : "Atvērt spēli"}</button>
        </div>
      </form>
    </div>
  );
};
