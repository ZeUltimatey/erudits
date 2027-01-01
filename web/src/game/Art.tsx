import { useId } from "react";

export type Mood = "idle" | "happy" | "sad" | "think";

/** The Erudīts owl. It reacts to what happens in the game. */
export const Owl = ({
  mood = "idle",
  className = "",
}: {
  mood?: Mood;
  className?: string;
}) => {
  const look = { idle: [0, 0], happy: [0, -2], sad: [0, 5], think: [5, -5] }[mood];
  return (
    <svg viewBox="0 0 240 260" className={`owl owl-${mood} ${className}`} aria-hidden>
      <ellipse cx="120" cy="246" rx="84" ry="9" fill="#000" opacity=".22" />
      <g className="owl-body">
        <path d="M58 226c-22 0-32 8-32 8V210c20-12 62-12 94 4 32-16 74-16 94-4v24s-10-8-32-8c-26 0-46 4-62 14-16-10-36-14-62-14z" fill="#fff4dd" />
        <path d="M120 214v26" stroke="#0d2b2e" strokeWidth="3" opacity=".35" />
        <path d="M42 222c22-5 44-3 66 5M198 222c-22-5-44-3-66 5" stroke="#0d2b2e" strokeWidth="3" opacity=".25" fill="none" strokeLinecap="round" />
        <path d="M40 30l38 24h84l38-24v92c0 50-34 88-80 88s-80-38-80-88z" fill="#ffb52e" />
        <path className="owl-wing-l" d="M40 104c-18 22-20 58-2 82 16-8 24-24 24-44z" fill="#e8940f" />
        <path className="owl-wing-r" d="M200 104c18 22 20 58 2 82-16-8-24-24-24-44z" fill="#e8940f" />
        <path d="M78 150c0 32 18 52 42 52s42-20 42-52c-14 10-70 10-84 0z" fill="#fff4dd" />
        <g fill="#ffb52e">
          <path d="M96 168l7 8 7-8zM113 168l7 8 7-8zM130 168l7 8 7-8zM104 182l7 8 7-8zM122 182l7 8 7-8z" />
        </g>
        <circle cx="86" cy="98" r="35" fill="#fff4dd" />
        <circle cx="154" cy="98" r="35" fill="#fff4dd" />
        <g className="owl-eyes">
          <circle cx={88 + look[0]} cy={99 + look[1]} r="18" fill="#0d2b2e" />
          <circle cx={152 + look[0]} cy={99 + look[1]} r="18" fill="#0d2b2e" />
          <circle cx={94 + look[0]} cy={92 + look[1]} r="6" fill="#fff" />
          <circle cx={158 + look[0]} cy={92 + look[1]} r="6" fill="#fff" />
        </g>
        {mood === "happy" && (
          <path d="M51 104a35 35 0 0 0 70 0c-12 10-58 10-70 0zM119 104a35 35 0 0 0 70 0c-12 10-58 10-70 0z" fill="#ffb52e" />
        )}
        {mood === "sad" && (
          <path d="M52 92c4-18 18-29 34-29 14 0 26 8 32 20-20-4-46-2-66 9zM188 92c-4-18-18-29-34-29-14 0-26 8-32 20 20-4 46-2 66 9z" fill="#ffb52e" />
        )}
        <path d="M107 122h26l-13 22z" fill="#ff6a4d" />
        <path d="M120 12l74 24-74 24-74-24z" fill="#14393d" />
        <path d="M84 50v16c20 12 52 12 72 0V50l-36 12z" fill="#0d2b2e" />
        <path d="M194 36v30" stroke="#ff6a4d" strokeWidth="5" strokeLinecap="round" />
        <circle cx="194" cy="72" r="7" fill="#ff6a4d" />
      </g>
    </svg>
  );
};

export const Logo = ({ className = "" }: { className?: string }) => (
  <span className={`logo ${className}`}>
    <img src="/favicon.svg" alt="" />
    Erudīts
  </span>
);

/** Quiet pattern of things worth knowing, behind every game screen. */
export const Backdrop = () => {
  const id = useId();
  return (
    <svg className="backdrop" aria-hidden>
      <defs>
        <pattern id={id} width="260" height="260" patternUnits="userSpaceOnUse" patternTransform="rotate(-12)">
          <g fill="none" stroke="#fff4dd" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <g transform="translate(24 26)"><circle cx="20" cy="20" r="19" /><path d="M1 20h38M20 1c-14 12-14 26 0 38M20 1c14 12 14 26 0 38" /></g>
            <g transform="translate(150 20)"><path d="M10 34V6l24-5v27" /><circle cx="5" cy="34" r="5" /><circle cx="29" cy="28" r="5" /></g>
            <g transform="translate(210 96)"><path d="M28 4H4l13 17L4 38h24" /></g>
            <g transform="translate(92 92)"><path d="M0 8c12-7 22-5 28 2 6-7 16-9 28-2v32c-12-6-22-5-28 2-6-7-16-8-28-2zM28 10v32" /></g>
            <g transform="translate(14 158)"><path d="M14 2v14L2 40h32L22 16V2M10 2h16M8 28h20" /></g>
            <g transform="translate(132 172)"><path d="M4 12C4-4 30-4 30 12c0 11-13 11-13 22" /><circle cx="17" cy="45" r="1.5" /></g>
            <g transform="translate(208 190)"><path d="M18 2l5 12 13 1-10 9 3 13-11-7-11 7 3-13L0 15l13-1z" /></g>
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
};

const SHAPES = [
  <path key="a" d="M12 3l10 18H2z" />,
  <path key="b" d="M12 1l11 11-11 11L1 12z" />,
  <circle key="c" cx="12" cy="12" r="10" />,
  <rect key="d" x="2.5" y="2.5" width="19" height="19" rx="2" />,
];

/** Each answer has a colour and a shape, so colour alone never matters. */
export const Shape = ({ index }: { index: number }) => (
  <svg viewBox="0 0 24 24" className="shape" aria-hidden>
    {SHAPES[index % 4]}
  </svg>
);
