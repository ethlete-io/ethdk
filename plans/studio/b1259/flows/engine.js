const take = (label, go = 1) =>
  `<div style="margin-top:16px"><button class="p next" data-go="${go}">${label}</button></div>`;
const page = (title, sub, body) => `<div class="pagev"><h2>${title}</h2><div class="sub">${sub}</div>${body}</div>`;
const tg = (k, v, l, on) => `<button class="tg ${on ? 'on' : ''}" data-t="${k}" data-v="${v}">${l}</button>`;
const show = (o, l = 'Zeigen') => `<button class="tg" data-show='${JSON.stringify(o)}'>${l}</button>`;

function switches(T, AX, twoAxes) {
  return Object.entries(AX)
    .map(([k, [label, vals]]) => {
      const fanned = T.fanR === k ? 'als Zeilen' : T.fanC === k ? 'als Spalten' : '';
      const body = fanned
        ? `<span class="note">alle ${fanned}</span>`
        : vals.map(([v, l]) => tg(k, v, l, T[k] === v)).join('');
      const fanBtns =
        `<button class="tg ${T.fanR === k ? 'on' : ''}" data-t="fanR" data-v="${k}">⇅ Zeilen</button>` +
        (twoAxes
          ? `<button class="tg ${T.fanC === k ? 'on' : ''}" data-t="fanC" data-v="${k}">⇆ Spalten</button>`
          : '');
      return `<div class="sw"><span class="lb">${label}</span>${body}<span style="flex:1;min-width:12px"></span>${fanBtns}</div>`;
    })
    .join('');
}

function matrix(T, AX, one) {
  const rv = T.fanR ? AX[T.fanR][1] : [[null, '']];
  const cv = T.fanC ? AX[T.fanC][1] : [[null, '']];
  const cols = `${T.fanR ? '110px ' : ''}${cv.map(() => 'auto').join(' ')}`;
  const headRow = T.fanC
    ? `${T.fanR ? '<span></span>' : ''}${cv.map(([, l]) => `<span class="lb">${l}</span>`).join('')}`
    : '';
  const body = rv
    .map(
      ([r, rl]) =>
        `${T.fanR ? `<span class="lb">${rl}</span>` : ''}${cv
          .map(([c]) => {
            const o = { ...T };
            if (T.fanR) o[T.fanR] = r;
            if (T.fanC) o[T.fanC] = c;
            return `<div>${one(o)}</div>`;
          })
          .join('')}`,
    )
    .join('');
  return `<div class="mx" style="grid-template-columns:${cols};align-items:center">${headRow}${body}</div>`;
}

const agentbar = (s) =>
  `<div class="agentbar"><div class="prog"><i style="width:${s.pct || 60}%"></i></div><span>${s.status || 'Agent arbeitet …'}</span><button class="next" data-go="1">${s.agent} →</button></div>`;

let i = 0;
function boot() {
  i = Math.min(S.length, Math.max(1, Number(new URLSearchParams(location.search).get('step')) || 1)) - 1;
  render();
}
function render() {
  const s = S[i];
  history.replaceState(null, '', `?step=${i + 1}`);
  document.getElementById('dots').innerHTML = S.map(
    (_, j) => `<span data-step="${j}" class="${j === i ? 'on' : j < i ? 'done' : ''}">${j + 1}</span>`,
  ).join('');
  document.getElementById('say').innerHTML =
    `<div class="phase">${s.phase}</div><span class="who ${s.who}">${s.who === 'du' ? 'Du' : 'Agent'}</span>${s.say}<small>${s.small}</small>`;
  document.getElementById('heute').textContent = s.heute;
  document.getElementById('studio').innerHTML =
    tree(i) + `<div>${typeof s.body === 'function' ? s.body() : s.body}${s.agent ? agentbar(s) : ''}</div>`;
}
document.body.addEventListener('input', (ev) => {
  if (typeof onInput === 'function') onInput(ev);
});
document.body.addEventListener('click', (ev) => {
  const d = ev.target.closest('[data-step]');
  if (d) {
    i = Number(d.dataset.step);
    return render();
  }
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.id === 'back') {
    i = Math.max(0, i - 1);
    return render();
  }
  if (b.dataset.show) {
    Object.assign(T, JSON.parse(b.dataset.show));
    return render();
  }
  if (b.dataset.t) {
    const k = b.dataset.t,
      v = b.dataset.v;
    if (k === 'fanR' || k === 'fanC') {
      const other = k === 'fanR' ? 'fanC' : 'fanR';
      T[k] = T[k] === v ? '' : v;
      if (T[other] === v) T[other] = '';
    } else T[k] = v;
    if (typeof onSwitch === 'function') onSwitch(k, v);
    return render();
  }
  if (b.dataset.go) {
    i = Math.min(S.length - 1, i + Number(b.dataset.go));
    render();
  }
});
