let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Resume or create the shared Web Audio context on a user gesture so later turn alerts play cleanly.
 */
export function unlockTurnAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore environments where AudioContext is unavailable or blocked
  }
}

function playToneSequence(notes, waveType = 'triangle') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const scheduleNotes = () => {
      const now = ctx.currentTime;
      notes.forEach(({ freq, start, duration, peak }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = waveType;
        osc.frequency.setValueAtTime(freq, now + start);

        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.linearRampToValueAtTime(peak, now + start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + start);
        osc.stop(now + start + duration + 0.02);
      });
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(scheduleNotes).catch(() => {});
    } else {
      scheduleNotes();
    }
  } catch {
    // Ignore audio playback failures
  }
}

/**
 * Play a soft two-tone chime to alert the player that it is their turn to place a card.
 */
export function playCardTurnSound() {
  playToneSequence(
    [
      { freq: 783.99, start: 0, duration: 0.14, peak: 0.16 }, // G5
      { freq: 1046.5, start: 0.09, duration: 0.22, peak: 0.18 } // C6
    ],
    'triangle'
  );
}

/**
 * Play a gentle welcoming chime when a human player joins or reconnects to the room.
 */
export function playRoomJoinSound() {
  playToneSequence(
    [
      { freq: 587.33, start: 0, duration: 0.14, peak: 0.14 }, // D5
      { freq: 880.0, start: 0.08, duration: 0.24, peak: 0.16 } // A5
    ],
    'sine'
  );
}

/**
 * Play a soft descending two-tone alert when a player goes offline or leaves the room.
 */
export function playRoomOfflineSound() {
  playToneSequence(
    [
      { freq: 659.25, start: 0, duration: 0.15, peak: 0.15 }, // E5
      { freq: 440.0, start: 0.1, duration: 0.26, peak: 0.16 } // A4
    ],
    'sine'
  );
}
