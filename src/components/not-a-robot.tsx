"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceConversation, reconcileTranscript, type ConversationMessage } from "@spekoai/client";
import { AnswerRecorder } from "@/lib/answer-recorder";
import { readAttribution, track } from "@/lib/analytics";
import { isLaughRequest, isWrapUp } from "@/lib/checks";
import type { ClipSignals } from "@/lib/scoring";
import { FormHeader } from "@/components/form-header";
import { Officer } from "@/components/officer";
import { Seal } from "@/components/seal";

type Phase = "landing" | "connecting" | "interview" | "processing" | "verdict" | "error";

type Game = { gameToken: string; gid: string; checks: string[]; maxSeconds: number };

export type Scan = {
  check: number;
  humanity: number;
  signals: ClipSignals;
  report: string;
  laughRequested: boolean;
  scanToken: string;
};

export type Verdict = {
  score: number;
  passed: boolean;
  label: string;
  line: string;
  quote: string | null;
  breakdown: {
    voice: number | null;
    content: number | null;
    laughAuthenticity: number | null;
    scripted: number | null;
    expressiveness: number | null;
    aiSpeak: number | null;
    contentSources: string[];
    checksScanned: number;
  };
  perCheck: Array<{ n: number; text: string; score: number | null; laugh: boolean }>;
  audio: string | null;
  shareId: string;
};

