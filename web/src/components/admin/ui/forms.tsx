import { ReactNode } from "react";
import { Check, Plus, Save, Trash2 } from "lucide-react";
import { Shape } from "../../../game/Art";
import { IRound } from "../interface/IRound";
import { AnswerType } from "../../universal/AnswerType";
import { MediaChanges, MediaFields, MediaKind, useMediaSource } from "./MediaFields";

type Submit = (e: any) => void;

const Form = ({
  title, busy, onSubmit, children, aside,
}: {
  title: string; busy: boolean; onSubmit: Submit; children: ReactNode; aside?: ReactNode;
}) => (
  <form className="ed-form" data-preview={!!aside} onSubmit={onSubmit}>
    <h1>{title}</h1>
    <div className="ed-fields">{children}</div>
    {aside}
    <div className="ed-save">
      <button className="btn btn-primary btn-big" disabled={busy}>
        <Save /> {busy ? "Saglabā…" : "Saglabāt"}
      </button>
    </div>
  </form>
);

const Toggle = ({
  label, hint, checked, disabled, onChange,
}: {
  label: string; hint: string; checked: boolean; disabled?: boolean; onChange: () => void;
}) => (
  <label className="ed-toggle" data-disabled={disabled}>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />
    <span>
      <b>{label}</b>
      <small>{hint}</small>
    </span>
  </label>
);

