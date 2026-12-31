import {
  ReactNode,
  useContext,
  useState,
  createContext,
  useEffect,
  useRef,
} from "react";
import { PlayerLocalStorage } from "../player/enum/PlayerLocalStorage";
import { constants } from "../../constants";
import { IPlayer } from "../admin/interface/IPlayer";
import echo from "../../useEcho";
import { IGameSessionStorage } from "../player/interface/IGameSessionStorage";
import { useNavigate } from "react-router-dom";
import { IQuestion } from "../admin/interface/IQuestion";
import { IRound } from "../admin/interface/IRound";
import { playerHeaders } from "../../playerAuth";

type PlayerContextType = {
  playerId: string;
  setPlayerId: (playerId: string) => void;
  isDisqualified: boolean;
  setIsDisqualified: (isDisqualified: boolean) => void;
  playerName: string;
  setPlayerName: (playerName: string) => void;
  isReady: boolean;
  setIsReady: (isReady: boolean) => void;
  questions: IQuestion[];
  round: IRound | undefined;
  answers: IAnswerDto[];
  selectedAnswers: Map<string, string> | undefined;
  setSelectedAnswers: (answers: Map<string, string>) => void;
  postAnswers: (questionId: string) => void;
  roundFinished: boolean;
  setRoundFinished: (roundFinished: boolean) => void;
  currentQuestion: IQuestion | undefined;
  setCurrentQuestion: (currentQuestion: IQuestion) => void;
  setChangedAnswer: (changedAnswer: boolean) => void;
  countdownTime: string | undefined;
  selectedQuestionIndex: number;
  setSelectedQuestionIndex: (selectedQuestionIndex: number) => void;
  isTiebreaking: boolean;
  setIsTiebreaking: (isTiebreaking: boolean) => void;
  isBuzzerMode: boolean;
  setBuzzerEnabled: (buzzerEnabled: boolean) => void;
  buzzerEnabled: boolean;
};

const PlayerContext = createContext<PlayerContextType | undefined>(undefined);

export const usePlayer = () => {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error("usePlayer must be used within a PlayerProvider");
  }
  return context;
};

interface IAnswerDto {
  id: string;
  text?: string;
  question_id: string;
}

// Identifies which round, question and start time are open. The API sends the
// start time as UTC without a zone, live updates send it with one.
const gameStateKey = (
  roundId?: string,
  questionId?: string | null,
  startedAt?: string | null
) => {
  const time = startedAt?.replace(" ", "T").slice(0, 19) ?? "";
  return [roundId ?? "", questionId ?? "", time].join("|");
};

const utcToIso = (value: string) =>
  new Date(
    /(Z|[+-]\d\d:\d\d)$/.test(value) ? value : value.replace(" ", "T") + "Z"
  ).toISOString();

// A phone that slept this long may hold a dead connection without knowing it.
const RECONNECT_AFTER_HIDDEN_MS = 10_000;

