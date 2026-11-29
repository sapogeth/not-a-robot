"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceConversation, reconcileTranscript, type ConversationMessage } from "@spekoai/client";
import { AnswerRecorder } from "@/lib/answer-recorder";
import { readAttribution, track } from "@/lib/analytics";
import { isLaughRequest, isWrapUp } from "@/lib/checks";
import type { ClipSignals } from "@/lib/scoring";
import { Seal } from "@/components/seal";

type Phase = "landing" | "connecting" | "interview" | "processing" | "verdict" | "error";

type Game = { gameToken: string; gid: string; checks: string[]; maxSeconds: number };

type Scan = {
  check: number;
  humanity: number;
  signals: ClipSignals;
  report: string;
  laughRequested: boolean;
  scanToken: string;
};

type Verdict = {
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
    checksScanned: number;
  };
  perCheck: Array<{ n: number; text: string; score: number | null; laugh: boolean }>;
  audio: string | null;
  shareToken: string;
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
    // Development-only visual QA of the later screens. Never active in production builds.
    if (process.env.NODE_ENV === "development") {
      const preview = new URLSearchParams(window.location.search).get("preview");
      if (preview) {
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
  const shareUrl = verdict && typeof window !== "undefined" ? `${window.location.origin}/v/${verdict.shareToken}` : "";

  function shareText(v: Verdict) {
    return v.passed
      ? `I passed the voice CAPTCHA. ${v.score}% human. Officer's note: "${v.line}" Can you pass?`
      : `An AI interviewed me for 90 seconds and decided I'm probably a bot (${v.score}% human). Officer's note: "${v.line}" Can you pass?`;
  }

  function share(channel: "x" | "linkedin" | "copy" | "native") {
    if (!verdict) return;
    track("share_clicked", { channel, passed: verdict.passed, score: verdict.score });
    const url = `${shareUrl}?utm_source=${channel}&utm_medium=share&ref=${gameRef.current?.gid ?? ""}`;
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

  return (
    <main className="page">
      <header className="topbar">
        <div className="topbar-brand">
          <Seal size={30} />
          <div>
            <div className="dept">Department of Human Verification</div>
            <div className="form-no">Form DHV-7B · Voice CAPTCHA</div>
          </div>
        </div>
        {live && (
          <div className="live-pill" aria-live="polite">
            <span className="dot" /> LIVE · {secondsLeft !== null ? formatClock(secondsLeft) : "--:--"}
          </div>
        )}
      </header>

      {(phase === "landing" || phase === "connecting" || phase === "error") && (
        <section className="landing">
          <p className="kicker">
            Bots now beat humans at CAPTCHAs.<sup>1</sup>
          </p>
          <h1>
            So the checkbox <br />
            now <mark>interviews you.</mark>
          </h1>

          <div className={`captcha ${phase === "connecting" ? "is-connecting" : ""}`}>
            <button
              className="captcha-box"
              onClick={begin}
              disabled={phase === "connecting"}
              aria-label="I'm not a robot. Starts a 90-second voice interview."
            >
              {phase === "connecting" ? <span className="spinner" aria-hidden /> : <span className="box" aria-hidden />}
              <span className="captcha-label">I&apos;m not a robot</span>
            </button>
            <div className="captcha-side">
              <Seal size={34} />
              <span>DHV</span>
            </div>
            <p className="fine-print">
              {phase === "connecting"
                ? "Connecting you to an officer…"
                : "Checking this box starts a ~90-second voice interview. Microphone required. Your answers are analyzed by Speko to score the game; this site does not store recordings."}
            </p>
          </div>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <ol className="how">
            <li>
              <b>4 checks.</b> An officer asks you to do very human things. Out loud.
            </li>
            <li>
              <b>Your voice is scanned.</b> Speko&apos;s audio evaluator scores how you sound, not just what you say.
            </li>
            <li>
              <b>You get a humanity score.</b> 65+ passes. No appeals. (There is an appeal button.)
            </li>
          </ol>

          <footer className="foot">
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
        <section className="interview">
          <div className="officer">
            <div className={`badge ${officerSpeaking ? "is-speaking" : ""}`}>
              <Seal size={56} />
            </div>
            <div className="officer-meta">
              <div className="officer-name">Officer Pruitt</div>
              <div className="officer-state">{officerSpeaking ? "speaking" : scanning !== null ? "scanning your voice…" : "listening"}</div>
            </div>
            <Bars active={officerSpeaking} level={officerSpeaking ? 0.7 : 0.05} label="officer" />
            {latestOfficer && <p className="caption">{latestOfficer}</p>}
            {latestYou && (
              <p className="caption-you">
                <b>YOU</b> {latestYou}
              </p>
            )}
          </div>

          <div className="meter" aria-live="polite">
            <div className="meter-label">Humanity · voice scan</div>
            <div className={`meter-value ${liveHumanity !== null && liveHumanity < 65 ? "is-low" : ""}`}>
              {liveHumanity === null ? "—" : liveHumanity}
              <span>/100</span>
            </div>
            <div className="meter-track">
              <div className="meter-fill" style={{ width: `${liveHumanity ?? 0}%` }} />
              <div className="meter-pass" style={{ left: "65%" }} title="pass line" />
            </div>
            {voiceScanOffline && <div className="meter-note">Voice scanner offline on this device. Answers still count.</div>}
          </div>

          {lastScan && (
            <div className="readout" key={lastScan.check}>
              {lastScan.laughRequested && (
                <span className={`stamp-chip ${(lastScan.signals.laughGenuine ?? 0) < 0.5 ? "bad" : "good"}`}>
                  Laugh {pct(lastScan.signals.laughGenuine)} genuine
                </span>
              )}
              <span className="stamp-chip">Tone: {lastScan.signals.tone}</span>
              <span className={`stamp-chip ${lastScan.signals.scripted > 0.5 ? "bad" : ""}`}>Scripted {pct(lastScan.signals.scripted)}</span>
              <span className="stamp-chip">Expressive {pct(lastScan.signals.expressiveness)}</span>
            </div>
          )}

          <ol className="checks">
            {checks.map((c, i) => {
              const s = scans[i];
              const state = s ? "done" : scanning === i ? "scanning" : currentCheck === i ? "active" : currentCheck !== null && i < currentCheck ? "skipped" : "todo";
              return (
                <li key={i} className={`check is-${state}`}>
                  <span className="check-no">{i + 1}</span>
                  <span className="check-text">{c}</span>
                  <span className="check-score">{s ? s.humanity : state === "scanning" ? "…" : ""}</span>
                </li>
              );
            })}
          </ol>

          <div className="transcript" aria-label="Transcript">
            {visibleTurns.map((t, i) => (
              <p key={`${t.source}-${t.segmentId ?? i}`} className={`line ${t.source === "agent" ? "officer-line" : "you-line"}`}>
                <b>{t.source === "agent" ? "OFFICER" : "YOU"}</b> {t.text}
              </p>
            ))}
            <div ref={transcriptEndRef} />
          </div>

          <div className="controls">
            <div className="you-mic">
              <span>You</span>
              <Bars active={!muted && micLevel > 0.05} level={muted ? 0 : micLevel} label="you" />
            </div>
            <button className="btn ghost" onClick={toggleMute}>{muted ? "Unmute" : "Mute"}</button>
            <button className="btn danger" onClick={() => void finishInterview("hangup")}>End interview</button>
          </div>
          {currentCheck !== null && isLaughRequest(checks[currentCheck] ?? "") && !scans[currentCheck] && (
            <p className="hint">Tip: the scanner can tell a real laugh from a performed one.</p>
          )}
        </section>
      )}

      {phase === "processing" && (
        <section className="processing" aria-live="polite">
          <Seal size={72} spinning />
          <h2>Processing your humanity</h2>
          <ul>
            <li className={processingStep >= 0 ? "on" : ""}>Finishing voice scans · Speko audio evaluation</li>
            <li className={processingStep >= 1 ? "on" : ""}>Reviewing your answers · Speko routed LLM</li>
            <li className={processingStep >= 2 ? "on" : ""}>Officer is dictating your verdict · Speko TTS</li>
          </ul>
        </section>
      )}

      {phase === "verdict" && verdict && (
        <section className="verdict">
          <div className={`stamp ${verdict.passed ? "pass" : "fail"}`}>{verdict.passed ? "Verified human" : "Bot suspected"}</div>
          <div className="score">
            <span className="score-n">{verdict.score}%</span>
            <span className="score-unit">human</span>
          </div>
          <div className="class-label">Classification: {verdict.label}</div>
          <blockquote className="note">
            <span>Officer&apos;s note</span>
            {verdict.line}
          </blockquote>
          {verdict.quote && (
            <p className="quote">
              Most human moment: <q>{verdict.quote}</q>
            </p>
          )}
          <table className="receipt">
            <caption>How your score was calculated</caption>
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
                <th scope="row">Answers (content review)</th>
                <td>{verdict.breakdown.content ?? "—"}</td>
              </tr>
              <tr className="total">
                <th scope="row">Final: 60% voice + 40% answers</th>
                <td>{verdict.score}</td>
              </tr>
            </tbody>
          </table>
          {verdict.audio && (
            <button
              className="btn ghost"
              onClick={() => {
                const a = audioRef.current ?? new Audio(verdict.audio!);
                audioRef.current = a;
                a.currentTime = 0;
                void a.play();
                track("verdict_audio_played", { auto: false });
              }}
            >
              ▶ Hear the officer read it
            </button>
          )}
          <div className="share">
            <button className="btn primary" onClick={() => share("x")}>Share on X</button>
            <button className="btn primary" onClick={() => share("linkedin")}>Share on LinkedIn</button>
            <button className="btn ghost" onClick={() => share(typeof navigator !== "undefined" && "share" in navigator ? "native" : "copy")}>
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <button
            className="link"
            onClick={() => {
              track("retake_clicked", { passed: verdict.passed });
              resetState();
              setPhase("landing");
            }}
          >
            File an appeal (take it again)
          </button>
          <p className="disclaimer">A parody. The humanity score is a fictional entertainment score from Speko audio evaluations and an LLM. It does not detect AI or prove anyone is human.</p>
        </section>
      )}
    </main>
  );
}

/** Placeholder data for the development-only ?preview= screens. Not real results. */
function devPreview() {
  const signals = (o: Partial<ClipSignals>): ClipSignals => ({
    scripted: 0.12,
    hesitation: 0.6,
    complied: 0.9,
    expressiveness: 0.55,
    laugh: "no laugh",
    laughDetected: 0,
    laughGenuine: null,
    tone: "amused",
    toneConfidence: 0.6,
    ...o,
  });
  const checks = [
    "Tell me what you ate today, and how it made you feel. Be specific.",
    "Laugh for me. A real one.",
    'Say the words "I am not a robot" like you are absolutely furious.',
    "Make the noise you make when you stub your toe.",
  ];
  const scans: Record<number, Scan> = {
    0: { check: 0, humanity: 71, signals: signals({}), report: "", laughRequested: false, scanToken: "" },
    1: {
      check: 1,
      humanity: 38,
      signals: signals({ laugh: "forced laugh", laughDetected: 0.9, laughGenuine: 0.19, tone: "nervous", scripted: 0.41 }),
      report: "",
      laughRequested: true,
      scanToken: "",
    },
  };
  const turns: ConversationMessage[] = [
    { source: "agent", text: "Check two: Laugh for me. A real one.", isFinal: true, segmentId: "a1" },
    { source: "user", text: "Ha. Ha ha. Haha.", isFinal: true, segmentId: "u1" },
    { source: "agent", text: "Scanning.", isFinal: true, segmentId: "a2" },
    { source: "agent", text: "Your laugh came back eighty-one percent forced. Check three: say I am not a robot like you are furious.", isFinal: true, segmentId: "a3" },
  ];
  const verdict: Verdict = {
    score: 47,
    passed: false,
    label: "Customer Service Bot",
    line: "Your laugh had the warmth of a hold message. Forwarding your file to the bot registry.",
    quote: "I had oatmeal and honestly it betrayed me",
    breakdown: { voice: 52, content: 41, laughAuthenticity: 0.19, scripted: 0.31, expressiveness: 0.48, aiSpeak: 62, checksScanned: 4 },
    perCheck: checks.map((text, i) => ({ n: i + 1, text, score: [49, 49, 61, 54][i], laugh: i === 1 })),
    audio: null,
    shareToken: "preview",
  };
  return { checks, scans, turns, verdict };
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
