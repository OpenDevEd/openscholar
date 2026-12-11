import { useId } from "react";

// Die-cut stickers on the folder fronts.
function Sticker({ index }: { index: number }) {
  const star = (points: number, inner: number) =>
    Array.from({ length: points * 2 }, (_, i) => {
      const t = (i * Math.PI) / points,
        radius = i % 2 ? inner : 42;
      return [50 + radius * Math.sin(t), 50 - radius * Math.cos(t)].join(",");
    }).join(" ");
  const shapes = [
    <polygon key="sun" points={star(12, 31)} fill="#ffcf32" />,
    <path key="book" fill="#fff8e9" d="M8 21Q29 17 50 32Q69 16 92 21V78Q70 75 50 88Q25 75 8 78Z" />,
    <path key="wave" fill="#438cff" d="M9 78C36 73 25 16 65 17Q90 18 92 45Q73 29 63 47Q50 72 92 78Q54 96 9 78Z" />,
    <polygon key="star" points={star(5, 24)} fill="#ff755c" />,
  ];
  const type = index % shapes.length;
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="decal"
      stroke="#1c1e29"
      strokeWidth="3.4"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <g stroke="white" strokeWidth="13">
        {shapes[type]}
      </g>
      {shapes[type]}
      {type === 0 && (
        <g>
          <path d="M24 40H76M29 42L33 53Q41 60 47 51L50 42 54 51Q61 60 68 53L72 42Z" fill="#1c1e29" />
          <path d="M40 62Q50 72 60 62" fill="none" />
          <path d="M34 47l4-4m19 4 4-4" stroke="#fff" strokeWidth="2.4" />
        </g>
      )}
      {type === 1 && (
        <g fill="none">
          <path d="M50 32V87M9 70Q30 67 50 80Q69 66 92 70M18 34Q32 33 41 41M18 45Q32 44 41 52M18 56Q32 55 41 63M60 53L81 44M60 64L81 55" />
          <path fill="#f75a35" d="M63 24V47L70 37 77 38V22Z" />
        </g>
      )}
      {type === 2 && (
        <g>
          <path
            fill="white"
            d="M28 54Q32 25 47 21Q53 10 67 15Q87 11 93 33Q98 48 86 47Q80 44 80 37Q70 30 61 43Q53 49 49 38Q39 38 28 54Z"
          />
          <path fill="none" stroke="white" d="M47 53Q39 70 27 75M51 65Q52 74 64 80" />
          <circle cx="19" cy="36" r="5" fill="white" />
        </g>
      )}
      {type === 3 && (
        <g>
          <ellipse cx="43" cy="46" rx="1.4" ry="4" />
          <ellipse cx="57" cy="46" rx="1.4" ry="4" />
          <path fill="none" d="M41 56Q50 66 59 56" />
        </g>
      )}
    </svg>
  );
}

export function Cover({ name, count, index }: { name: string; count: number; index: number }) {
  const id = useId();
  return (
    <span className={"cover hue" + (index % 4)}>
      <svg className="folder-back" viewBox="0 0 250 178" aria-hidden="true" preserveAspectRatio="none">
        <path
          fill="var(--deep)"
          d="M2 26Q2 14 15 14H82C99 14 99 31 114 31H235Q248 31 248 45V158Q248 173 233 173H17Q2 173 2 158Z"
        />
      </svg>
      {count > 0 && (
        <span aria-hidden="true" className="pages">
          <span className="sheet">
            <i />
            <i />
            <i />
          </span>
          <span className="sheet">
            <b>{name}</b>
            <i />
            <i />
            <i />
            <i />
          </span>
        </span>
      )}
      <span className="face">
        <svg className="front" viewBox="0 0 250 178" aria-hidden="true" preserveAspectRatio="none">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2=".2" y2="1">
              <stop stopColor="var(--light)" />
              <stop offset=".56" stopColor="var(--color)" />
              <stop offset="1" stopColor="var(--edge)" />
            </linearGradient>
          </defs>
          <path
            stroke="var(--deep)"
            strokeWidth=".7"
            fill={`url(#${id})`}
            d="M1 73Q1 60 14 60H89C106 60 105 45 122 45H236Q249 45 249 59L247 160Q247 175 232 175H18Q3 175 3 160Z"
          />
          <path
            stroke="white"
            opacity=".65"
            strokeWidth="1.4"
            fill="none"
            d="M3 74Q3 62 14 62H89C106 62 105 47 122 47H236Q247 47 247 59"
          />
          <path
            stroke="var(--deep)"
            opacity=".45"
            strokeWidth="1.6"
            fill="none"
            d="M6 162Q7 172 19 172H231Q244 172 244 161"
          />
        </svg>
        <Sticker index={index} />
        <span className="label">
          <strong>{name}</strong>
          <span>
            {count} {count === 1 ? "paper" : "papers"}
          </span>
        </span>
      </span>
    </span>
  );
}

export function Thumbnail({ index, title, journal }: { index: number; title: string; journal: string }) {
  return (
    <svg aria-hidden="true" className={"thumb hue" + (index % 4)} viewBox="0 0 96 126">
      <rect width="96" height="126" fill="#fff" />
      <path stroke="var(--deep)" strokeWidth="4" d="M8 9H88" />
      <text x="9" y="17" fontSize={Math.min(5, 140 / journal.length)} fill="#333">
        {journal}
      </text>
      <foreignObject x="8" y="21" width="81" height="24">
        <div style={{ font: "bold 5.1px/5.8px Georgia", letterSpacing: "normal", color: "#191b1c" }}>{title}</div>
      </foreignObject>
      {Array.from({ length: 23 }, (_, i) => (
        <path
          key={i}
          d={`M8 ${46 + i * 3.2}h${i % 7 === 0 ? 25 : 37}M51 ${46 + i * 3.2}h${i % 5 === 0 ? 20 : 36}`}
          stroke="#5d6671"
          opacity=".72"
          strokeWidth="1.5"
        />
      ))}
      <g transform={`translate(${index % 2 ? 8 : 50} 60)`}>
        <rect width="39" height="29" fill="#fafafb" />
        {[9, 19, 7, 13, 24, 22, 14].map((h, i) => (
          <rect key={i} x={2 + i * 5} y={26 - h} height={h} width="4" fill={i % 3 ? "var(--color)" : "var(--deep)"} />
        ))}
      </g>
    </svg>
  );
}
