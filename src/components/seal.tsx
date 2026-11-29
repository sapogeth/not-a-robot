// Original bureaucratic seal for the fictional Department of Human Verification.
export function Seal({ size = 40, spinning = false }: { size?: number; spinning?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={spinning ? "seal spinning" : "seal"}
      role="img"
      aria-label="Department of Human Verification seal"
    >
      <defs>
        <path id="seal-ring" d="M50,50 m-36,0 a36,36 0 1,1 72,0 a36,36 0 1,1 -72,0" />
      </defs>
      <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="50" cy="50" r="28" fill="none" stroke="currentColor" strokeWidth="2" />
      <text fontSize="9.5" fontWeight="700" letterSpacing="1.6" fill="currentColor">
        <textPath href="#seal-ring" startOffset="0">
          DEPT · OF · HUMAN · VERIFICATION · DHV ·
        </textPath>
      </text>
      {/* A thumbprint-ish whorl: the most human thing we could think of. */}
      <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M38 58c0-9 5-16 12-16s12 7 12 16" />
        <path d="M42 60c0-7 3-12 8-12s8 5 8 12" />
        <path d="M46 61c0-4 1.5-7 4-7s4 3 4 7" />
        <path d="M34 54c2-11 8-18 16-18 9 0 15 8 16 18" />
      </g>
    </svg>
  );
}
