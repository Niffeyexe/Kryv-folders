import selectionSoundUrl from '../assets/button-selection.mp3?inline';

type Tone = {
  type: OscillatorType;
  startFrequency: number;
  endFrequency: number;
  startAt?: number;
  duration: number;
  volume: number;
  attack?: number;
  filterStart?: number;
  filterEnd?: number;
};

function playTone(context: AudioContext, tone: Tone) {
  if (context.state === 'closed') return;

  const startAt = context.currentTime + (tone.startAt ?? 0);
  const oscillator = context.createOscillator();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  oscillator.type = tone.type;
  oscillator.frequency.setValueAtTime(tone.startFrequency, startAt);
  oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency, startAt + tone.duration);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(tone.filterStart ?? 6000, startAt);
  filter.frequency.exponentialRampToValueAtTime(tone.filterEnd ?? 6000, startAt + tone.duration);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(tone.volume, startAt + (tone.attack ?? 0.006));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + tone.duration);
  oscillator.connect(filter);
  filter.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + tone.duration + 0.01);
}

function playSound(context: AudioContext, tones: Tone[]) {
  const play = () => {
    if (context.state !== 'closed') tones.forEach((tone) => playTone(context, tone));
  };

  if (context.state === 'running') {
    play();
  } else {
    void context.resume().then(play, () => undefined);
  }
}

function getButton(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  const button = target.closest('button, [role="button"], .krynara-nav a[href]');
  if (!(button instanceof HTMLElement) || button.matches(':disabled, [aria-disabled="true"]')) return null;
  return button;
}

export function installButtonSoundEffects() {
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) return () => undefined;

  const context = new AudioContextConstructor();
  const selectionAudio = new Audio(selectionSoundUrl);
  selectionAudio.preload = 'auto';
  selectionAudio.volume = 0.8;
  selectionAudio.load();
  let lastHoverAt = 0;

  const playHover = () => {
    const now = performance.now();
    if (now - lastHoverAt < 65) return;
    lastHoverAt = now;
    playSound(context, [
      {
        type: 'sine',
        startFrequency: 620,
        endFrequency: 1480,
        duration: 0.12,
        volume: 0.07,
        filterStart: 1800,
        filterEnd: 5200,
      },
      {
        type: 'triangle',
        startFrequency: 1240,
        endFrequency: 1860,
        startAt: 0.035,
        duration: 0.1,
        volume: 0.035,
        filterStart: 2600,
        filterEnd: 6800,
      },
      {
        type: 'sine',
        startFrequency: 1860,
        endFrequency: 1240,
        startAt: 0.12,
        duration: 0.09,
        volume: 0.045,
      },
    ]);
  };

  const playSelection = () => {
    selectionAudio.currentTime = 0;
    void selectionAudio.play().catch((error: unknown) => {
      console.warn('Could not play the button selection sound:', error);
    });
  };

  const handlePointerOver = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const button = getButton(event.target);
    if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
    playHover();
  };

  const handleClick = (event: MouseEvent) => {
    if (event.button === 0 && getButton(event.target)) playSelection();
  };

  document.addEventListener('pointerover', handlePointerOver);
  document.addEventListener('click', handleClick, true);

  return () => {
    document.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('click', handleClick, true);
    selectionAudio.pause();
    selectionAudio.removeAttribute('src');
    selectionAudio.load();
    void context.close();
  };
}