/** How the question looks on a player's phone, while it is being written. */
const Preview = ({ title, text, guidelines, answers, image, changes }: {
  title: string; text: boolean; guidelines: string; answers: AnswerType[]; image?: string | null; changes: MediaChanges;
}) => {
  const src = useMediaSource(changes.image === null ? null : image, changes.image ?? undefined);
  return (
    <aside className="ed-preview" aria-label="Tā to redzēs spēlētāji">
      <p>Tā to redzēs spēlētāji</p>
      <div>
        <h2>{title || "Jautājuma teksts"}</h2>
        {src && <img src={src} alt="" />}
        {text ? (
          <span className="ed-preview-text">{guidelines || "Tava atbilde"}</span>
        ) : (
          <ul>
            {answers.map((a, i) => a.text?.trim() && (
              <li key={i} data-color={i % 4}><Shape index={i} /> {a.text} {!!a.is_correct && <Check aria-label="Pareizā" />}</li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
};

export const GameForm = ({
  title, setTitle, description, setDescription, busy, onSubmit,
}: {
  title: string; setTitle: (v: string) => void; description: string; setDescription: (v: string) => void;
  busy: boolean; onSubmit: Submit;
}) => (
  <Form title="Spēle" {...{ busy, onSubmit }}>
    <label className="ed-field">
      Nosaukums
      <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
    </label>
    <label className="ed-field">
      Apraksts
      <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
    </label>
  </Form>
);

const NumberField = ({ label, hint, value, onChange }: { label: string; hint: string; value: number; onChange: (v: number) => void }) => (
  <label className="ed-field">
    {label}
    <input type="number" min={0} value={Number.isNaN(value) ? "" : value} onChange={(e) => onChange(parseInt(e.target.value))} />
    <small>{hint}</small>
  </label>
);

export const RoundForm = ({
  round, change, busy, onSubmit,
}: {
  round: IRound; change: (part: Partial<IRound>) => void; busy: boolean; onSubmit: Submit;
}) => (
  <Form title="Kārta" {...{ busy, onSubmit }}>
    <label className="ed-field">
      Nosaukums
      <input type="text" value={round.title} onChange={(e) => change({ title: e.target.value })} />
    </label>
    <div className="ed-row">
      <NumberField label="Laiks (sekundes)" hint={round.is_test ? "Visam testam kopā" : "Katram jautājumam"} value={Number(round.answer_time)} onChange={(answer_time) => change({ answer_time })} />
      <NumberField label="Punkti" hint="Par pareizu atbildi" value={round.points} onChange={(points) => change({ points })} />
      <NumberField label="Cik izkrīt" hint="Tavām piezīmēm, pats neizslēdz" value={round.disqualify_amount} onChange={(disqualify_amount) => change({ disqualify_amount })} />
    </div>
    <div className="ed-row">
      <Toggle label="Tests" hint="Visi jautājumi reizē, katrs atbild savā tempā" checked={!!round.is_test} disabled={!!round.is_additional} onChange={() => change({ is_test: !round.is_test })} />
      <Toggle label="Papildjautājumi" hint="Glabājas neizšķirtam, parastajā gaitā neparādās" checked={!!round.is_additional} disabled={!!round.is_test} onChange={() => change({ is_additional: !round.is_additional })} />
    </div>
  </Form>
);

export const QuestionForm = (p: {
  question: string; setQuestion: (v: string) => void;
  isOpenAnswer: boolean; toggleOpenAnswer: () => void;
  guidelines: string; setGuidelines: (v: string) => void;
  answers: AnswerType[]; setAnswers: (v: AnswerType[]) => void;
  mediaUrls: Record<MediaKind, string | null | undefined>; media: MediaChanges; setMedia: (v: MediaChanges) => void;
  onError: (message: string) => void;
  busy: boolean; onSubmit: Submit;
}) => {
  const answers = p.answers ?? [];
  const change = (index: number, part: Partial<AnswerType>) =>
    p.setAnswers(answers.map((a, i) => (i === index ? { ...a, ...part } : a)));
  const add = (is_correct: boolean) => p.setAnswers([...answers, { id: "", text: "", is_correct }]);
  return (
    <Form title="Jautājums" busy={p.busy} onSubmit={p.onSubmit} aside={<Preview title={p.question} text={p.isOpenAnswer} guidelines={p.guidelines} answers={answers} image={p.mediaUrls.image} changes={p.media} />}>
      <label className="ed-field">
        Jautājuma teksts
        <textarea rows={2} placeholder="Kā sauca pirmo Latvijas prezidentu?" value={p.question} onChange={(e) => p.setQuestion(e.target.value.replace(/\n/g, " "))} />
      </label>

      <MediaFields urls={p.mediaUrls} changes={p.media} onChange={p.setMedia} onError={p.onError} />

      <div className="ed-kind" role="group" aria-label="Atbildes veids">
        <button type="button" className="chip" aria-pressed={!p.isOpenAnswer} onClick={() => p.isOpenAnswer && p.toggleOpenAnswer()}>Izvēlas no variantiem</button>
        <button type="button" className="chip" aria-pressed={!!p.isOpenAnswer} onClick={() => !p.isOpenAnswer && p.toggleOpenAnswer()}>Raksta atbildi</button>
      </div>

      {!p.isOpenAnswer ? (
        <div className="ed-answers">
          {answers.map((answer, index) => (
            <div key={index} className="ed-answer" data-color={index % 4}>
              <Shape index={index} />
              <input aria-label={`${index + 1}. atbilde`} placeholder="Atbildes teksts" value={answer.text} onChange={(e) => change(index, { text: e.target.value })} />
              <button type="button" className="ed-right" aria-pressed={!!answer.is_correct} onClick={() => change(index, { is_correct: !answer.is_correct })}>
                <Check /> Pareiza
              </button>
              <button type="button" className="icon-btn" aria-label={`Dzēst ${index + 1}. atbildi`} disabled={answers.length < 2} onClick={() => p.setAnswers(answers.filter((_, i) => i !== index))}>
                <Trash2 />
              </button>
            </div>
          ))}
          {answers.length < 4 && <button type="button" className="chip" onClick={() => add(false)}><Plus /> Pievienot atbildi</button>}
        </div>
      ) : (
        <div className="ed-answers">
          <label className="ed-field">
            Padoms spēlētājam
            <input type="text" placeholder="Piemēram: raksti skaitli" value={p.guidelines ?? ""} onChange={(e) => p.setGuidelines(e.target.value)} />
          </label>
          <p>Pareizās atbildes. Ieraksti visus variantus, ko pieņemt.</p>
          {answers.map((answer, index) => (
            <div key={index} className="ed-answer" data-color={3}>
              <Check className="shape" />
              <input aria-label={`${index + 1}. pareizā atbilde`} placeholder="Pareizā atbilde" value={answer.text} onChange={(e) => change(index, { text: e.target.value })} />
              <button type="button" className="icon-btn" aria-label={`Dzēst ${index + 1}. atbildi`} disabled={answers.length < 2} onClick={() => p.setAnswers(answers.filter((_, i) => i !== index))}><Trash2 /></button>
            </div>
          ))}
          <button type="button" className="chip" onClick={() => add(true)}><Plus /> Vēl viens variants</button>
        </div>
      )}
    </Form>
  );
};
