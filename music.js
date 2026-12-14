// Original chiptune loop made in the browser (no audio files, no copyright issues).
// Browsers only allow sound after the first tap, so it starts then.
(() => {
  const btn = document.querySelector('#music');
  const lead = [69, 0, 72, 76, 0, 74, 72, 0, 65, 0, 69, 72, 0, 71, 69, 0, 72, 0, 76, 79, 0, 76, 74, 0, 67, 0, 71, 74, 0, 76, 74, 71];
  const bass = [45, 41, 48, 43];
  let on = true, ctx, out, timer, step = 0, next = 0;
  try { on = localStorage.getItem('pred-music') !== 'off'; } catch {}
  const paint = () => { btn.classList.toggle('off', !on); btn.setAttribute('aria-pressed', on); };
  function note(midi, at, len, type, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(g).connect(out); o.start(at); o.stop(at + len);
  }
  function schedule() {
    while (next < ctx.currentTime + 0.3) {
      const i = step % 32;
      if (lead[i]) note(lead[i], next, 0.2, 'square', 0.025);
      if (i % 2 === 0) note(bass[Math.floor(i / 8)] + (i % 4 ? 12 : 0), next, 0.24, 'triangle', 0.11);
      if (i % 4 === 2) note(96, next, 0.03, 'square', 0.012);
      next += 0.16; step++;
    }
  }
  function play() {
    if (!on || document.hidden) return;
    if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0.7; out.connect(ctx.destination); }
    ctx.resume();
    if (!timer) { next = ctx.currentTime + 0.05; timer = setInterval(schedule, 100); }
  }
  function stop() { clearInterval(timer); timer = null; ctx?.suspend(); }
  btn.addEventListener('click', e => {
    e.stopPropagation(); on = !on; paint();
    try { localStorage.setItem('pred-music', on ? 'on' : 'off'); } catch {}
    on ? play() : stop();
  });
  const first = e => { if (!e.target.closest?.('#music')) play(); };
  addEventListener('pointerdown', first); addEventListener('keydown', first);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : ctx && play());
  paint();
})();