export const PlayerProvider = ({ children }: { children: ReactNode }) => {
  const [playerId, setPlayerId] = useState<string>("");
  const [isDisqualified, setIsDisqualified] = useState<boolean>(false);
  const [playerName, setPlayerName] = useState<string>("");
  const [isReady, setIsReady] = useState<boolean>(false);
  const [roundFinished, setRoundFinished] = useState<boolean>(false);
  const [instanceId, setInstanceId] = useState<string>("");
  const [questions, setQuestions] = useState<IQuestion[]>([]);
  const [answers, setAnswers] = useState<IAnswerDto[]>([]);
  const [round, setRound] = useState<IRound>();
  const [changedAnswer, setChangedAnswer] = useState<boolean>(false);
  const [currentQuestion, setCurrentQuestion] = useState<IQuestion>();
  const [selectedAnswers, setSelectedAnswers] = useState<Map<string, string>>(
    new Map()
  );
  const [countdownTime, setCountdownTime] = useState<string>();
  const [selectedQuestionIndex, setSelectedQuestionIndex] = useState<number>(0);
  const [isTiebreaking, setIsTiebreaking] = useState<boolean>(false);
  const [isBuzzerMode, setIsBuzzerMode] = useState<boolean>(false);
  const [buzzerEnabled, setBuzzerEnabled] = useState(false);

  const stateKey = useRef("");
  const updateCount = useRef(0);
  const isResyncing = useRef(false);
  const resyncAgain = useRef(false);
  const pendingAnswer = useRef<Promise<unknown>>(Promise.resolve());
  const resyncRef = useRef<() => void>(() => {});
  const isTiebreakingRef = useRef(false);
  isTiebreakingRef.current = isTiebreaking;

  useEffect(() => {
    const player = JSON.parse(
      localStorage.getItem(PlayerLocalStorage.currentPlayer) ?? "{}"
    ) as IPlayer;
    if (player?.id && player.id.length === 36) {
      setPlayerId(player.id);
      fetchPlayer(player.id);
    }

    const storedData = localStorage.getItem(PlayerLocalStorage.answers);
    if (storedData) {
      const parsedData = JSON.parse(storedData);
      const mapData = new Map<string, string>(
        Object.entries(parsedData).map(([key, value]) => [key, value as string])
      );
      setSelectedAnswers(mapData);
    }
  }, []);

  const fetchPlayer = async (id: string) => {
    const response = await fetch(`${constants.baseApiUrl}/player/${id}`, {
      headers: { ...playerHeaders() },
    });
    if (response.ok) {
      const data = await response.json();

      setPlayerId(data.player.id);
      setPlayerName(data.player.player_name);
      setIsDisqualified(data.player.is_disqualified);
      setRoundFinished(data.player.round_finished);
      setIsBuzzerMode(data.instance.buzzers_mode);
      setBuzzerEnabled(data.player.buzzer_enabled);
      setIsReady(true);
      if (data.instance.game_started) {
        navigate("/play/game");
      }
    }
  };

  useEffect(() => {
    const gameSessionStorage = JSON.parse(
      localStorage.getItem(PlayerLocalStorage.currentGame) ?? "{}"
    ) as IGameSessionStorage;

    if (
      gameSessionStorage?.id &&
      (!gameSessionStorage?.end_date ||
        new Date(gameSessionStorage.end_date) > new Date())
    ) {
      setInstanceId(gameSessionStorage.id);
      return;
    }

    localStorage.removeItem(PlayerLocalStorage.currentGame);
    window.location.assign("/");
  }, []);

  useEffect(() => {
    if (instanceId) {
      fetchInfo();
    }
  }, [instanceId]);

  useEffect(() => {
    if (!round?.is_test && !isTiebreaking && !currentQuestion) {
      //fucky wucky
      fetchCurrentQuestion();
    }
    if (round?.is_test) {
      fetchRoundQuestions();
    }
  }, [round]);

  const navigate = useNavigate();

  const fetchInfo = async () => {
    if (!instanceId) return;
    const response = await fetch(
      `${constants.baseApiUrl}/round-info/${instanceId}`,
      { headers: { ...playerHeaders() } }
    );
    if (response.ok) {
      const data = await response.json();
      stateKey.current = gameStateKey(
        data.round?.id,
        data.round?.current_question,
        data.round?.started_at
      );
      setAnswers(data.answers);
      setRound(data.round);
      setCountdownTime(data.round?.started_at);
      setSelectedQuestionIndex(0);
    }
  };

  const fetchRoundQuestions = async () => {
    if (!instanceId) return;
    const response = await fetch(
      `${constants.baseApiUrl}/round-questions/${instanceId}`,
      { headers: { ...playerHeaders() } }
    );
    if (response.ok) {
      const data = await response.json();
      setQuestions(data.questions);
    }
  };

  const fetchCurrentQuestion = async () => {
    if (!instanceId) return;
    const response = await fetch(
      `${constants.baseApiUrl}/current-question/${instanceId}`,
      { headers: { ...playerHeaders() } }
    );
    if (response.ok) {
      const data = await response.json();
      setCurrentQuestion(data.question);
      //fuck. this.
      setCountdownTime(
        new Date(
          new Date(data.started_at).getTime() -
            new Date().getTimezoneOffset() * 60000
        ).toISOString()
      );
    }
  };

  // Live updates sent while this phone was offline or asleep are gone, so ask
  // the server where the game is now and catch up.
  const loadMissedState = async () => {
    const path = window.location.pathname;
    if (!path.startsWith("/play/lobby") && !path.startsWith("/play/game")) {
      return;
    }
    const get = async (url: string) => {
      const response = await fetch(`${constants.baseApiUrl}/${url}`, {
        headers: { ...playerHeaders() },
      });
      return response.ok ? response.json() : null;
    };

    // An answer still being sent decides whether this player is finished.
    await pendingAnswer.current.catch(() => {});
    const updatesBefore = updateCount.current;

    const status = await get(`player/${playerId}`);
    if (!status) return;
    const info = status.instance.game_started
      ? await get(`round-info/${instanceId}`)
      : null;
    const open =
      info && !info.round.is_test
        ? await get(`current-question/${instanceId}`)
        : null;

    // The host moved on while we were asking: what we got may be old already.
    if (
      updateCount.current !== updatesBefore ||
      (open && (open.question?.id ?? null) !== info.round.current_question)
    ) {
      resyncAgain.current = true;
      return;
    }

    setIsDisqualified(!!status.player.is_disqualified);
    setIsBuzzerMode(!!status.instance.buzzers_mode);
    setBuzzerEnabled(!!status.player.buzzer_enabled);

    if (!status.instance.game_started) {
      if (path.startsWith("/play/game")) navigate("/play/end");
      return;
    }
    if (path.startsWith("/play/lobby")) navigate("/play/game");
    // A tiebreak question is only known from its live update, so keep it.
    if (!info || isTiebreakingRef.current) return;

    const { round: openRound, answers: openAnswers } = info;
    const key = gameStateKey(
      openRound.id,
      openRound.current_question,
      openRound.started_at
    );
    const startedAt = openRound.started_at
      ? utcToIso(openRound.started_at)
      : undefined;
    const isTimeUp =
      !startedAt ||
      Date.now() > new Date(startedAt).getTime() + openRound.answer_time * 1000;

    if (key === stateKey.current) {
      // Same question. If our answer never arrived and there is time left,
      // let the player answer again.
      if (status.player.round_finished) setRoundFinished(true);
      else if (!isTimeUp) setRoundFinished(false);
      return;
    }

    stateKey.current = key;
    setAnswers(openAnswers);
    setRoundFinished(!!status.player.round_finished);
    if (openRound.is_test) {
      setSelectedQuestionIndex(0);
      setCountdownTime(openRound.started_at);
    } else {
      setCurrentQuestion(open?.question ?? undefined);
      setCountdownTime(startedAt);
    }
    setRound(openRound);
  };

  const resync = async () => {
    if (!instanceId || !playerId) return;
    if (isResyncing.current) {
      resyncAgain.current = true;
      return;
    }
    isResyncing.current = true;
    try {
      let attempts = 0;
      do {
        resyncAgain.current = false;
        await loadMissedState();
      } while (resyncAgain.current && ++attempts < 4);
    } catch {
      // Still offline. The next reconnect tries again.
    } finally {
      isResyncing.current = false;
    }
  };
  resyncRef.current = resync;

  useEffect(() => {
    let hiddenAt = 0;
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > RECONNECT_AFTER_HIDDEN_MS) {
        echo.connector.pusher.disconnect();
        echo.connector.pusher.connect();
      }
      hiddenAt = 0;
      resyncRef.current();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    if (instanceId && playerId) {
      const gameChannel = echo.private(`game.${instanceId}`);
      const playerChannel = echo.private(`player.${playerId}`);

      // Runs on the first connection and again after every reconnect.
      gameChannel.subscribed(() => resyncRef.current());

      gameChannel.listen(".game-control-event", (data: any) => {
        updateCount.current++;
        switch (data.command) {
          case "end":
            navigate("/play/end");
            break;
          case "start":
            if (isReady || playerId.length) {
              fetchInfo();
              navigate("/play/game");
            }
            if (!isReady && !playerId.length) navigate("/play/end");
            break;
          case "next-round":
          case "previous-round":
            setRoundFinished(false);
            fetchInfo();
            setRound(data.currentRound);
            break;
          case "previous-question":
          case "next-question":
            stateKey.current = gameStateKey(
              data.currentRound?.id,
              data.currentQuestion?.id,
              data.currentQuestion?.started_at
            );
            setRoundFinished(false);
            setRound(data.currentRound);
            setCurrentQuestion(data.currentQuestion);
            setAnswers(data.currentQuestion.answers);
            setCountdownTime(new Date(Date.now()).toISOString());
            break;
          case "buzzers-start":
            setIsBuzzerMode(true);
            break;
          case "buzzers-stop":
            setIsBuzzerMode(false);
            break;
          case "buzzers-enabled":
            setBuzzerEnabled(true);
            break;
        }
      });
      playerChannel.listen(".player-event", (data: any) => {
        switch (data.command) {
          case "disqualified":
            setIsDisqualified(true);
            break;
          case "requalified":
            setIsDisqualified(false);
            break;
          case "buzzer-enabled":
            setBuzzerEnabled(true);
            break;
          case "buzzer-disabled":
            setBuzzerEnabled(false);
            break;
        }
      });
      playerChannel.listen(".tiebreak-event", (data: any) => {
        switch (data.command) {
          case "tiebreak":
            setIsTiebreaking(true);
            setCountdownTime(new Date().toISOString());
            setRound(data.round);
            setRoundFinished(false);
            setCurrentQuestion(data.question);
            setAnswers(data.answers);
            break;
        }
      });
    }
    return () => {
      echo.leaveChannel(`game.${instanceId}`);
      echo.leaveChannel(`player.${playerId}`);
    };
  }, [instanceId, playerId]);

  useEffect(() => {
    if (changedAnswer) {
      setIsTiebreaking(false);
      postAnswers();
      setChangedAnswer(false);
    }
  }, [selectedQuestionIndex, roundFinished]);

  const getCurrentQuestionId = () => {
    if (isTiebreaking) {
      return currentQuestion?.id;
    }
    if (!round?.is_test) {
      return currentQuestion!.id;
    }
    return questions[selectedQuestionIndex - 1].id;
  };

  const postAnswers = async () => {
    const currentQuestionId = getCurrentQuestionId();

    if (!currentQuestionId) return;
    const answer = selectedAnswers.get(currentQuestionId);

    const request = fetch(`${constants.baseApiUrl}/player-answers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...playerHeaders(),
      },
      body: JSON.stringify({
        player_id: playerId,
        question_id: currentQuestionId,
        answer: answer,
        round_id: round?.id,
        is_tiebreak_answer: isTiebreaking,
      }),
    });
    pendingAnswer.current = request;
    await request;

    if (isTiebreaking) {
      fetchInfo();
    }
  };

  return (
    <PlayerContext.Provider
      value={{
        playerId,
        setPlayerId,
        isDisqualified,
        setIsDisqualified,
        playerName,
        setPlayerName,
        isReady,
        setIsReady,
        questions,
        round,
        answers,
        selectedAnswers,
        setSelectedAnswers,
        postAnswers,
        roundFinished,
        setRoundFinished,
        currentQuestion,
        setCurrentQuestion,
        setChangedAnswer,
        countdownTime,
        selectedQuestionIndex,
        setSelectedQuestionIndex,
        isTiebreaking,
        setIsTiebreaking,
        isBuzzerMode,
        setBuzzerEnabled,
        buzzerEnabled,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};
