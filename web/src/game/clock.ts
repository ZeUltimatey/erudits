import { useEffect, useRef, useState } from "react";
import { GameState } from "./types";

/**
 * Time left according to the server, so a phone with a wrong clock still
 * counts down together with everybody else.
 */
export const useServerNow = (state: GameState | undefined, everyMs = 200) => {
  const offset = useRef(0);
  const seen = useRef<GameState>();
  if (state && seen.current !== state) {
    seen.current = state;
    offset.current = state.now - Date.now();
  }
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return () => Date.now() + offset.current;
};

export const timeLeft = (state: GameState, now: number) =>
  state.deadline === null
    ? null
    : Math.max(0, state.deadline - (state.paused_at ?? now));

export const formatTime = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return seconds < 60
    ? String(seconds)
    : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
