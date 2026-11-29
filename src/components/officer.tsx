// Officer Pruitt: an original flat illustration. Eyes blink; the mouth moves while he speaks.
export function Officer({ size = 120, speaking = false, suspicious = true, square = false }: { size?: number; speaking?: boolean; suspicious?: boolean; square?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      className={`officer-art ${speaking ? "is-speaking" : ""}`}
      role="img"
      aria-label="Officer Pruitt, illustrated"
    >
      {square ? <rect width="200" height="200" className="o-bg" /> : <circle cx="100" cy="100" r="98" className="o-bg" />}
      <g clipPath={square ? undefined : "url(#o-clip)"}>
        {/* jacket */}
        <path d="M10 200 C10 158 50 150 100 150 C150 150 190 158 190 200 Z" className="o-jacket" />
        {/* shirt + tie */}
        <path d="M78 150 L100 186 L122 150 Z" className="o-shirt" />
        <path d="M95 168 L105 168 L109 200 L100 206 L91 200 Z" className="o-tie" />
        {/* lanyard + badge */}
        <path d="M80 150 L128 200 M120 150 L128 200" className="o-lanyard" />
        <circle cx="130" cy="186" r="11" className="o-badge" />
        <path d="M125 188c0-4 2-7 5-7s5 3 5 7M127 189c0-2.5 1.2-4.5 3-4.5s3 2 3 4.5" className="o-badge-print" />
        {/* neck + head */}
        <rect x="87" y="128" width="26" height="26" rx="6" className="o-skin" />
        <ellipse cx="62" cy="100" rx="7" ry="10" className="o-skin" />
        <ellipse cx="138" cy="100" rx="7" ry="10" className="o-skin" />
        <ellipse cx="100" cy="96" rx="38" ry="44" className="o-skin" />
        {/* hair */}
        <path d="M63 88 C60 56 80 46 100 46 C122 46 141 57 137 88 C131 70 118 64 100 64 C82 64 69 70 63 88 Z" className="o-hair" />
        {/* brows: one raised */}
        <path d={suspicious ? "M75 83 L94 85" : "M75 85 L94 85"} className="o-brow" />
        <path d={suspicious ? "M106 80 L125 76" : "M106 85 L125 85"} className="o-brow" />
        {/* glasses */}
        <rect x="72" y="90" width="25" height="19" rx="6" className="o-lens" />
        <rect x="103" y="90" width="25" height="19" rx="6" className="o-lens" />
        <path d="M97 98 L103 98" className="o-frame" />
        {/* eyes */}
        <circle cx="86" cy="100" r="2.8" className="o-eye" />
        <circle cx="116" cy="100" r="2.8" className="o-eye" />
        {/* mustache */}
        <path d="M82 123 C90 116 98 118 100 121 C102 118 110 116 118 123 C110 127 103 125 100 124 C97 125 90 127 82 123 Z" className="o-hair" />
        {/* mouth */}
        <ellipse cx="100" cy="134" rx="8" ry="3" className="o-mouth" />
      </g>
      {!square && <circle cx="100" cy="100" r="98" className="o-ring" />}
      <defs>
        <clipPath id="o-clip">
          <circle cx="100" cy="100" r="98" />
        </clipPath>
      </defs>
    </svg>
  );
}
