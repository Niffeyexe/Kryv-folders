import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { dispatchJarvisAction, type JarvisAction } from '@/services/jarvisActions';
import nexusOrbVideo from '@/assets/nexus-orb.mp4';

type Theme = 'original' | 'moonlight';
type VoiceLanguage = 'en-PK' | 'ur-PK';
type ReplyLanguage = 'en' | 'ur';
type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';
type JarvisSource = { title: string; url: string };
type JarvisResponse = { reply: string; osActions: JarvisAction[]; sources?: JarvisSource[] };

type SpeechBoundaryEvent = SpeechSynthesisEvent & {
  charLength?: number;
};

type NexusStyle = CSSProperties & { [property: `--${string}`]: string | number };
function microphoneErrorMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Microphone or speech access is blocked. Allow microphone access for this site, then try again.';
    case 'NotFoundError':
      return 'No microphone was detected. Check your selected input device and try again.';
    case 'NotReadableError':
      return 'The microphone is busy or unavailable. Close other apps using it and try again.';
    default:
      return error instanceof Error ? error.message : 'Could not start microphone recording. Check microphone permissions and try again.';
  }
}

function gatewayErrorMessage(error: unknown, timeoutMessage: string) {
  if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return timeoutMessage;
  }
  if (error instanceof TypeError) {
    return 'Could not reach the Krynara gateway. Restart Krynara and try again.';
  }
  return error instanceof Error ? error.message : 'NEXUS could not complete that request.';
}

function stopAudioTracks(stream: MediaStream) {
  stream.getTracks().forEach((track) => track.stop());
}

function isJarvisAction(value: unknown): value is JarvisAction {
  if (!value || typeof value !== 'object') return false;
  const action = value as Partial<JarvisAction>;
  return typeof action.action === 'string'
    && ['set_theme', 'open_window', 'close_window', 'navigate_browser', 'system_status', 'set_volume', 'set_wallpaper', 'youtube_search', 'youtube_play', 'youtube_summarize'].includes(action.action)
    && typeof action.target === 'string'
    && typeof action.value === 'string';
}

function isJarvisActions(value: unknown): value is JarvisAction[] {
  return Array.isArray(value) && value.length <= 8 && value.every(isJarvisAction);
}

function isJarvisSources(value: unknown): value is JarvisSource[] {
  return Array.isArray(value) && value.length <= 5 && value.every((source) => {
    if (!source || typeof source !== 'object') return false;
    const item = source as Partial<JarvisSource>;
    if (typeof item.title !== 'string' || typeof item.url !== 'string') return false;
    try {
      return new URL(item.url).protocol === 'https:';
    } catch {
      return false;
    }
  });
}

