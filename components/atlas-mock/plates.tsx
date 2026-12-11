// The globe and history stamps share the same two print inks as the interface.
export function Globe() {
  return (
    <svg viewBox="0 0 430 290" className="globe" aria-hidden="true">
      <defs>
        <pattern id="dots" width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r=".54" fill="currentColor" />
        </pattern>
        <pattern id="cut" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
          <path stroke="currentColor" strokeWidth="1.3" d="M0 0V4" />
        </pattern>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth=".85">
        <circle cx="221" cy="148" r="134" strokeDasharray="1.4 4" />
        <path d="M175 289 266 0M31 194l364-95" strokeDasharray="5 5" />
        <circle cx="221" cy="148" r="116" opacity=".55" />
        <ellipse cx="221" cy="148" rx="202" ry="39" transform="rotate(-19 221 148)" />
        <ellipse cx="221" cy="148" rx="169" ry="58" transform="rotate(29 221 148)" strokeDasharray="3 4" />
      </g>
      <circle cx="308" cy="82" r="61" className="orange" />
      <circle cx="308" cy="82" r="61" fill="url(#dots)" opacity=".34" />
      <circle cx="221" cy="148" r="109" className="sea" stroke="currentColor" strokeWidth="1.5" />
      <foreignObject x="112" y="39" width="218" height="218">
        <div className="continents" />
      </foreignObject>
      <g transform="rotate(-19 221 148)" fill="none" strokeLinecap="round">
        <path d="M19 148a202 39 0 0 0 404 0" stroke="var(--sheet)" strokeWidth="6" />
        <path d="M19 148a202 39 0 0 0 404 0" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="337" cy="180" r="6" className="orange" stroke="var(--sheet)" strokeWidth="2" />
        <circle cx="83" cy="176.5" r="9" fill="currentColor" />
      </g>
      <circle cx="261" cy="19" r="4" fill="currentColor" />
      <circle cx="81" cy="75" r="14" fill="url(#cut)" stroke="currentColor" />
      <circle cx="344" cy="226" r="12" className="orange" />
      <circle cx="344" cy="226" r="15" fill="none" stroke="currentColor" strokeWidth=".75" />
      <g fill="currentColor">
        {[
          [36, 145, 9],
          [156, 26, 6],
          [385, 160, 10],
          [101, 257, 6],
          [369, 36, 5],
        ].map(([x, y, s]) => (
          <path
            key={x}
            transform={`translate(${x} ${y}) scale(${s / 10})`}
            d="M0 -13Q.6 -1 10 0Q.6 1 0 13Q-.6 1 -10 0Q-.6 -1 0 -13"
          />
        ))}
      </g>
      <g stroke="currentColor" strokeWidth=".8">
        <path d="M1 195h12m-6-6v12m379-5h10m-5-5v10M124 49h10m-5-5v10" />
      </g>
    </svg>
  );
}

const lines = Array.from({ length: 20 }, (_, i) => i);
export function Stamp({ topic }: { topic: number }) {
  const water = topic === 2;
  return (
    <svg viewBox="0 0 84 54" aria-hidden="true" className={"stamp plate" + topic}>
      <rect width="84" height="54" fill="var(--tint)" />
      <circle cx={water ? 29 : 57} cy="19" r="10" fill="var(--sun)" />
      <g stroke="currentColor" opacity=".46" strokeWidth=".6">
        {lines.map((i) => (
          <path key={i} d={`M0 ${4 + i * 2.5}h${18 + 11 * Math.sin(i / 3)}m34 0h40`} />
        ))}
      </g>
      {water ? (
        <g fill="none" stroke="currentColor">
          {lines.map((i) => (
            <path
              key={i}
              strokeWidth={i % 3 === 0 ? 2 : 0.8}
              d={`M-3 ${25 + i * 1.8} Q15 ${37 + i * 1.2} 34 ${26 + i * 1.7} T62 ${20 + i * 2}T88 ${18 + i * 1.9}`}
            />
          ))}
          <path d="M15 15q3 -2 5 1q1 -4 5 -4m13 1q3 -2 5 1q1 -4 5 -4" />
        </g>
      ) : (
        <>
          <path d="M0 34 15 26 20 28 37 14 47 23 53 21 64 29 84 20V54H0" fill="currentColor" opacity=".55" />
          <path d="M0 24 21 32 35 28 55 37 84 26V54H0" fill="currentColor" opacity=".75" />
          <path d="M0 39Q19 31 40 40T84 34V54H0" fill="currentColor" />
          {topic === 0 ? (
            [3, 11, 19, 31, 63, 74, 81].map((x, i) => (
              <path
                key={x}
                fill="currentColor"
                transform={`translate(${x} 44) scale(${[1.1, 1.6, 1, 0.6, 0.8, 1.3, 1][i]})`}
                d="M0-27 -3-17 -1-18 -5-11 -2-12 -6-5 -3-6 -7 0H7L3-6 6-5 2-12 5-11 1-18 3-17Z"
              />
            ))
          ) : (
            <g stroke="currentColor" fill="var(--tint)" strokeWidth="1.5">
              <path d="M16 43V26H68V43Z M12 26 42 12 72 26Z M33 21H51L42 17Z" />
              {[20, 28, 36, 44, 52, 60].map((x) => (
                <path key={x} d={`M${x} 28h4v13h-4Z`} fill="currentColor" />
              ))}
              <path d="M12 45H72M9 48H75" stroke="var(--tint)" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
