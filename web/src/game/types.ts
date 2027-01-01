export type Phase =
  | "lobby"
  | "round_intro"
  | "question"
  | "reveal"
  | "tiebreak"
  | "tiebreak_reveal"
  | "standings"
  | "finished";

export interface GameQuestion {
  id: string;
  title: string;
  is_text_answer: boolean;
  guidelines: string | null;
  image_url: string | null;
  audio_url: string | null;
  video_url: string | null;
  options: { id: string; text: string | null }[];
  number?: number;
}

export interface Standing {
  id: string;
  name: string;
  points: number;
  out: boolean;
}

/** What everybody sees. Comes from api/app/Services/GameState.php. */
export interface GameState {
  id: string;
  version: number;
  now: number;
  phase: Phase;
  title: string;
  code: string;
  started: boolean;
  ended: boolean;
  paused_at: number | null;
  auto: boolean;
  next_at: number | null;
  deadline: number | null;
  round: {
    id: string;
    title: string;
    number: number | null;
    total: number;
    is_test: boolean;
    points: number;
    answer_time: number;
    question_count: number;
  } | null;
  question: GameQuestion | null;
  test_questions: GameQuestion[] | null;
  correct: { id: string; text: string | null }[] | null;
  tied: string[] | null;
  buzzers: { on: boolean; player: { id: string; name: string } | null };
  standings: Standing[] | null;
}

export interface Me {
  id: string;
  name: string;
  out: boolean;
  buzzer_enabled: boolean;
  finished: boolean;
  points: number | null;
  answers: Record<string, string>;
  result: { correct: boolean; points: number } | null;
}

export interface HostPlayer {
  id: string;
  name: string;
  points: number;
  out: boolean;
  buzzer_enabled: boolean;
  expected: boolean;
  answered: boolean;
  progress: number | null;
  answer: {
    text: string | null;
    option_id: string | null;
    correct: boolean;
    points: number;
  } | null;
}

export interface FlowSettings {
  intro_seconds: number | null;
  reveal_seconds: number | null;
  standings_seconds: number | null;
  on_time_up: boolean;
  on_all_answered: boolean;
}

export interface HostState {
  state: GameState;
  players: HostPlayer[];
  answered: number;
  expected: number;
  settings: FlowSettings;
}