function containsUrdu(text: string) {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

function selectVoice(language: 'en-PK' | 'ur-PK') {
  const voices = window.speechSynthesis.getVoices();
  if (language === 'ur-PK') {
    return voices.find((voice) => voice.lang.toLowerCase().startsWith('ur')) ?? null;
  }
  return voices.find((voice) => /microsoft ryan|google uk english male/i.test(voice.name))
    ?? voices.find((voice) => /male/i.test(voice.name) && /^en(-|_)/i.test(voice.lang))
    ?? voices.find((voice) => voice.lang.toLowerCase().startsWith('en-gb'))
    ?? voices.find((voice) => voice.lang.toLowerCase().startsWith('en'))
    ?? null;
}

export function JarvisAssistant({
  theme,
  onThemeChange,
  isReady,
}: {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  isReady: boolean;
}) {
  const navigate = useNavigate();
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [callActive, setCallActive] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [speechPulse, setSpeechPulse] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState('NEXUS is ready. Click the orb or press Ctrl + Space to speak.');
  const [sources, setSources] = useState<JarvisSource[]>([]);
  const [draft, setDraft] = useState('');
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguage>('en-PK');
  const [pendingAction, setPendingAction] = useState<JarvisAction | null>(null);
  const [pendingLanguage, setPendingLanguage] = useState<ReplyLanguage>('en');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const microphoneRequestRef = useRef(false);
  const voiceSessionRef = useRef(0);
  const callActiveRef = useRef(false);
  const callStartedAtRef = useRef(0);
  const transcriptionActiveRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const monitorFrameRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const segmentStartedAtRef = useRef(0);
  const speechFramesRef = useRef(0);
  const silenceStartedAtRef = useRef(0);
  const noiseFloorRef = useRef(0.002);
  const pulseTimerRef = useRef<number | null>(null);
  const activeSpeechRef = useRef<SpeechSynthesisUtterance | null>(null);
  const stateRef = useRef(orbState);
  stateRef.current = orbState;

  const endVoiceSession = useCallback((messageText?: string) => {
    callActiveRef.current = false;
    microphoneRequestRef.current = false;
    transcriptionActiveRef.current = false;
    voiceSessionRef.current += 1;
    callStartedAtRef.current = 0;
    setCallDuration(0);
    setCallActive(false);
    if (monitorFrameRef.current !== null) cancelAnimationFrame(monitorFrameRef.current);
    monitorFrameRef.current = null;
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder?.state === 'recording') recorder.stop();
    audioChunksRef.current = [];
    if (audioStreamRef.current) stopAudioTracks(audioStreamRef.current);
    audioStreamRef.current = null;
    analyserRef.current = null;
    const audioContext = audioContextRef.current;
    audioContextRef.current = null;
    if (audioContext && audioContext.state !== 'closed') void audioContext.close();
    activeSpeechRef.current = null;
    window.speechSynthesis.cancel();
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = null;
    setSpeechPulse(0);
    setOrbState('idle');
    if (messageText) setReply(messageText);
  }, []);

  const speak = useCallback((text: string) => {
    activeSpeechRef.current = null;
    window.speechSynthesis.cancel();
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    setSpeechPulse(0);
    const utterance = new SpeechSynthesisUtterance(text);
    activeSpeechRef.current = utterance;
    const language = containsUrdu(text) ? 'ur-PK' : 'en-PK';
    const voice = selectVoice(language);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || language;
    utterance.rate = 1;
    utterance.pitch = 0.96;
    utterance.onstart = () => {
      if (activeSpeechRef.current === utterance) {
        setSpeechPulse(0.18);
        setOrbState('speaking');
      }
    };
    utterance.onboundary = (event: SpeechBoundaryEvent) => {
      if (activeSpeechRef.current !== utterance) return;
      const energy = Math.min(1, 0.42 + Math.max(0, event.charLength ?? 4) / 18);
      setSpeechPulse(energy);
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = window.setTimeout(() => {
        setSpeechPulse(0.12);
        pulseTimerRef.current = window.setTimeout(() => setSpeechPulse(0), 100);
      }, 160);
    };
    const finishSpeaking = () => {
      if (activeSpeechRef.current !== utterance) return;
      activeSpeechRef.current = null;
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
      setSpeechPulse(0);
      setOrbState(callActiveRef.current ? 'listening' : 'idle');
    };
    utterance.onend = finishSpeaking;
    utterance.onerror = finishSpeaking;
    window.speechSynthesis.speak(utterance);
  }, []);

  const runAction = useCallback(async (
    action: JarvisAction,
    confirmExternal = false,
    language: ReplyLanguage = 'en',
  ) => {
    return dispatchJarvisAction(action, {
      navigate,
      theme,
      onThemeChange,
      confirmExternal,
      language,
    });
  }, [navigate, onThemeChange, theme]);

  const sendMessage = useCallback(async (text: string, voiceSession?: number) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setMessage(trimmed);
    setPanelOpen(true);
    setSources([]);
    setPendingAction(null);
    setOrbState('thinking');
    try {
      const response = await fetch('/api/jarvis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          context: {
            theme,
            window: window.location.pathname,
            currentTime: new Date().toISOString(),
          },
        }),
        signal: AbortSignal.timeout(90_000),
      });
      const data = await response.json().catch(() => null) as (Partial<JarvisResponse> & { error?: string }) | null;
      if (!response.ok) throw new Error(data?.error ?? `NEXUS request failed (HTTP ${response.status}).`);
      if (!data) throw new Error('The Krynara gateway returned an unreadable response. Restart Krynara and try again.');
      if (voiceSession !== undefined && (!callActiveRef.current || voiceSession !== voiceSessionRef.current)) return;
      if (typeof data.reply !== 'string' || !isJarvisActions(data.osActions)
        || (data.sources !== undefined && !isJarvisSources(data.sources))) {
        throw new Error('NEXUS returned an invalid response.');
      }
      setSources(data.sources ?? []);

      const language = containsUrdu(trimmed) ? 'ur' : 'en';
      setReply(data.reply);
      speak(data.reply);
      const actionMessages: string[] = [];
      let confirmation: JarvisAction | undefined;
      for (const action of data.osActions) {
        try {
          const result = await runAction(action, false, language);
          if (result.confirmation) {
            confirmation = result.confirmation;
          } else if (result.message) {
            actionMessages.push(result.message);
          }
        } catch (error) {
          actionMessages.push(error instanceof Error ? error.message : 'An OS action could not be completed.');
        }
      }
      if (confirmation) {
        setPendingAction(confirmation);
        setPendingLanguage(language);
        const prompt = language === 'ur'
          ? `${data.reply} ٹرمینل کی کارروائی کی تصدیق کریں۔`
          : `${data.reply} Please confirm this Terminal action.`;
        setReply([prompt, ...actionMessages].join(' '));
        speak([prompt, ...actionMessages].join(' '));
      } else if (actionMessages.length) {
        const spokenReply = [data.reply, ...actionMessages].join(' ');
        setReply(spokenReply);
        speak(spokenReply);
      }
    } catch (error) {
      if (voiceSession !== undefined && (!callActiveRef.current || voiceSession !== voiceSessionRef.current)) return;
      const errorReply = gatewayErrorMessage(
        error,
        'NEXUS timed out waiting for a model. Check the Groq API key and gateway connection.',
      );
      setReply(errorReply);
      setOrbState('idle');
      speak(errorReply);
    }
  }, [runAction, speak, theme]);

  const confirmPendingAction = useCallback(async () => {
    if (!pendingAction) return;
    setPendingAction(null);
    setOrbState('thinking');
    try {
      const result = await runAction(pendingAction, true, pendingLanguage);
      const confirmation = result.message
        ?? (pendingLanguage === 'ur' ? 'عمل مکمل ہو گیا۔' : 'Action complete.');
      setReply(confirmation);
      speak(confirmation);
    } catch (error) {
      const errorReply = error instanceof Error ? error.message : 'The action could not be completed.';
      setReply(errorReply);
      setOrbState('idle');
      speak(errorReply);
    }
  }, [pendingAction, pendingLanguage, runAction, speak]);

  const transcribeRecording = useCallback(async (audio: Blob, language: VoiceLanguage, session: number) => {
    transcriptionActiveRef.current = true;
    setOrbState('thinking');
    setReply('I’m listening…');
    try {
      const response = await fetch(`/api/jarvis/transcribe?language=${encodeURIComponent(language)}`, {
        method: 'POST',
        headers: { 'Content-Type': audio.type.split(';')[0] || 'audio/webm' },
        body: audio,
        signal: AbortSignal.timeout(60_000),
      });
      const data = await response.json().catch(() => null) as { text?: string; error?: string } | null;
      if (!response.ok) throw new Error(data?.error ?? `Voice transcription failed (HTTP ${response.status}).`);
      if (!data) throw new Error('The transcription gateway returned an unreadable response. Restart Krynara and try again.');
      if (!callActiveRef.current || session !== voiceSessionRef.current) return;
      if (typeof data.text !== 'string' || !data.text.trim()) {
        throw new Error('No speech was detected. Try speaking a little closer to the microphone.');
      }
      if (pendingAction && /^(yes|confirm|confirmed|go ahead|do it|open it|ہاں|جی ہاں|تصدیق کریں)[.!؟۔\s]*$/i.test(data.text.trim())) {
        await confirmPendingAction();
        return;
      }
      if (pendingAction && /^(no|cancel|don't|do not|نہیں|منسوخ)[.!؟۔\s]*$/i.test(data.text.trim())) {
        setPendingAction(null);
        const cancellation = 'Okay, I cancelled that action.';
        setReply(cancellation);
        speak(cancellation);
        return;
      }
      await sendMessage(data.text.trim(), session);
    } catch (error) {
      if (!callActiveRef.current || session !== voiceSessionRef.current) return;
      const message = gatewayErrorMessage(
        error,
        'Speech transcription timed out. Check the Groq API key and internet connection, then try again.',
      );
      setReply(message);
      speak(message);
    } finally {
      transcriptionActiveRef.current = false;
    }
  }, [confirmPendingAction, pendingAction, sendMessage, speak]);

  const startVoiceSession = useCallback(async () => {
    if (callActiveRef.current || microphoneRequestRef.current) {
      endVoiceSession('Call ended.');
      return;
    }
    if (stateRef.current === 'thinking') return;
    activeSpeechRef.current = null;
    window.speechSynthesis.cancel();
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = null;
    setSpeechPulse(0);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setReply('Microphone recording is unavailable in this browser. Use a current version of Chrome or Edge over HTTPS or localhost.');
      return;
    }
    const session = ++voiceSessionRef.current;
    callStartedAtRef.current = Date.now();
    setCallDuration(0);
    callActiveRef.current = true;
    setCallActive(true);
    transcriptionActiveRef.current = false;
    microphoneRequestRef.current = true;
    setPanelOpen(true);
    setReply('Connecting your microphone…');
    setOrbState('listening');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (session !== voiceSessionRef.current) {
        stopAudioTracks(stream);
        return;
      }
      microphoneRequestRef.current = false;
      audioStreamRef.current = stream;
      const audioContext = new AudioContext();
      await audioContext.resume();
      if (!callActiveRef.current || session !== voiceSessionRef.current) {
        stopAudioTracks(stream);
        await audioContext.close();
        return;
      }
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      audioContext.createMediaStreamSource(stream).connect(analyser);
      audioContextRef.current = audioContext;
      analyserRef.current = analyser;
      const samples = new Float32Array(analyser.fftSize);
      let mimeType = '';
      for (const candidate of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4']) {
        if (MediaRecorder.isTypeSupported(candidate)) {
          mimeType = candidate;
          break;
        }
      }
      const beginPhrase = () => {
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
        recorderRef.current = recorder;
        audioChunksRef.current = [];
        segmentStartedAtRef.current = performance.now();
        silenceStartedAtRef.current = 0;
        recorder.ondataavailable = (event) => {
          if (event.data.size) audioChunksRef.current.push(event.data);
        };
        recorder.onerror = () => {
          if (recorderRef.current !== recorder) return;
          endVoiceSession('Microphone recording failed. Check your microphone and reconnect.');
        };
        recorder.onstop = () => {
          if (recorderRef.current === recorder) recorderRef.current = null;
          const audio = new Blob(audioChunksRef.current, { type: recorder.mimeType || mimeType || 'audio/webm' });
          audioChunksRef.current = [];
          if (!callActiveRef.current || session !== voiceSessionRef.current) return;
          if (audio.size < 512) {
            transcriptionActiveRef.current = false;
            setOrbState('listening');
            return;
          }
          void transcribeRecording(audio, voiceLanguage, session);
        };
        recorder.start();
        speechFramesRef.current = 0;
        setReply('I’m listening. Go ahead whenever you’re ready.');
      };
      const monitor = () => {
        if (!callActiveRef.current || session !== voiceSessionRef.current || !analyserRef.current) return;
        monitorFrameRef.current = requestAnimationFrame(monitor);
        if (activeSpeechRef.current || transcriptionActiveRef.current || stateRef.current !== 'listening') return;
        analyserRef.current.getFloatTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) energy += sample * sample;
        const level = Math.sqrt(energy / samples.length);
        const recorder = recorderRef.current;
        if (!recorder) {
          noiseFloorRef.current = noiseFloorRef.current * 0.96 + Math.min(level, 0.04) * 0.04;
          const speechThreshold = Math.max(0.005, noiseFloorRef.current * 2.2);
          speechFramesRef.current = level >= speechThreshold ? speechFramesRef.current + 1 : 0;
          if (speechFramesRef.current >= 3) beginPhrase();
          return;
        }
        const now = performance.now();
        if (level < Math.max(0.0035, noiseFloorRef.current * 1.35)) {
          if (!silenceStartedAtRef.current) silenceStartedAtRef.current = now;
        } else {
          silenceStartedAtRef.current = 0;
        }
        if (
          (silenceStartedAtRef.current && now - silenceStartedAtRef.current >= 900)
          || now - segmentStartedAtRef.current >= 15_000
        ) {
          transcriptionActiveRef.current = true;
          setOrbState('thinking');
          recorder.stop();
        }
      };
      setReply('Connected. Talk naturally; NEXUS will respond when you pause.');
      monitorFrameRef.current = requestAnimationFrame(monitor);
    } catch (error) {
      if (session !== voiceSessionRef.current) return;
      endVoiceSession(microphoneErrorMessage(error));
    }
  }, [endVoiceSession, speak, transcribeRecording, voiceLanguage]);

  useEffect(() => {
    if (!callActive) return;
    const timer = window.setInterval(() => {
      setCallDuration(Math.floor((Date.now() - callStartedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [callActive]);

  useEffect(() => {
    if (!isReady) return;
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.code === 'Space') {
        event.preventDefault();
        void startVoiceSession();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [isReady, startVoiceSession]);

  useEffect(() => {
    if (!isReady) return;
    const timer = window.setTimeout(() => {
      const greeting = 'Nexus Online, Krynara is ready';
      setReply(greeting);
      setPanelOpen(true);
      speak(greeting);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isReady, speak]);

  useEffect(() => () => {
    voiceSessionRef.current += 1;
    callActiveRef.current = false;
    microphoneRequestRef.current = false;
    if (monitorFrameRef.current !== null) cancelAnimationFrame(monitorFrameRef.current);
    recorderRef.current?.stop();
    if (audioStreamRef.current) stopAudioTracks(audioStreamRef.current);
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      void audioContextRef.current.close();
    }
    activeSpeechRef.current = null;
    window.speechSynthesis.cancel();
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
  }, []);

  const speechStyle: NexusStyle = {
    '--speech-pulse': speechPulse,
    '--pulse-scale': 1 + speechPulse * 0.055,
  };
  const callTime = `${String(Math.floor(callDuration / 60)).padStart(2, '0')}:${String(callDuration % 60).padStart(2, '0')}`;

  return (
    <>
      <button
        type="button"
        className="jarvis-orb nexus-planet-button"
        data-state={orbState}
        data-call-active={callActive}
        style={speechStyle}
        aria-label={callActive ? 'End voice call with NEXUS' : 'Start voice call with NEXUS'}
        aria-pressed={callActive}
        title={`${callActive ? 'CALL ACTIVE · ' : ''}${orbState.toUpperCase()} · Ctrl + Space`}
        onClick={() => {
          setPanelOpen(true);
          void startVoiceSession();
        }}
      >
        <span className="nexus-planet" aria-hidden="true">
          <video className="nexus-orb-video" src={nexusOrbVideo} autoPlay loop muted playsInline preload="auto" tabIndex={-1} />
        </span>
        <span className="nexus-planet-caption" aria-hidden="true">NEXUS</span>
      </button>
      {panelOpen && (
        <section className="jarvis-panel" aria-label="NEXUS voice assistant">
          <div className="nexus-voice-core" data-state={orbState} style={speechStyle}>
            <span className="nexus-planet nexus-planet--panel" aria-hidden="true">
              <video className="nexus-orb-video" src={nexusOrbVideo} autoPlay loop muted playsInline preload="auto" tabIndex={-1} />
            </span>
            <span className="nexus-voice-caption">
              {callActive ? 'VOICE CALL CONNECTED' : 'NEXUS VOICE CORE'} · {orbState.toUpperCase()}
            </span>
            <span className="nexus-voice-wave" aria-hidden="true">
              {Array.from({ length: 17 }, (_, index) => (
                <i key={index} style={{ '--bar-delay': `${index * -37}ms` } as NexusStyle} />
              ))}
            </span>
          </div>
          <div className="nexus-call-status" data-call-active={callActive} role="status">
            <span className="status-dot" />
            <span>{callActive ? `CALL CONNECTED · ${callTime}` : 'VOICE CHANNEL STANDBY'}</span>
          </div>
          <header className="jarvis-panel-head">
            <div>
              <strong>NEXUS</strong>
              <span data-state={orbState}>{orbState.toUpperCase()}</span>
            </div>
            <label className="jarvis-language">
              <span>VOICE</span>
              <select
                aria-label="Voice recognition language"
                value={voiceLanguage}
                onChange={(event) => setVoiceLanguage(
                  event.target.value === 'ur-PK' ? 'ur-PK' : 'en-PK',
                )}
                disabled={callActive}
              >
                <option value="en-PK">EN</option>
                <option value="ur-PK">اردو</option>
              </select>
            </label>
            <button
              type="button"
              aria-label="Close NEXUS panel"
              onClick={() => {
                if (callActiveRef.current) endVoiceSession('Call ended.');
                setPanelOpen(false);
              }}
            >
              ×
            </button>
          </header>
          <div className="jarvis-transcript" data-call-active={callActive} aria-live="polite">
            {message && <p dir="auto"><strong>YOU</strong> {message}</p>}
            <p dir="auto"><strong>NEXUS</strong> {reply}</p>
            {sources.length > 0 && (
              <ul className="jarvis-sources" aria-label="Research sources">
                {sources.map((source) => (
                  <li key={source.url}>
                    <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {pendingAction && (
            <div className="jarvis-confirm" role="alert">
              <span>This Terminal action requires your approval.</span>
              <button type="button" onClick={() => void confirmPendingAction()}>CONFIRM</button>
              <button type="button" onClick={() => setPendingAction(null)}>CANCEL</button>
            </div>
          )}
          <form
            className="jarvis-text-entry"
            onSubmit={(event) => {
              event.preventDefault();
              const text = draft;
              setDraft('');
              void sendMessage(text);
            }}
          >
            <input
              aria-label="Type a message to NEXUS"
              dir="auto"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Type in English or اردو…"
            />
            <button type="submit" disabled={!draft.trim() || orbState === 'thinking'}>SEND</button>
            <button
              type="button"
              className={callActive ? 'jarvis-call-control is-active' : 'jarvis-call-control'}
              onClick={() => void startVoiceSession()}
              aria-label={callActive ? 'End voice call' : 'Start voice call'}
              aria-pressed={callActive}
            >
              {callActive ? 'END CALL' : 'CALL NEXUS'}
            </button>
          </form>
        </section>
      )}
    </>
  );
}
