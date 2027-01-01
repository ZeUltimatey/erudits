import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { constants } from "../constants";
import { useLiveGame } from "./connection";
import { GameState, HostState } from "./types";

export const hostFetch = (path: string, method = "GET", body?: unknown) =>
  fetch(`${constants.baseApiUrl}/${path}`, {
    method,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${localStorage.getItem(
        constants.localStorage.TOKEN
      )}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

/** The host's view of a game, for the control room and the main screen. */
export const useHost = (instanceId: string) => {
  const [host, setHost] = useState<HostState>();
  const [online, setOnline] = useState(true);
  const navigate = useNavigate();
  const latest = useRef<HostState>();
  latest.current = host;
  const fetching = useRef(false);
  const again = useRef(false);

  const accept = useCallback((data: HostState) => {
    if (data.state.version >= (latest.current?.state.version ?? 0)) {
      setHost(data);
    }
  }, []);

  // Many players can answer at once; ask at most about once a second.
  const refresh = useCallback(async () => {
    if (fetching.current) {
      again.current = true;
      return;
    }
    fetching.current = true;
    try {
      const response = await hostFetch(`host-state/${instanceId}`);
      if (response.status === 401) return navigate("/admin/login");
      if (response.status === 403 || response.status === 404)
        return navigate("/admin/games");
      if (response.ok) accept(await response.json());
      setOnline(true);
    } catch {
      setOnline(false);
    } finally {
      setTimeout(() => {
        fetching.current = false;
        if (again.current) {
          again.current = false;
          refresh();
        }
      }, 700);
    }
  }, [instanceId]);

  useLiveGame(
    {
      [`game.${instanceId}`]: {
        ".state": (state: GameState) => {
          // Show the new step at once; answers and points follow.
          setHost((old) =>
            old && state.version >= old.state.version ? { ...old, state } : old
          );
          refresh();
        },
      },
      [`refresh-players.${instanceId}`]: { ".refresh-players-event": refresh },
    },
    refresh,
    15_000
  );

  const act = useCallback(
    async (action: string, data: Record<string, unknown> = {}) => {
      const response = await hostFetch("game-flow", "POST", {
        instance_id: instanceId,
        action,
        ...data,
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok) {
        accept(result);
        return null;
      }
      refresh();
      return response.status === 409
        ? null
        : (result.message as string) || "Neizdevās. Mēģini vēlreiz.";
    },
    [instanceId]
  );

  return { host, act, refresh, online };
};

export type HostApi = ReturnType<typeof useHost>;

/**
 * Takes the automatic steps. Runs on the control page and on the main screen,
 * because browsers slow down pages nobody sees. The server makes sure a step
 * is taken once, and only when it is due.
 */
export const useAutopilot = ({ host, act }: HostApi, delayMs = 0) => {
  const hostRef = useRef(host);
  const seenAt = useRef({ host, at: Date.now(), allSince: 0 });
  hostRef.current = host;
  if (seenAt.current.host !== host) {
    const all = !!host && host.expected > 0 && host.answered >= host.expected;
    seenAt.current = {
      host,
      at: Date.now(),
      allSince: all ? seenAt.current.allSince || Date.now() : 0,
    };
  }

  useEffect(() => {
    let triedAt = 0;
    const timer = setInterval(() => {
      const current = hostRef.current;
      if (!current || Date.now() - triedAt < 2000) return;
      const { state, settings } = current;
      if (!state.auto || state.paused_at || state.buzzers.on || !state.started)
        return;
      const now = Date.now() + state.now - seenAt.current.at;
      const timeIsUp = state.next_at !== null && now >= state.next_at + delayMs;
      const answering = state.phase === "question" || state.phase === "tiebreak";
      const everybodyDone =
        answering &&
        settings.on_all_answered &&
        seenAt.current.allSince > 0 &&
        Date.now() - seenAt.current.allSince > 1200 + delayMs;
      if (timeIsUp || everybodyDone) {
        triedAt = Date.now();
        act("next", { auto: true, version: state.version }).catch(() => {});
      }
    }, 250);
    return () => clearInterval(timer);
  }, [act, delayMs]);
};
