// A short beep for the end of a rest. Browsers only allow sound after a tap, so
// call primeSound() from one first.
let context = null;

export function primeSound() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  if (!context) context = new Context();
  context.resume?.();
}

export function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (!context) return;
  [0, 0.25].forEach((delay) => {
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.frequency.value = 880;
    gain.gain.value = 0.15;
    tone.connect(gain).connect(context.destination);
    tone.start(context.currentTime + delay);
    tone.stop(context.currentTime + delay + 0.15);
  });
}
