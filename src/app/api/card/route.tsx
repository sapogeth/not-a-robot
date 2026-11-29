import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { loadShare } from "@/lib/server/share";

export const runtime = "nodejs";

// Social card: generic for the homepage, personalised for a shared verdict.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t");
  const valid = token ? await loadShare(token) : null;

  const paper = "#f4f1e5";
  const ink = "#16140f";
  const blue = "#2c4a78";
  const color = valid ? (valid.passed ? "#1d6a42" : "#b0282a") : blue;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#b9b4a2", padding: 34 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, background: paper, border: "2px solid #8d8775", padding: "0 0 0 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "stretch", borderBottom: `4px solid ${ink}` }}>
            <div style={{ display: "flex", flexDirection: "column", padding: "20px 32px" }}>
              <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: 1.5, color: ink }}>DEPARTMENT OF HUMAN VERIFICATION</div>
              <div style={{ fontSize: 18, letterSpacing: 4, color: blue, marginTop: 4 }}>VOICE CAPTCHA</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "10px 22px", borderLeft: `2px solid ${ink}` }}>
              <div style={{ fontSize: 13, letterSpacing: 2, color: blue }}>FORM NO.</div>
              <div style={{ fontSize: 28, fontWeight: 700, color: ink }}>DHV-7B</div>
            </div>
          </div>
          {valid ? (
            <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", padding: "0 40px", gap: 22 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", fontSize: 76, fontWeight: 800, color, border: `9px solid ${color}`, padding: "4px 26px", transform: "rotate(-5deg)", letterSpacing: 2 }}>
                  {valid.passed ? "VERIFIED HUMAN" : "BOT SUSPECTED"}
                </div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <div style={{ fontSize: 150, fontWeight: 700, lineHeight: 1, color: ink }}>{`${valid.score}%`}</div>
                </div>
              </div>
              <div style={{ display: "flex", fontSize: 22, letterSpacing: 3, color: blue }}>{`CLASSIFICATION: ${valid.label.toUpperCase()}`}</div>
              <div style={{ display: "flex", fontSize: 36, lineHeight: 1.25, color: "#1b3ec2", borderTop: `2px solid ${ink}`, paddingTop: 14, fontStyle: "italic" }}>
                {`“${valid.line}”`}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", padding: "0 40px", gap: 26 }}>
              <div style={{ fontSize: 86, fontWeight: 800, lineHeight: 0.95, color: ink }}>SO THE CHECKBOX NOW INTERVIEWS YOU.</div>
              <div style={{ display: "flex", alignItems: "center", gap: 22, background: "#fff", border: `4px solid ${ink}`, padding: "14px 26px 14px 18px", width: 520 }}>
                <div style={{ width: 54, height: 54, border: `4px solid ${ink}`, background: "#fff" }} />
                <div style={{ fontSize: 46, fontWeight: 800, color: ink }}>I&apos;M NOT A ROBOT</div>
              </div>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, color: blue, letterSpacing: 3, padding: "10px 32px", borderTop: `1px solid ${ink}` }}>
            <div>COPY 1 — SUBJECT</div>
            <div>BUILT ON SPEKO</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
