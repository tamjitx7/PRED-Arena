// Shareable card renderer (1080x1350). No remote images, so export always works.
const TIERS = [
  { max: 0.10, name: 'MYTHIC', c: ['#ffd166', '#ff4d7d', '#8b5cff'] },
  { max: 0.25, name: 'LEGENDARY', c: ['#ffe29a', '#ff9f1c', '#ff5e00'] },
  { max: 0.45, name: 'EPIC', c: ['#d9b8ff', '#8b5cff', '#4b2bd6'] },
  { max: 0.70, name: 'RARE', c: ['#9ff5ff', '#22b8e6', '#2456ff'] },
  { max: 1.01, name: 'SOLID', c: ['#c9ffe9', '#22e6c3', '#0f8f7a'] },
];
const tierOf = p => TIERS.find(t => p < t.max);
const num = n => Math.round(n).toLocaleString('en-US');

function wrap(x, text, width, maxLines) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const t = (lines[lines.length - 1] + ' ' + word).trim();
    if (x.measureText(t).width <= width || !lines[lines.length - 1]) lines[lines.length - 1] = t;
    else lines.push(word);
  }
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += '...'; }
  return lines;
}

async function drawCard(call, player) {
  await Promise.all([document.fonts.load('700 80px "Chakra Petch"'), document.fonts.load('500 30px Inter')]).catch(() => {});
  const W = 1080, H = 1350, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const tier = tierOf(call.price), won = call.status === 'won', lost = call.status === 'lost';
  const colors = lost ? ['#ff9bb5', '#ff4d7d', '#6b1230'] : tier.c;
  const grad = (x0, y0, x1, y1) => { const g = x.createLinearGradient(x0, y0, x1, y1); colors.forEach((c, i) => g.addColorStop(i / 2, c)); return g; };
  const font = (s, f = 'Chakra Petch', w = 700) => x.font = `${w} ${s}px "${f}", sans-serif`;
  const box = (a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, r); };
  const text = (t, a, b, max) => x.fillText(t, a, b, max);

  x.fillStyle = '#07060f'; x.fillRect(0, 0, W, H);
  // light rays
  x.save(); x.translate(W / 2, 560); x.globalAlpha = 0.09; x.fillStyle = colors[1];
  for (let i = 0; i < 24; i++) { x.rotate(Math.PI / 12); x.beginPath(); x.moveTo(0, 0); x.lineTo(1100, -60); x.lineTo(1100, 60); x.fill(); }
  x.restore();
  const glow = x.createRadialGradient(W / 2, 560, 50, W / 2, 560, 800);
  glow.addColorStop(0, colors[1] + '55'); glow.addColorStop(1, '#07060f00');
  x.fillStyle = glow; x.fillRect(0, 0, W, H);
  // frame
  x.strokeStyle = grad(0, 0, W, H); x.lineWidth = 14; x.shadowColor = colors[1]; x.shadowBlur = 45;
  box(34, 34, W - 68, H - 68, 52); x.stroke(); x.shadowBlur = 0;
  x.lineWidth = 2; box(56, 56, W - 112, H - 112, 36); x.stroke();

  x.textAlign = 'left'; x.fillStyle = '#fff'; font(42); text('PRED ARENA', 96, 140);
  x.textAlign = 'right'; x.fillStyle = grad(700, 100, 984, 150); text('◆ ' + (lost ? 'FALLEN' : tier.name), 984, 140);

  x.textAlign = 'center';
  const title = won ? 'CALLED IT.' : lost ? 'MISSED IT.' : 'MY CALL';
  font(150); x.fillStyle = grad(150, 180, 930, 340); x.shadowColor = colors[1]; x.shadowBlur = 35;
  text(title, W / 2, 320, 890); x.shadowBlur = 0;

  font(54); x.fillStyle = '#fff';
  wrap(x, call.question, 870, 4).forEach((l, i) => text(l, W / 2, 430 + i * 68, 890));

  x.fillStyle = '#ffffff10'; box(96, 700, 888, 240, 32); x.fill();
  font(30, 'Inter', 500); x.fillStyle = '#aaa4d0'; text('I SAY', W / 2, 758);
  font(104); x.fillStyle = grad(250, 780, 830, 900); text(call.outcome.toUpperCase(), W / 2, 880, 830);

  const cells = [
    ['CROWD ODDS', Math.round(call.price * 100) + '%'],
    [won ? 'PRED WON' : 'PRED IN', num(won ? call.payout : call.stake)],
    ['MULTIPLIER', (1 / call.price).toFixed(2) + 'x'],
  ];
  cells.forEach(([k, v], i) => {
    const cx = 244 + i * 296;
    x.fillStyle = '#aaa4d0'; font(26, 'Inter', 500); text(k, cx, 1010);
    x.fillStyle = '#fff'; font(68); text(v, cx, 1085, 270);
  });

  const brag = won ? (call.price < 0.25 ? 'Nobody believed. I did.' : 'Told you so.')
    : lost ? 'Bold call. Running it back.'
    : call.price < 0.25 ? 'Against the crowd. Screenshot this.' : 'Screenshot this. Check back later.';
  font(36, 'Inter', 500); x.fillStyle = colors[0]; text(brag, W / 2, 1165, 870);

  font(34); x.fillStyle = '#fff'; x.textAlign = 'left'; text('@' + (player || 'anon'), 96, 1260, 420);
  x.textAlign = 'right'; x.fillStyle = '#aaa4d0'; font(28, 'Inter', 500);
  text(new Date(call.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + '  ·  ' + location.host + '/?u=' + (player || ''), 984, 1260, 450);
  return cv;
}

async function drawBadge(badge, player) {
  await document.fonts.load('700 80px "Chakra Petch"').catch(() => {});
  const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
  const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1080, 1350); g.addColorStop(0, '#b6ff3c'); g.addColorStop(1, '#00e58f');
  x.fillStyle = '#0b0d0c'; x.fillRect(0, 0, 1080, 1350);
  x.save(); x.translate(540, 560); x.globalAlpha = .08; x.fillStyle = g;
  for (let i = 0; i < 24; i++) { x.rotate(Math.PI / 12); x.beginPath(); x.moveTo(0, 0); x.lineTo(1100, -60); x.lineTo(1100, 60); x.fill(); }
  x.restore();
  x.strokeStyle = g; x.lineWidth = 14; x.beginPath(); x.roundRect(34, 34, 1012, 1282, 52); x.stroke();
  x.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; x.lineTo(540 + 260 * Math.cos(a), 560 + 260 * Math.sin(a)); }
  x.closePath(); x.fillStyle = '#121814'; x.shadowColor = '#00e58f'; x.shadowBlur = 60; x.fill(); x.shadowBlur = 0; x.stroke();
  x.textAlign = 'center';
  const t = (s, y, size, color) => { x.fillStyle = color; x.font = `700 ${size}px "Chakra Petch", sans-serif`; x.fillText(s, 540, y, 900); };
  t('PRED ARENA', 160, 44, '#fff'); t(badge.icon, 640, 220, g);
  t('ACHIEVEMENT UNLOCKED', 930, 38, '#8f9a93'); t(badge.title.toUpperCase(), 1040, 90, g); t(badge.desc, 1120, 40, '#fff');
  t('@' + player + '  ·  ' + location.host + '/?u=' + player, 1260, 32, '#8f9a93');
  return cv;
}