const SCAN_TIMEOUT_MS = 7000;
const pct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${Math.round(n * 100)}%`);

/** Highest "check N" the officer has announced in this text, 0-based. */
function highestCheck(text: string): number | null {
  let best: number | null = null;
  for (const m of text.matchAll(/check\s+(one|two|three|four|1|2|3|4)\b/gi)) {
    const w = m[1].toLowerCase();
    const idx = ["one", "two", "three", "four"].indexOf(w);
    const n = idx >= 0 ? idx : Number(w) - 1;
    if (best === null || n > best) best = n;
  }
  return best;
}

const isScannerEcho = (text: string) => /\[\s*scanner/i.test(text);

export function NotARobot() {
  const [phase, setPhase] = useState<Phase>("landing");
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<ConversationMessage[]>([]);
  const [officerSpeaking, setOfficerSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [currentCheck, setCurrentCheck] = useState<number | null>(null);
  const [scans, setScans] = useState<Record<number, Scan>>({});
  const [scanning, setScanning] = useState<number | null>(null);
  const [checks, setChecks] = useState<string[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [voiceScanOffline, setVoiceScanOffline] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [processingStep, setProcessingStep] = useState(0);
  const [copied, setCopied] = useState(false);

  const conversationRef = useRef<VoiceConversation | null>(null);
  const recorderRef = useRef<AnswerRecorder | null>(null);
  const gameRef = useRef<Game | null>(null);
  const turnsRef = useRef<ConversationMessage[]>([]);
  const currentCheckRef = useRef<number | null>(null);
  const checkLinesRef = useRef<Record<number, string>>({});
  const scanStateRef = useRef<Record<number, "pending" | "done">>({});
  const scanTokensRef = useRef<Record<number, string>>({});
  const pendingScansRef = useRef<Set<Promise<void>>>(new Set());
  const wrapUpRef = useRef(false);
  const endingRef = useRef(false);
  const clickedAtRef = useRef(0);
  const firstAudioRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const levelRaf = useRef(0);
  const wrapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Development-only visual QA of the later screens. Dead code in production builds.
    if (process.env.NODE_ENV === "development") {
      const preview = new URLSearchParams(window.location.search).get("preview");
      if (preview) {
        void import("@/lib/dev-preview").then(({ devPreview }) => {
          const demo = devPreview();
          setChecks(demo.checks);
          setTurns(demo.turns);
          setScans(demo.scans);
          setCurrentCheck(2);
          setScanning(2);
          setSecondsLeft(84);
          setOfficerSpeaking(true);
          if (preview === "verdict") setVerdict(demo.verdict);
          setPhase(preview === "verdict" ? "verdict" : preview === "processing" ? "processing" : "interview");
        });
        return;
      }
    }
    const attr = readAttribution();
    track("page_view", { ref: attr.ref, source: attr.utmSource, medium: attr.utmMedium, campaign: attr.utmCampaign });
    return () => {
      void conversationRef.current?.endSession();
      void recorderRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  // Countdown: the server caps the session too; this is the visible clock.
  useEffect(() => {
    if (phase !== "interview" || secondsLeft === null) return;
    if (secondsLeft <= 0) {
      void finishInterview("timeout");
      return;
    }
    const t = setTimeout(() => setSecondsLeft((s) => (s === null ? s : s - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, secondsLeft]);

  const feedOfficer = useCallback((text: string) => {
    const conv = conversationRef.current;
    if (!conv || endingRef.current) return;
    conv.sendChatMessage(text).catch(() => undefined);
    track("scanner_fed", { inconclusive: text.includes("inconclusive") });
  }, []);

  const scanAnswer = useCallback(
    (check: number, wav: Blob, seconds: number) => {
      const game = gameRef.current;
      if (!game) return;
      scanStateRef.current[check] = "pending";
      setScanning(check);
      const officerLine = checkLinesRef.current[check] || game.checks[check] || "";
      const lastUser = [...turnsRef.current].reverse().find((t) => t.source === "user" && !isScannerEcho(t.text));
      const form = new FormData();
      form.append("gameToken", game.gameToken);
      form.append("check", String(check));
      form.append("officerLine", officerLine);
      form.append("answerText", lastUser?.text ?? "");
      form.append("audio", wav, "answer.wav");

      let fed = false;
      const timer = setTimeout(() => {
        fed = true;
        feedOfficer("[SCANNER] Scan inconclusive.");
      }, SCAN_TIMEOUT_MS);
      const started = performance.now();

      const p = fetch("/api/scan", { method: "POST", body: form })
        .then(async (res) => {
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.error || "scan failed");
          const scan = body as Scan;
          scanTokensRef.current[check] = scan.scanToken;
          setScans((prev) => ({ ...prev, [check]: scan }));
          track("scan_completed", {
            check,
            humanity: scan.humanity,
            ms: Math.round(performance.now() - started),
            clipSeconds: Math.round(seconds * 10) / 10,
          });
          if (!fed) feedOfficer(scan.report);
        })
        .catch(() => {
          track("scan_failed", { check });
          if (!fed) feedOfficer("[SCANNER] Scan inconclusive.");
        })
        .finally(() => {
          clearTimeout(timer);
          fed = true;
          scanStateRef.current[check] = "done";
          setScanning((s) => (s === check ? null : s));
          pendingScansRef.current.delete(p);
        });
      pendingScansRef.current.add(p);
    },
    [feedOfficer],
  );

  const onAnswerEnded = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    const clip = rec.finish();
    const check = currentCheckRef.current;
    if (!clip || check === null || scanStateRef.current[check]) return;
    scanAnswer(check, clip.wav, clip.seconds);
  }, [scanAnswer]);

  async function finishInterview(reason: "wrapup" | "hangup" | "timeout" | "disconnect") {
    if (endingRef.current) return;
    endingRef.current = true;
    if (wrapTimerRef.current) clearTimeout(wrapTimerRef.current);
    track("session_ended", { reason, checksReached: (currentCheckRef.current ?? -1) + 1 });
    const conv = conversationRef.current;
    conversationRef.current = null;
    // A last answer may still be in the buffer if the call ended mid-sentence.
    onAnswerEnded();
    await conv?.endSession().catch(() => undefined);
    cancelAnimationFrame(levelRaf.current);
    await recorderRef.current?.stop();
    recorderRef.current = null;
    setOfficerSpeaking(false);
    setPhase("processing");
    setProcessingStep(0);

    const pending = [...pendingScansRef.current];
    await Promise.race([Promise.allSettled(pending), new Promise((r) => setTimeout(r, SCAN_TIMEOUT_MS))]);
    setProcessingStep(1);

    const game = gameRef.current;
    const transcript = turnsRef.current
      .filter((t) => t.text.trim() && !isScannerEcho(t.text))
      .map((t) => ({ role: t.source === "agent" ? "officer" : "subject", text: t.text.trim().slice(0, 1200) }));
    if (!game || !transcript.some((t) => t.role === "subject")) {
      setError("No answers made it to the Department. The interview needs your voice. Try again.");
      setPhase("error");
      return;
    }
    try {
      const res = await fetch("/api/verdict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameToken: game.gameToken, scanTokens: Object.values(scanTokensRef.current), transcript }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Verdict failed.");
      setProcessingStep(2);
      const v = body as Verdict;
      setVerdict(v);
      setPhase("verdict");
      track("verdict_shown", { score: v.score, passed: v.passed, label: v.label, scanned: v.breakdown.checksScanned });
      if (v.audio) {
        const audio = new Audio(v.audio);
        audioRef.current = audio;
        audio.play().then(() => track("verdict_audio_played", { auto: true })).catch(() => undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The Department lost your file. Try again.");
      setPhase("error");
    }
  }

  function resetState() {
    endingRef.current = false;
    wrapUpRef.current = false;
    firstAudioRef.current = false;
    currentCheckRef.current = null;
    checkLinesRef.current = {};
    scanStateRef.current = {};
    scanTokensRef.current = {};
    pendingScansRef.current = new Set();
    turnsRef.current = [];
    setTurns([]);
    setScans({});
    setScanning(null);
    setCurrentCheck(null);
    setVerdict(null);
    setError(null);
    setMuted(false);
    setVoiceScanOffline(false);
    audioRef.current?.pause();
  }

  async function begin() {
    if (phase !== "landing" && phase !== "error") return;
    resetState();
    clickedAtRef.current = performance.now();
    track("checkbox_clicked", { retry: phase === "error" });
    setPhase("connecting");

    const recorder = new AnswerRecorder();
    recorder.prime();
    recorderRef.current = recorder;
    try {
      await recorder.start();
    } catch {
      track("mic_denied");
      setError("The interview is by voice, so the Department needs your microphone. Allow it in your browser and try again.");
      setPhase("error");
      return;
    }
    let smoothed = 0;
    recorder.onLevel = (rms) => {
      smoothed = smoothed * 0.8 + Math.min(1, rms * 6) * 0.2;
    };
    let lastPaint = 0;
    const pump = (now: number) => {
      if (now - lastPaint > 80) {
        lastPaint = now;
        setMicLevel(smoothed);
      }
      levelRaf.current = requestAnimationFrame(pump);
    };
    levelRaf.current = requestAnimationFrame(pump);

    let session: Game & { transport?: "livekit" | "daily"; transportToken: string; transportUrl: string };
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(readAttribution()),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not reach the Department.");
      session = body;
    } catch (err) {
      await recorder.stop();
      cancelAnimationFrame(levelRaf.current);
      setError(err instanceof Error ? err.message : "Could not reach the Department.");
      setPhase("error");
      track("error", { kind: "session" });
      return;
    }
    gameRef.current = { gameToken: session.gameToken, gid: session.gid, checks: session.checks, maxSeconds: session.maxSeconds };
    setChecks(session.checks);

    try {
      const conv = await VoiceConversation.create({
        transport: session.transport,
        transportToken: session.transportToken,
        transportUrl: session.transportUrl,
        onMessage: (m) => {
          if (isScannerEcho(m.text)) return;
          const next = reconcileTranscript(turnsRef.current, m);
          turnsRef.current = next;
          setTurns(next);
          if (m.source !== "agent") return;
          const lastAgent = [...next].reverse().find((t) => t.source === "agent");
          if (!lastAgent) return;
          const idx = highestCheck(lastAgent.text);
          if (idx !== null && (currentCheckRef.current === null || idx >= currentCheckRef.current)) {
            currentCheckRef.current = idx;
            setCurrentCheck(idx);
            // Keep only "Check N: ..." onward; the turn may also hold the reaction to the previous check.
            const all = [...lastAgent.text.matchAll(/check\s+(one|two|three|four|1|2|3|4)\b/gi)];
            const at = all.length ? (all[all.length - 1].index ?? 0) : 0;
            checkLinesRef.current[idx] = lastAgent.text.slice(at);
          }
          if (isWrapUp(lastAgent.text)) wrapUpRef.current = true;
        },
        onModeChange: (mode) => {
          const speaking = mode === "speaking";
          setOfficerSpeaking(speaking);
          if (wrapTimerRef.current) {
            clearTimeout(wrapTimerRef.current);
            wrapTimerRef.current = null;
          }
          if (speaking) {
            if (!firstAudioRef.current) {
              firstAudioRef.current = true;
              track("first_officer_audio", { ms: Math.round(performance.now() - clickedAtRef.current) });
            }
            onAnswerEnded();
          } else {
            if (wrapUpRef.current) {
              // Wait out short pauses between the officer's closing sentences.
              wrapTimerRef.current = setTimeout(() => void finishInterview("wrapup"), 1600);
              return;
            }
            recorderRef.current?.begin();
          }
        },
        onDisconnect: () => {
          if (!endingRef.current) void finishInterview("disconnect");
        },
        onError: () => undefined,
      });
      conversationRef.current = conv;
      setSecondsLeft(session.maxSeconds);
      setPhase("interview");
      track("session_started", { gid: session.gid });
      // If the parallel capture never delivers frames (some mobile browsers),
      // the interview still runs; only the voice scanner goes offline.
      setTimeout(() => {
        if (recorderRef.current && !recorderRef.current.healthy) setVoiceScanOffline(true);
      }, 4000);
    } catch (err) {
      await recorder.stop();
      cancelAnimationFrame(levelRaf.current);
      setError(err instanceof Error ? `Connection failed: ${err.message}` : "Connection failed.");
      setPhase("error");
      track("error", { kind: "connect" });
    }
  }

  async function toggleMute() {
    const conv = conversationRef.current;
    if (!conv) return;
    const next = !muted;
    await conv.setMicMuted(next).catch(() => undefined);
    setMuted(next);
  }

  const scanList = Object.values(scans).sort((a, b) => a.check - b.check);
  const liveHumanity = scanList.length ? Math.round(scanList.reduce((a, s) => a + s.humanity, 0) / scanList.length) : null;
  const lastScan = scanList.length ? scanList.reduce((a, s) => (s.check > a.check ? s : a)) : null;
  // No query string: X and LinkedIn pass a referrer, so the source is still known. A short custom
  // domain can be set with NEXT_PUBLIC_SHARE_BASE_URL to shorten links further.
  const shareBase = process.env.NEXT_PUBLIC_SHARE_BASE_URL || (typeof window !== "undefined" ? window.location.origin : "");
  const shareUrl = verdict ? `${shareBase.replace(/\/$/, "")}/v/${verdict.shareId}` : "";

  function shareText(v: Verdict) {
    return v.passed
      ? `I passed the voice CAPTCHA. ${v.score}% human. Officer's note: "${v.line}" Can you pass?`
      : `An AI interviewed me for about 2 minutes and decided I'm probably a bot (${v.score}% human). Officer's note: "${v.line}" Can you pass?`;
  }

  function share(channel: "x" | "linkedin" | "copy" | "native") {
    if (!verdict) return;
    track("share_clicked", { channel, passed: verdict.passed, score: verdict.score });
    const url = shareUrl;
    if (channel === "x") {
      window.open(`https://x.com/intent/post?text=${encodeURIComponent(shareText(verdict))}&url=${encodeURIComponent(url)}`, "_blank", "noopener");
    } else if (channel === "linkedin") {
      window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`, "_blank", "noopener");
    } else if (channel === "native" && navigator.share) {
      navigator.share({ title: "I'm Not a Robot", text: shareText(verdict), url }).catch(() => undefined);
    } else {
      navigator.clipboard?.writeText(`${shareText(verdict)} ${url}`).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      });
    }
  }

  const live = phase === "interview";
  const visibleTurns = turns.filter((t) => t.text.trim() && !isScannerEcho(t.text)).slice(-6);
  const lastTurn = visibleTurns[visibleTurns.length - 1];
  const latestOfficer = captionTail([...visibleTurns].reverse().find((t) => t.source === "agent")?.text ?? "");
  const latestYou = lastTurn && lastTurn.source === "user" ? lastTurn.text : "";

  const clock = secondsLeft !== null ? formatClock(secondsLeft) : "--:--";
  const officerState = officerSpeaking ? "speaking" : scanning !== null ? "scanning your voice" : "listening";
  const onLanding = phase === "landing" || phase === "connecting" || phase === "error";

  return (
    <main className="desk">
      <div className="sheet">
        <FormHeader
          right={
            live ? (
              <>
                <span className="lbl">Status</span>
                <span className="val live-val">
                  <i className="dot" /> In progress
                </span>
              </>
            ) : undefined
          }
        />

        {onLanding && (
          <section className="landing">
            <p className="preamble">
              <span className="lbl-inline">Preamble</span> Bots now beat humans at CAPTCHAs.<sup>1</sup>
            </p>
            <h1>
              SO THE CHECKBOX NOW{" "}
              <span className="circled">
                INTERVIEWS YOU.
                <svg className="circle-svg" viewBox="0 0 300 90" preserveAspectRatio="none" aria-hidden>
                  <path
                    pathLength="1"
                    vectorEffect="non-scaling-stroke"
                    d="M24 46 C14 20 110 8 190 10 C262 12 296 26 292 48 C288 72 200 82 120 80 C50 78 6 68 14 40 C18 26 40 18 70 14"
                  />
                </svg>
              </span>
            </h1>

            <div className="form-grid">
              <div className="col-a">
                <div className="cell item">
                  <span className="lbl">1. Subject&apos;s declaration</span>
                  <p className="declaration">I, the undersigned, declare under penalty of further questions that I am not a robot.</p>
                  <div className={`captcha ${phase === "connecting" ? "is-connecting" : ""}`}>
                    <button
                      className="captcha-box"
                      onClick={begin}
                      disabled={phase === "connecting"}
                      aria-label="I'm not a robot. Starts a voice interview of about 2 minutes."
                    >
                      {phase === "connecting" ? <span className="spinner" aria-hidden /> : <span className="box" aria-hidden />}
                      <span className="captcha-label">I&apos;m not a robot</span>
                    </button>
                    <div className="sig" aria-hidden>
                      <span className="sig-x">x</span>
                      <span className="sig-line" />
                      <span className="sig-note">signature (voice)</span>
                    </div>
                  </div>
                  <p className="notice">
                    {phase === "connecting"
                      ? "Connecting you to an examiner…"
                      : "Notice: checking this box begins a voice interview of about 2 minutes. Microphone required. Answers are analyzed by Speko to score the game; this site does not store recordings."}
                  </p>
                </div>

                {error && (
                  <div className="cell item error" role="alert">
                    <span className="lbl">Rejected</span>
                    {error}
                  </div>
                )}

                <div className="cell item">
                  <span className="lbl">2. Procedure</span>
                  <ol className="how">
                    <li>
                      <b>Four checks.</b> An officer asks you to do very human things. Out loud.
                    </li>
                    <li>
                      <b>Voice scan.</b> Speko&apos;s audio evaluator scores how you sound, not just what you say.
                    </li>
                    <li>
                      <b>Determination.</b> 65 or above passes. No appeals. (There is an appeal button.)
                    </li>
                  </ol>
                </div>
              </div>

              <div className="col-b">
                <div className="cell item">
                  <span className="lbl">3. Examiner</span>
                  <div className="exam">
                    <div className="photo">
                      <Officer size={124} square />
                    </div>
                    <dl className="typed">
                      <div><dt>Name</dt><dd>PRUITT, R.</dd></div>
                      <div><dt>Badge</dt><dd>7B</dd></div>
                      <div><dt>Disposition</dt><dd>UNCONVINCED</dd></div>
                    </dl>
                  </div>
                </div>
                <div className="cell item">
                  <span className="lbl">4. Required checks · drawn at random</span>
                  <ul className="reqs">
                    <li><span className="tick" /> Laugh on command</li>
                    <li><span className="tick" /> Tell a story about your day</li>
                    <li><span className="tick" /> Say a line with feeling</li>
                    <li><span className="tick" /> Make an involuntary noise</li>
                  </ul>
                  <div className="req-foot">
                    <span>Time allowed: about 2 min</span>
                    <span className="pending">PENDING</span>
                  </div>
                </div>
              </div>
            </div>

            <footer className="foot">
              <span className="copyline">COPY 1 — SUBJECT</span>
              <span>
                Built on <a href="https://speko.ai" target="_blank" rel="noreferrer">Speko</a> voice agents, audio evaluation, routing and TTS.
              </span>
              <span>
                <sup>1</sup> Searles et al., &ldquo;An Empirical Study &amp; Evaluation of Modern CAPTCHAs&rdquo;, UC Irvine, 2023.{" "}
                <a href="https://arxiv.org/abs/2307.12108" target="_blank" rel="noreferrer">arXiv:2307.12108</a>
              </span>
              <span>A comedy game. It cannot actually tell humans from bots. Neither can CAPTCHAs, apparently.</span>
            </footer>
          </section>
        )}

        {phase === "interview" && (
          <section className="interview form-grid-1">
            <div className="row r2">
              <div className="cell">
                <span className="lbl">Examiner</span>
                <div className="exam-line">
                  <div className={`photo sm ${officerSpeaking ? "is-speaking" : ""}`}>
                    <Officer size={64} square speaking={officerSpeaking} />
                  </div>
                  <div className="exam-meta">
                    <div className="val big">PRUITT, R.</div>
                    <div className="state">{officerState}</div>
                  </div>
                  <Bars active={officerSpeaking} level={officerSpeaking ? 0.7 : 0.05} label="officer" />
                </div>
              </div>
              <div className="cell clock-cell" aria-live="off">
                <span className="lbl">Time remaining</span>
                <span className="val clock">{clock}</span>
              </div>
            </div>

            <div className="cell statement">
              <span className="lbl">Examiner&apos;s statement</span>
              <p className="caption">{latestOfficer || "…"}</p>
              {latestYou && (
                <p className="caption-you">
                  <b>SUBJECT</b> {latestYou}
                </p>
              )}
            </div>

            <div className="cell index" aria-live="polite">
              <span className="lbl">Humanity index · voice scan</span>
              <div className={`index-n ${liveHumanity !== null && liveHumanity < 65 ? "is-low" : ""}`}>
                {liveHumanity === null ? "—" : liveHumanity}
                <small>/100</small>
              </div>
              <div className="ruler">
                <div className="ruler-scale" />
                <div className="ruler-pass" style={{ left: "65%" }}>
                  <span>PASS 65</span>
                </div>
                <div className="ruler-mark" style={{ left: `${liveHumanity ?? 0}%`, opacity: liveHumanity === null ? 0 : 1 }} />
              </div>
              <div className="ruler-nums">
                <span>0</span>
                <span>25</span>
                <span>50</span>
                <span>75</span>
                <span>100</span>
              </div>
              {voiceScanOffline && <div className="meter-note">Voice scanner offline on this device. Answers still count.</div>}
            </div>

            {lastScan && (
              <div className="row findings" key={lastScan.check}>
                {lastScan.laughRequested && (
                  <div className={`cell find ${1 - (lastScan.signals.laughGenuine ?? 0) > 0.5 ? "bad" : "good"}`}>
                    <span className="lbl">Laugh forced</span>
                    <span className="val">{pct(lastScan.signals.laughGenuine === null ? null : 1 - lastScan.signals.laughGenuine)}</span>
                  </div>
                )}
                <div className="cell find">
                  <span className="lbl">Tone</span>
                  <span className="val">{lastScan.signals.tone.toUpperCase()}</span>
                </div>
                <div className={`cell find ${lastScan.signals.scripted > 0.5 ? "bad" : ""}`}>
                  <span className="lbl">Scripted</span>
                  <span className="val">{pct(lastScan.signals.scripted)}</span>
                </div>
                <div className="cell find">
                  <span className="lbl">Expressive</span>
                  <span className="val">{pct(lastScan.signals.expressiveness)}</span>
                </div>
              </div>
            )}

            <ol className="checks">
              {checks.map((c, i) => {
                const sc = scans[i];
                const state = sc ? "done" : scanning === i ? "scanning" : currentCheck === i ? "active" : currentCheck !== null && i < currentCheck ? "skipped" : "todo";
                return (
                  <li key={i} className={`check cell is-${state}`}>
                    <span className="cbox" aria-hidden>
                      {state === "done" && (
                        <svg viewBox="0 0 24 24">
                          <path pathLength="1" d="M4 5 L20 19 M19 4 L5 20" />
                        </svg>
                      )}
                      {state === "scanning" && <i />}
                    </span>
                    <span className="check-text">
                      <b>{i + 1}.</b> {c}
                    </span>
                    <span className="check-score">{sc ? sc.humanity : ""}</span>
                  </li>
                );
              })}
            </ol>

            <div className="transcript" aria-label="Transcript">
              {visibleTurns.map((t, i) => (
                <p key={`${t.source}-${t.segmentId ?? i}`} className={`line ${t.source === "agent" ? "officer-line" : "you-line"}`}>
                  <b>{t.source === "agent" ? "OFFICER" : "SUBJECT"}</b> {t.text}
                </p>
              ))}
              <div ref={transcriptEndRef} />
            </div>

            <div className="controls">
              <div className="you-mic">
                <span>Subject</span>
                <Bars active={!muted && micLevel > 0.05} level={muted ? 0 : micLevel} label="you" />
              </div>
              <button className="btn" onClick={toggleMute}>{muted ? "Unmute" : "Mute"}</button>
              <button className="btn danger" onClick={() => void finishInterview("hangup")}>End interview</button>
            </div>
            {currentCheck !== null && isLaughRequest(checks[currentCheck] ?? "") && !scans[currentCheck] && (
              <p className="hint">Note: the scanner can tell a real laugh from a performed one.</p>
            )}
          </section>
        )}

        {phase === "processing" && (
          <section className="processing" aria-live="polite">
            <div className="cell proc-cell">
              <span className="lbl">Filing</span>
              <div className="proc-head">
                <Seal size={64} spinning />
                <h2>Processing your humanity</h2>
              </div>
              <ul>
                <li className={processingStep >= 0 ? "on" : ""}>Finishing voice scans · Speko audio evaluation</li>
                <li className={processingStep >= 1 ? "on" : ""}>Reviewing your answers · Speko routed LLM</li>
                <li className={processingStep >= 2 ? "on" : ""}>Examiner dictating determination · Speko TTS</li>
              </ul>
            </div>
          </section>
        )}

        {phase === "verdict" && verdict && (
          <section className="verdict">
            <div className="row r2 v-top">
              <div className="cell determination">
                <span className="lbl">5. Determination</span>
                <div className={`stamp ${verdict.passed ? "pass" : "fail"}`}>{verdict.passed ? "Verified human" : "Bot suspected"}</div>
                <div className="class-label">Classification: {verdict.label}</div>
              </div>
              <div className="cell index-cell">
                <span className="lbl">6. Humanity index</span>
                <div className="index-n big">
                  {verdict.score}
                  <small>%</small>
                </div>
              </div>
            </div>

            <div className="cell remarks">
              <span className="lbl">7. Examiner&apos;s remarks</span>
              <div className="note">
                <div className="photo sm">
                  <Officer size={64} square suspicious={!verdict.passed} />
                </div>
                <p className="pen">{verdict.line}</p>
              </div>
              {verdict.quote && (
                <p className="quote">
                  Most human moment on file: <q>{verdict.quote}</q>
                </p>
              )}
            </div>

            <div className="actions">
              <button className="btn primary" onClick={() => share("x")}>Share on X</button>
              <button className="btn primary" onClick={() => share("linkedin")}>Share on LinkedIn</button>
              <button className="btn" onClick={() => share(typeof navigator !== "undefined" && "share" in navigator ? "native" : "copy")}>
                {copied ? "Copied" : "Copy link"}
              </button>
              {verdict.audio && (
                <button
                  className="btn"
                  onClick={() => {
                    const a = audioRef.current ?? new Audio(verdict.audio!);
                    audioRef.current = a;
                    a.currentTime = 0;
                    void a.play();
                    track("verdict_audio_played", { auto: false });
                  }}
                >
                  ▶ Hear it read aloud
                </button>
              )}
            </div>

            <table className="receipt">
              <caption>8. How the index was calculated</caption>
              <tbody>
                {verdict.perCheck.map((c) => (
                  <tr key={c.n}>
                    <th scope="row">
                      {c.n}. {c.text.length > 54 ? `${c.text.slice(0, 52)}…` : c.text}
                    </th>
                    <td>{c.score ?? "—"}</td>
                  </tr>
                ))}
                <tr className="sub">
                  <th scope="row">Voice (average of scanned checks)</th>
                  <td>{verdict.breakdown.voice ?? "—"}</td>
                </tr>
                <tr className="sub">
                  <th scope="row">
                    Answers (content review)
                    {verdict.breakdown.contentSources.length > 0 && (
                      <span className="reviewers">read by {verdict.breakdown.contentSources.map((m) => m.split("/").pop()).join(" · ")}</span>
                    )}
                  </th>
                  <td>{verdict.breakdown.content ?? "—"}</td>
                </tr>
                <tr className="total">
                  <th scope="row">Final: 60% voice + 40% answers</th>
                  <td>{verdict.score}</td>
                </tr>
              </tbody>
            </table>

            <div className="verdict-foot">
              <button
                className="appeal"
                onClick={() => {
                  track("retake_clicked", { passed: verdict.passed });
                  resetState();
                  setPhase("landing");
                }}
              >
                File an appeal (take it again)
              </button>
              <p className="disclaimer">Accents, speech differences, shyness and bad microphones all change these numbers. They say nothing about you.</p>
              <p className="disclaimer">A parody. The humanity index is a fictional entertainment score from Speko audio evaluations and an LLM. It does not detect AI or prove anyone is human.</p>
              <p className="copyline">COPY 1 — SUBJECT</p>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

/** Consecutive officer lines merge into one turn; the caption shows only the latest sentences. */
function captionTail(text: string, max = 170) {
  const sentences = text.trim().match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  let out = "";
  for (let i = sentences.length - 1; i >= 0; i--) {
    const next = sentences[i] + out;
    if (next.trim().length > max && out) break;
    out = next;
  }
  return out.trim();
}

function formatClock(s: number) {
  const m = Math.floor(Math.max(0, s) / 60);
  const r = Math.max(0, s) % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function Bars({ active, level, label }: { active: boolean; level: number; label: string }) {
  return (
    <div className={`bars ${active ? "on" : ""}`} aria-hidden data-who={label}>
      {[0.55, 0.9, 0.7, 1, 0.6].map((m, i) => (
        <span key={i} style={{ transform: `scaleY(${0.15 + Math.min(1, level * 1.6) * m})` }} />
      ))}
    </div>
  );
}
