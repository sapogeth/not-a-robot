"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  Headphones,
  Heart,
  Languages,
  Mic,
  MicOff,
  MoreHorizontal,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { VoiceConversation } from "@spekoai/client";
import { characters, defaultCharacterId, type Character, type ConversationLanguage, type ConversationMode } from "@/lib/catalog";

type VoiceStatus = "idle" | "connecting" | "connected" | "disconnecting" | "error";
type ChatMessage = { id: string; role: "user" | "character"; text: string };
type SessionCredentials = {
  transport?: "livekit" | "daily";
  transportToken: string;
  transportUrl: string;
};

function CharacterAvatar({ character, large = false }: { character: Character; large?: boolean }) {
  return (
    <div className={`avatar avatar-${character.color} ${large ? "avatar-large" : ""}`} aria-label={`${character.name} portrait placeholder`}>
      <div className="avatar-orbit" />
      <div className="avatar-core">
        <span>{character.initials}</span>
      </div>
      <div className="avatar-spark avatar-spark-one" />
      <div className="avatar-spark avatar-spark-two" />
    </div>
  );
}

export function VoiceverseApp() {
  const [selectedCharacterId, setSelectedCharacterId] = useState(defaultCharacterId);
  const [timeline, setTimeline] = useState("Part I — Team 7 and the Land of Waves");
  const [mode, setMode] = useState<ConversationMode>("canon");
  const [language, setLanguage] = useState<ConversationLanguage>("en");
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [conversationMode, setConversationMode] = useState("listening");
  const [muted, setMuted] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [search, setSearch] = useState("");
  const conversationRef = useRef<VoiceConversation | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const seenSegmentsRef = useRef<Set<string>>(new Set());

  const selectedCharacter = useMemo(
    () => characters.find((character) => character.id === selectedCharacterId) ?? characters[0],
    [selectedCharacterId],
  );

  const filteredCharacters = useMemo(
    () => characters.filter((character) => character.name.toLowerCase().includes(search.toLowerCase())),
    [search],
  );

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  useEffect(() => {
    return () => {
      const active = conversationRef.current;
      if (active) void active.endSession();
    };
  }, []);

  function chooseCharacter(character: Character) {
    if (status === "connected" || status === "connecting") return;
    setSelectedCharacterId(character.id);
    setTimeline(character.timelineOptions[0]);
    setMessages([]);
    seenSegmentsRef.current.clear();
    setError(null);
  }

  async function startConversation() {
    if (status === "connecting" || status === "connected") return;
    setError(null);
    setMessages([]);
    seenSegmentsRef.current.clear();
    setStatus("connecting");
    setConversationMode("listening");

    try {
      const response = await fetch("/api/voice-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterId: selectedCharacter.id,
          timeline,
          mode,
          language,
        }),
      });

      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not start the voice session.");

      const credentials = payload as SessionCredentials;
      const conversation = await VoiceConversation.create({
        transport: credentials.transport,
        transportToken: credentials.transportToken,
        transportUrl: credentials.transportUrl,
        onConnect: () => setStatus("connected"),
        onDisconnect: () => {
          conversationRef.current = null;
          setStatus("idle");
          setMuted(false);
        },
        onStatusChange: (nextStatus) => {
          if (nextStatus === "connecting") setStatus("connecting");
          if (nextStatus === "connected") setStatus("connected");
          if (nextStatus === "disconnecting") setStatus("disconnecting");
          if (nextStatus === "disconnected") setStatus("idle");
        },
        onModeChange: (nextMode) => setConversationMode(nextMode),
        onMessage: ({ source, text, isFinal, segmentId }) => {
          if (!isFinal || !text?.trim()) return;
          if (segmentId) {
            const segmentKey = `${source}:${segmentId}`;
            if (seenSegmentsRef.current.has(segmentKey)) return;
            seenSegmentsRef.current.add(segmentKey);
          }
          const role = source === "user" ? "user" : "character";
          setMessages((current) => [...current, { id: segmentId ?? `${Date.now()}-${Math.random()}`, role, text: text.trim() }]);
        },
        onError: (voiceError) => setError(voiceError.message || "A voice connection error occurred."),
      });

      conversationRef.current = conversation;
      setStatus("connected");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Something went wrong while connecting.";
      setError(message);
      setStatus("error");
    }
  }

  async function endConversation() {
    const active = conversationRef.current;
    if (!active) {
      setStatus("idle");
      return;
    }
    setStatus("disconnecting");
    try {
      await active.endSession();
    } catch {
      conversationRef.current = null;
      setStatus("idle");
    }
  }

  async function toggleMute() {
    const active = conversationRef.current;
    if (!active) return;
    const next = !muted;
    try {
      await active.setMicMuted(next);
      setMuted(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not change microphone state.");
    }
  }

  const isLive = status === "connected" || status === "connecting" || status === "disconnecting";

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><AudioLines size={19} strokeWidth={2.1} /></div>
          <div>
            <div className="brand-name">voiceverse</div>
            <div className="brand-caption">FICTION, IN YOUR VOICE</div>
          </div>
        </div>

        <div className="sidebar-section-label">DISCOVER</div>
        <button className="nav-item active"><Sparkles size={17} /> Explore characters</button>
        <button className="nav-item" onClick={() => setShowSettings((value) => !value)}><BookOpen size={17} /> Your conversations</button>
        <button className="nav-item" onClick={() => setShowSettings((value) => !value)}><Heart size={17} /> Favourites</button>

        <div className="sidebar-divider" />
        <div className="sidebar-section-label">YOUR UNIVERSES</div>
        <button className="universe-item selected"><span className="universe-dot naruto-dot" /> Naruto <span className="universe-count">03</span></button>
        <button className="universe-item disabled"><span className="universe-dot onepiece-dot" /> One Piece <span className="coming-soon">SOON</span></button>
        <button className="universe-item disabled"><span className="universe-dot jjk-dot" /> Jujutsu Kaisen <span className="coming-soon">SOON</span></button>

        <div className="sidebar-spacer" />
        <div className="sidebar-note">
          <div className="sidebar-note-icon"><Headphones size={16} /></div>
          <div className="sidebar-note-title">A world away from watching.</div>
          <p>Choose a character. Start a conversation. See where it goes.</p>
        </div>
        <div className="profile-row">
          <div className="profile-avatar">Y</div>
          <div className="profile-copy"><strong>Guest explorer</strong><span>Your journey starts here</span></div>
          <MoreHorizontal size={18} className="muted-icon" />
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Explore</span><span className="breadcrumb-slash">/</span><strong>Naruto universe</strong></div>
          <div className="topbar-actions">
            <div className="status-pill"><span className="status-dot" /> VOICE EXPERIENCES</div>
            <button className="icon-button" aria-label="Help"><CircleHelp size={18} /></button>
            <button className="icon-button" aria-label="Settings" onClick={() => setShowSettings((value) => !value)}><Settings2 size={18} /></button>
          </div>
        </header>

        <div className="content-wrap">
          <section className="hero-section">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> THE WORLD OF NARUTO</div>
              <h1>Don't just watch<br /><em>the story.</em></h1>
              <p className="hero-subtitle">Meet the characters you grew up with. Ask what you've always wondered. Let the conversation unfold.</p>
              <div className="hero-meta"><span><AudioLines size={15} /> Real-time voice</span><span><BookOpen size={15} /> Canon-aware conversations</span></div>
            </div>
            <div className="hero-art" aria-label="Abstract anime-inspired artwork placeholder">
              <div className="hero-halo" />
              <div className="hero-character-shape shape-back" />
              <div className="hero-character-shape shape-front" />
              <div className="hero-art-caption"><span>木ノ葉隠れ</span><small>HIDDEN LEAF VILLAGE</small></div>
              <div className="hero-index">01 <span>/</span> 01</div>
            </div>
          </section>

          <section className="selection-section">
            <div className="section-heading-row">
              <div>
                <div className="eyebrow compact">CHOOSE YOUR COMPANION</div>
                <h2>Who do you want to talk to?</h2>
                <p className="section-subtitle">Start with a character. The conversation is yours.</p>
              </div>
              <label className="search-box">
                <Search size={16} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a character" aria-label="Find a character" />
                <span>⌘ K</span>
              </label>
            </div>

            <div className="character-grid">
              {filteredCharacters.map((character) => {
                const selected = character.id === selectedCharacterId;
                return (
                  <button key={character.id} className={`character-card ${selected ? "selected" : ""}`} onClick={() => chooseCharacter(character)} aria-pressed={selected}>
                    <div className={`character-card-art art-${character.color}`}>
                      <div className="art-glow" />
                      <CharacterAvatar character={character} large />
                      <span className="character-universe-tag">NARUTO</span>
                      {selected && <span className="selected-check"><Check size={14} /></span>}
                    </div>
                    <div className="character-card-copy">
                      <div className="character-title-row"><h3>{character.name}</h3><span className="character-card-arrow">↗</span></div>
                      <p>{character.title}</p>
                      <div className="character-traits">{character.personality}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="conversation-layout">
              <div className="character-detail-panel">
                <div className="detail-kicker">YOUR COMPANION</div>
                <div className="detail-character-row">
                  <CharacterAvatar character={selectedCharacter} />
                  <div><h3>{selectedCharacter.name}</h3><p>{selectedCharacter.title}</p></div>
                </div>
                <p className="detail-description">{selectedCharacter.description}</p>
                <div className="detail-attributes">
                  <div><span>PERSONALITY</span><strong>{selectedCharacter.personality}</strong></div>
                  <div><span>VOICE</span><strong>{selectedCharacter.accent}</strong></div>
                </div>
                <div className="detail-note"><ShieldCheck size={16} /><span>Character knowledge is configured through a dedicated Speko agent.</span></div>
              </div>

              <div className="session-panel">
                <div className="session-panel-header">
                  <div><div className="detail-kicker">SET THE SCENE</div><h3>Where should the story begin?</h3></div>
                  <span className="session-step">01 <span>—</span> 02</span>
                </div>
                <div className="setting-row">
                  <label htmlFor="timeline">Story timeline</label>
                  <div className="select-wrap"><select id="timeline" value={timeline} onChange={(event) => setTimeline(event.target.value)} disabled={isLive}>{selectedCharacter.timelineOptions.map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={16} /></div>
                </div>
                <div className="setting-row">
                  <label>Conversation mode</label>
                  <div className="segmented-control">
                    <button className={mode === "canon" ? "active" : ""} onClick={() => setMode("canon")} disabled={isLive}>Canon</button>
                    <button className={mode === "what-if" ? "active" : ""} onClick={() => setMode("what-if")} disabled={isLive}>What If</button>
                  </div>
                </div>
                <div className="setting-row">
                  <label htmlFor="language">Conversation language</label>
                  <div className="select-wrap language-select"><Languages size={16} /><select id="language" value={language} onChange={(event) => setLanguage(event.target.value as ConversationLanguage)} disabled={isLive}><option value="en">English</option><option value="ja">日本語 · Japanese</option></select><ChevronDown size={16} /></div>
                </div>
                <div className="session-divider" />
                <div className="session-action-row">
                  <div className="session-ready-copy"><span className={`live-indicator ${status}`} /> <strong>{status === "connected" ? (conversationMode === "speaking" ? "Character is speaking" : "You're connected") : status === "connecting" ? "Connecting to Speko…" : status === "disconnecting" ? "Ending conversation…" : status === "error" ? "Connection failed" : "Ready when you are"}</strong><span>{status === "connected" ? "Your microphone is live" : "Your voice conversation starts when you connect"}</span></div>
                  {status === "connected" ? (
                    <div className="live-controls"><button className={`round-control ${muted ? "muted" : ""}`} onClick={toggleMute} aria-label={muted ? "Unmute microphone" : "Mute microphone"}>{muted ? <MicOff size={18} /> : <Mic size={18} />}</button><button className="end-button" onClick={endConversation}><X size={16} /> End</button></div>
                  ) : (
                    <button className="start-button" onClick={startConversation} disabled={status === "connecting" || status === "disconnecting"}><Mic size={17} /> {status === "connecting" ? "Connecting" : "Start talking"}</button>
                  )}
                </div>
                {error && <div className="error-banner"><CircleHelp size={16} /><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X size={14}/></button></div>}
              </div>
            </div>

            {(messages.length > 0 || status === "connected") && (
              <section className="transcript-panel">
                <div className="transcript-header"><div><span className="detail-kicker">LIVE SESSION</span><h3>Conversation</h3></div><span className="transcript-status"><span className="status-dot"/> {status === "connected" ? "LIVE" : status.toUpperCase()}</span></div>
                {messages.length === 0 ? (
                  <div className="empty-transcript"><div className="voice-orb"><AudioLines size={22}/></div><strong>Start the conversation.</strong><span>Say hello, ask a question, or explore the story together.</span></div>
                ) : (
                  <div className="message-list">{messages.map((message) => <div key={message.id} className={`message-row ${message.role}`}><div className="message-avatar">{message.role === "user" ? "YOU" : selectedCharacter.initials}</div><div className="message-content"><span>{message.role === "user" ? "YOU" : selectedCharacter.name}</span><p>{message.text}</p></div></div>)}<div ref={transcriptEndRef}/></div>
                )}
              </section>
            )}

            <footer className="page-footer"><span>VOICEVERSE · PROTOTYPE</span><span>Powered by <strong>Speko</strong></span><span>Built for conversations beyond the screen</span></footer>
          </section>
        </div>
      </section>

      {showSettings && <div className="toast-panel"><div><strong>Prototype settings</strong><button onClick={() => setShowSettings(false)} aria-label="Close settings"><X size={16}/></button></div><p>Conversation history, favourites and account settings are planned for a later version. This MVP focuses on character selection and live voice.</p><a href="https://docs.speko.dev/" target="_blank" rel="noreferrer">Speko documentation <ArrowDown size={13}/></a></div>}
    </main>
  );
}
