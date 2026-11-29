import type { ReactNode } from "react";
import { Seal } from "@/components/seal";

/** The masthead every screen shares: it is always a form. */
export function FormHeader({ right, sub = "Voice CAPTCHA" }: { right?: ReactNode; sub?: string }) {
  return (
    <header className="fh">
      <div className="fh-title">
        <Seal size={46} />
        <div>
          <div className="fh-dept">Department of Human Verification</div>
          <div className="fh-sub">{sub}</div>
        </div>
      </div>
      <div className="cell fh-cell">
        <span className="lbl">Form no.</span>
        <span className="val">DHV-7B</span>
      </div>
      <div className="cell fh-cell">
        <span className="lbl">Rev.</span>
        <span className="val">11/2026</span>
      </div>
      {right && <div className="cell fh-cell fh-right">{right}</div>}
    </header>
  );
}
