import { AnswerType } from "../../universal/AnswerType";

export interface IQuestion {
  id: string;
  title: string;
  is_text_answer: boolean;
  guidelines: string;
  image_url: string;
  audio_url?: string | null;
  video_url?: string | null;
  answers: AnswerType[];
  open_answers: string;
  round_id: string;
  order?: number;
}
