import { ReactNode } from "react";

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
        <path d="M120 214v26" stroke="#0f172a" strokeWidth="3" opacity=".35" />
        <path d="M42 222c22-5 44-3 66 5M198 222c-22-5-44-3-66 5" stroke="#0f172a" strokeWidth="3" opacity=".25" fill="none" strokeLinecap="round" />
        <path d="M40 30l38 24h84l38-24v92c0 50-34 88-80 88s-80-38-80-88z" fill="#ff9f52" />
        <path className="owl-wing-l" d="M40 104c-18 22-20 58-2 82 16-8 24-24 24-44z" fill="#e87d2a" />
        <path className="owl-wing-r" d="M200 104c18 22 20 58 2 82-16-8-24-24-24-44z" fill="#e87d2a" />
        <path d="M78 150c0 32 18 52 42 52s42-20 42-52c-14 10-70 10-84 0z" fill="#fff4dd" />
        <g fill="#ff9f52">
          <path d="M96 168l7 8 7-8zM113 168l7 8 7-8zM130 168l7 8 7-8zM104 182l7 8 7-8zM122 182l7 8 7-8z" />
        </g>
        <circle cx="86" cy="98" r="35" fill="#fff4dd" />
        <circle cx="154" cy="98" r="35" fill="#fff4dd" />
        <g className="owl-eyes">
          <circle cx={88 + look[0]} cy={99 + look[1]} r="18" fill="#0f172a" />
          <circle cx={152 + look[0]} cy={99 + look[1]} r="18" fill="#0f172a" />
          <circle cx={94 + look[0]} cy={92 + look[1]} r="6" fill="#fff" />
          <circle cx={158 + look[0]} cy={92 + look[1]} r="6" fill="#fff" />
        </g>
        {mood === "happy" && (
          <path d="M51 104a35 35 0 0 0 70 0c-12 10-58 10-70 0zM119 104a35 35 0 0 0 70 0c-12 10-58 10-70 0z" fill="#ff9f52" />
        )}
        {mood === "sad" && (
          <path d="M52 92c4-18 18-29 34-29 14 0 26 8 32 20-20-4-46-2-66 9zM188 92c-4-18-18-29-34-29-14 0-26 8-32 20 20-4 46-2 66 9z" fill="#ff9f52" />
        )}
        <path d="M107 122h26l-13 22z" fill="#b84400" />
        <path d="M120 12l74 24-74 24-74-24z" fill="#16309c" />
        <path d="M84 50v16c20 12 52 12 72 0V50l-36 12z" fill="#0f172a" />
        <path d="M194 36v30" stroke="#7da0ff" strokeWidth="5" strokeLinecap="round" />
        <circle cx="194" cy="72" r="7" fill="#7da0ff" />
      </g>
    </svg>
  );
};

export const Logo = ({ className = "" }: { className?: string }) => (
  <span className={`logo ${className}`}>
    <img src="/favicon.svg?v=2" alt="" />
    ~/erudīts
  </span>
);

/** A window like the one on edijs.org. */
export const Terminal = ({ title, className = "", children }: { title: ReactNode; className?: string; children: ReactNode }) => (
  <div className={`terminal ${className}`}>
    <p>
      <i /><i /><i /> {title}
    </p>
    {children}
  </div>
);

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
