import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { verify, type ShareToken } from "@/lib/server/tokens";

export const runtime = "nodejs";

// Social card: generic for the homepage, personalised for a shared verdict.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t");
  const share = token ? verify<ShareToken>(token) : null;
  const valid = share && share.k === "share" ? share : null;

  const paper = "#f3eee2";
  const ink = "#1c1a16";
  const color = valid ? (valid.passed ? "#17723a" : "#c4122f") : "#1f3a8a";

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: paper, color: ink, padding: "56px 64px", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `4px solid ${ink}`, paddingBottom: 18 }}>
          <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: 2 }}>DEPARTMENT OF HUMAN VERIFICATION</div>
          <div style={{ fontSize: 22, color: "#7b7566" }}>FORM DHV-7B</div>
        </div>
        {valid ? (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
              <div style={{ display: "flex", fontSize: 64, fontWeight: 900, color, border: `8px solid ${color}`, borderRadius: 14, padding: "8px 24px", transform: "rotate(-5deg)" }}>
                {valid.passed ? "VERIFIED HUMAN" : "BOT SUSPECTED"}
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                <div style={{ fontSize: 120, fontWeight: 900, lineHeight: 1 }}>{`${valid.score}%`}</div>
                <div style={{ fontSize: 34, color: "#4a463d" }}>human</div>
              </div>
            </div>
            <div style={{ display: "flex", fontSize: 26, letterSpacing: 2, color: "#4a463d" }}>{`CLASSIFICATION: ${valid.label.toUpperCase()}`}</div>
            <div style={{ display: "flex", fontSize: 34, lineHeight: 1.3, background: "#fffdf7", border: `3px solid ${ink}`, borderRadius: 12, padding: "18px 24px" }}>
              {`“${valid.line}”`}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 26 }}>
            <div style={{ fontSize: 30, color: "#4a463d" }}>Bots now beat humans at CAPTCHAs. So the checkbox now interviews you.</div>
            <div style={{ display: "flex", alignItems: "center", gap: 28, background: "#fffdf7", border: `4px solid ${ink}`, borderRadius: 16, padding: "28px 34px", width: 760, boxShadow: `12px 12px 0 ${ink}` }}>
              <div style={{ width: 70, height: 70, border: "5px solid #4a463d", borderRadius: 8, background: "#fff" }} />
              <div style={{ fontSize: 56, fontWeight: 800 }}>I&apos;m not a robot</div>
            </div>
            <div style={{ fontSize: 28 }}>90-second voice interview · 4 checks · can you pass?</div>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#7b7566" }}>
          <div>Take the voice CAPTCHA</div>
          <div>Built on Speko</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
