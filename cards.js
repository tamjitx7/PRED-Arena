// Shareable card renderer (1080x1350). No remote images, so export always works.
// "The Pred Times" front page card (1080x1350)
const num = n => Math.round(n).toLocaleString('en-US');

const pressFont = new Promise(done => {
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@900&family=Anton&display=swap';
  l.onload = l.onerror = done; document.head.append(l);
});

function wrap(x, text, width) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const t = (lines[lines.length - 1] + ' ' + word).trim();
    if (x.measureText(t).width <= width || !lines[lines.length - 1]) lines[lines.length - 1] = t;
    else lines.push(word);
  }
  return lines;
}

async function drawCard(call, player) {
  await pressFont;
  await Promise.all(['900 80px "Playfair Display"', '400 80px Anton', '500 30px Inter', '700 30px Inter'].map(f => document.fonts.load(f))).catch(() => {});
  const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
  const x = cv.getContext('2d');
  const sold = call.status === 'sold', won = call.status === 'won', lost = call.status === 'lost', ink = '#111', red = '#c4161c', green = '#0b7a43';
  const serif = s => x.font = `900 ${s}px "Playfair Display", Georgia, serif`;
  const sans = (s, w = 500) => x.font = `${w} ${s}px Inter, sans-serif`;
  const rule = (y, h = 4) => { x.fillStyle = ink; x.fillRect(72, y, 936, h); };
  const center = (t, y, max = 936) => { x.textAlign = 'center'; x.fillText(t, 540, y, max); };
  const sides = (l, r, y) => { x.textAlign = 'left'; x.fillText(l, 72, y, 500); x.textAlign = 'right'; x.fillText(r, 1008, y, 560); };

  x.fillStyle = '#eee8da'; x.fillRect(0, 0, 1080, 1350);
  // paper grain
  x.fillStyle = '#00000012';
  for (let i = 0; i < 5000; i++) x.fillRect((i * 733) % 1080, (i * 397 + i * i) % 1350, 2, 2);

  x.fillStyle = ink; serif(112); center('The Pred Times', 165);
  rule(200); rule(210, 2);
  sans(26, 700); sides('A PREDICTION, NOT NEWS', new Date(call.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase(), 254);
  rule(278);

  const name = (player || 'anon').toUpperCase();
  serif(112); x.fillStyle = ink; center(name + (won ? ' CALLED IT' : lost ? ' MISSED IT' : sold ? ' CASHED OUT' : ' SAYS'), 418);

  const word = call.outcome.toUpperCase() + (lost ? '' : '!');
  let size = 270; serif(size);
  while (size > 70 && x.measureText(word).width > 900) serif(size -= 6);
  x.fillStyle = won ? green : red; center(word, 660);
  if (lost) { const w = x.measureText(word).width; x.fillStyle = ink; x.fillRect(540 - w / 2 - 20, 660 - size * 0.36, w + 40, 16); }

  x.fillStyle = ink;
  let q = 56, lines;
  do { serif(q); lines = wrap(x, call.question, 920); q -= 2; } while (lines.length * q * 1.25 > 260 && q > 28);
  const lh = q * 1.3, top = 855 - (lines.length - 1) * lh / 2;
  lines.forEach((l, i) => center(l, top + i * lh));

  if (call.target) { sans(30, 700); x.fillStyle = red; center('PRICE TO BEAT: ' + Number(call.target).toLocaleString('en-US', { maximumFractionDigits: call.target < 10 ? 4 : 2 }), 1000); }
  rule(1025);
  const cells = [['CROWD ODDS', Math.round(call.price * 100) + '%'], [won ? 'PRED WON' : lost ? 'PRED LOST' : sold ? 'PRED BACK' : 'PRED IN', num(won || sold ? call.payout : call.stake)], ['MULTIPLIER', (1 / call.price).toFixed(2) + 'x']];
  cells.forEach(([k, v], i) => {
    x.textAlign = 'center'; x.fillStyle = ink; x.font = '400 84px Anton, sans-serif'; x.fillText(v, 228 + i * 312, 1133, 290);
    sans(24); x.fillStyle = '#555'; x.fillText(k, 228 + i * 312, 1175);
  });
  rule(1208, 2);
  x.fillStyle = ink; sans(30, 700); sides('@' + (player || 'anon'), location.host + '/?u=' + (player || ''), 1272);

  if (won || lost) { // rubber stamp
    x.save(); x.translate(895, 950); x.rotate(-0.25); x.globalAlpha = 0.85;
    x.strokeStyle = x.fillStyle = won ? green : red; x.lineWidth = 8; x.strokeRect(-125, -52, 250, 104);
    x.textAlign = 'center'; x.font = '400 68px Anton, sans-serif'; x.fillText(won ? 'WINNER' : 'BUSTED', 0, 25, 220); x.restore();
  }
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
