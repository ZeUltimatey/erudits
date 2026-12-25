import { PlayerLocalStorage } from "./components/player/enum/PlayerLocalStorage";

// Headers proving this browser is the stored player. The token is issued once
// by /create-player and kept with the player in localStorage.
export const playerHeaders = (): Record<string, string> => {
  try {
    const player = JSON.parse(
      localStorage.getItem(PlayerLocalStorage.currentPlayer) ?? "{}"
    );
    return player?.id && player?.token
      ? { "X-Player-Id": player.id, "X-Player-Token": player.token }
      : {};
  } catch {
    return {};
  }
};
