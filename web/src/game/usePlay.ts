import { useCallback, useRef, useState } from "react";
import { constants } from "../constants";
import { playerHeaders } from "../playerAuth";
import { PlayerLocalStorage } from "../components/player/enum/PlayerLocalStorage";
import { useLiveGame } from "./connection";
import { GameState, Me } from "./types";

const read = (key: string) => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
  } catch {
    return {};
  }
};

const post = (path: string, body: unknown) =>
  fetch(`${constants.baseApiUrl}/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...playerHeaders(),
    },
    body: JSON.stringify(body),
  });

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** One player's view of the game they joined. */
export const usePlay = () => {
  const [game] = useState<{ id?: string; title?: string }>(() =>
    read(PlayerLocalStorage.currentGame)
  );
  const [playerId, setPlayerId] = useState<string | undefined>(
    () => read(PlayerLocalStorage.currentPlayer).id
  );
  const [state, setState] = useState<GameState>();
  const [me, setMe] = useState<Me>();
  const [online, setOnline] = useState(true);
  const [gone, setGone] = useState(false);
  const version = useRef(-1);
  // Answers on their way to the server, shown as given meanwhile.
  const sending = useRef<Record<string, string>>({});
  const busy = useRef(false);
  const again = useRef(false);

  const accept = (next: GameState) => {
    if (next.version < version.current) return false;
    version.current = next.version;
    setState(next);
    return true;
  };

  const refresh = useCallback(async () => {
    if (!game.id || !playerId) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      const response = await fetch(
        `${constants.baseApiUrl}/play-state/${game.id}`,
        { headers: { Accept: "application/json", ...playerHeaders() } }
      );
      if (response.ok) {
        const data = await response.json();
        if (accept(data.state)) {
          setMe({
            ...data.me,
            answers: { ...data.me.answers, ...sending.current },
          });
        } else {
          again.current = true;
        }
      } else if (response.status === 403 || response.status === 404) {
        setGone(true);
      }
      setOnline(true);
    } catch {
      setOnline(false);
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        setTimeout(refresh, 300);
      }
    }
  }, [game.id, playerId]);

  useLiveGame(
    game.id && playerId
      ? {
          [`game.${game.id}`]: {
            ".state": (next: GameState) => {
              // A whole class gets this at once, so spread the questions back.
              if (accept(next)) setTimeout(refresh, Math.random() * 500);
            },
          },
          [`player.${playerId}`]: { ".player-event": refresh },
        }
      : null,
    refresh,
    60_000
  );

  const join = async (name: string) => {
    const response = await post("create-player", {
      player_name: name,
      instance_id: game.id,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return data.error === "Player already exists."
        ? "Šāds vārds jau ir aizņemts. Izvēlies citu."
        : data.error ?? "Neizdevās pievienoties. Mēģini vēlreiz.";
    }
    localStorage.setItem(
      PlayerLocalStorage.currentPlayer,
      JSON.stringify({ id: data.id, name, token: data.token })
    );
    setPlayerId(data.id);
    return null;
  };

  /** Sends an answer, trying again if the signal drops. Returns an error text or null. */
  const answer = async (questionId: string, value: string) => {
    sending.current[questionId] = value;
    setMe((old) => old && { ...old, answers: { ...old.answers, [questionId]: value } });
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        if (sending.current[questionId] !== value) return null; // Changed meanwhile.
        try {
          const response = await post("player-answers", {
            player_id: playerId,
            question_id: questionId,
            round_id: state?.round?.id,
            answer: value,
          });
          if (response.ok) return null;
          if (response.status < 500 && response.status !== 429)
            return "Atbilde vairs netika pieņemta.";
        } catch {
          setOnline(false);
        }
        await wait(700 * (attempt + 1));
      }
      return "Neizdevās nosūtīt atbildi. Pārbaudi internetu.";
    } finally {
      if (sending.current[questionId] === value) {
        delete sending.current[questionId];
        refresh();
      }
    }
  };

  const finish = async () => {
    setMe((old) => old && { ...old, finished: true });
    await post("player-finish-round", { player_id: playerId }).catch(() => {});
    refresh();
  };

  const buzz = async () => {
    setMe((old) => old && { ...old, buzzer_enabled: false });
    await post("buzz", {
      player_id: playerId,
      instance_id: game.id,
      buzzed_at: Date.now(),
    }).catch(() => {});
    refresh();
  };

  const leave = () => {
    localStorage.removeItem(PlayerLocalStorage.currentGame);
    localStorage.removeItem(PlayerLocalStorage.currentPlayer);
    localStorage.removeItem(PlayerLocalStorage.answers);
    window.location.assign("/");
  };

  return { game, playerId, state, me, online, gone, join, answer, finish, buzz, leave };
};
