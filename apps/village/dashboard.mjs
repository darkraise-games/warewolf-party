export const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Werewolf: Lies by Firelight · Village management</title>
<link rel="icon" href="data:,"><style>
*{box-sizing:border-box}body{margin:0;color:#f2eddf;background:#10131f;font:15px/1.5 system-ui,sans-serif;--mint:#88dbc0;--muted:#afb5cb;--gold:#f4c37c;--stroke:#32364a}
body>header,main{width:min(1180px,94%);margin:auto}header,.row,nav,.controls{display:flex;align-items:center;gap:12px;flex-wrap:wrap}header{padding:26px 0}header svg{width:50px}strong,h1,h2{font-family:Georgia,serif}strong{font-size:25px}small,b{font-size:11px;font-weight:700;letter-spacing:1.65px;text-transform:uppercase;color:var(--gold)}#status,.mint{color:var(--mint)}#status,.end{margin-left:auto}.hero{padding:29px 34px;background:linear-gradient(110deg,#28243b,#252b47);border:1px solid #474052;border-radius:19px;position:relative;overflow:hidden}.sky{position:absolute;right:0;top:0;height:100%;pointer-events:none}.hero div{position:relative}
h1{font-size:clamp(28px,4vw,43px);line-height:1.1;margin:9px 0}h2{font-size:23px;margin:0}p{color:var(--muted);margin:6px 0 0}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:15px;margin:20px 0}.panel,.metric{border:1px solid var(--stroke);background:#191d2e;border-radius:14px}.metric{padding:18px 23px;color:var(--muted)}.metric span{font: bold 32px Georgia;display:block;color:#fff1d4;margin-top:5px}nav{border-bottom:1px solid var(--stroke);margin-bottom:20px;gap:22px}button{background:#2c324a;color:#f6eddc;padding:9px 14px;border:1px solid #424861;border-radius:8px;cursor:pointer;font:600 14px system-ui}button:hover{color:#fff;border-color:var(--gold)}button:disabled{opacity:.5;cursor:default}nav button{background:none;padding:13px 2px;border:none;color:var(--muted);border-bottom:3px solid transparent;border-radius:0}nav [aria-pressed=true]{color:var(--gold);border-color:currentColor}.panel{padding:22px;margin-bottom:18px}.row{padding:15px 0;border-bottom:1px solid var(--stroke)}.row:last-child{border:0;padding-bottom:0}.row:first-child{padding-top:0}.fill{flex:1;min-width:150px}.badge{font-size:13px;background:#233b3c;color:var(--mint);border-radius:6px;padding:4px 9px}.muted{color:var(--muted);font-size:14px}.danger{color:#ffafa1;background:#3d2833;border-color:#643e4a}.primary{background:var(--gold);color:#242036}.primary:hover{background:#ffe3a9;color:#151522}code{letter-spacing:1px;color:#ffdc99;font-size:16px}dialog{background:#191d2e;color:#fff1d4;max-width:min(430px,95%);border:1px solid #705845;border-radius:16px;padding:28px}dialog::backdrop{background:#080911ab}.controls{margin-top:24px;justify-content:end}#error{color:#ffb2a5;margin:12px 0}#body{margin-bottom:60px}progress{accent-color:#86d8bd;width:110px}time{color:var(--muted);font-size:13px}
@media(max-width:780px){.metrics{grid-template-columns:1fr 1fr;gap:8px}.metric{padding:13px}.sky{opacity:.24}.hero,.panel{padding:18px}.row .fill{flex-basis:55%}nav{gap:14px}header{padding:14px 0}nav button{font-size:13px}.hero p{max-width:80%}}
</style>
<header><svg viewBox="0 0 60 60" aria-hidden="true"><path fill="#efbe74" d="M40 5A24 24 0 1 0 55 39Q21 44 40 5"/><path fill="#85d9c0" d="M32 50 44 29 56 50H32M44 9l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/></svg><strong>The Hollow</strong><small>Server</small><span id="status">Connecting…</span></header>
<main><section class="hero"><svg class="sky" viewBox="0 0 490 170" aria-hidden="true"><defs><path id="pine" d="M0 0l-17 36h7l-16 27h13l-20 31h66L13 63h13L10 36h7Z"/></defs><circle cx="370" cy="66" r="48" fill="#ffd997"/><path fill="#494766" d="m0 170 113-96 60 40 98-77 95 84 124-83v132Z"/><path fill="#313551" d="m0 170 152-46 160-57 73 64 105-69v108Z"/><g fill="#191e33"><use href="#pine" x="419" y="53"/><use href="#pine" x="474" y="18"/><use href="#pine" x="212" y="95"/><use href="#pine" x="143" y="119"/><path d="m0 170 170-20 130-10 190-52v82Z"/><path d="M276 153v-42h-13l41-37 41 37h-15v42Z"/></g><path fill="#ffcc81" d="M298 117h12v22h-12zM362 121h7v7h-7zM386 113h7v7h-7zM175 44l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/></svg><div><small>Werewolf: Lies by Firelight</small><h1>Village management</h1><p id="host">Live rooms and matchmaking</p></div></section>
<div class="metrics" id="stats"></div><nav id="nav"></nav><div role="alert" id="error"></div><div id="body"></div></main>
<dialog id="confirm"><h2 id="question"></h2><p id="detail"></p><form method="dialog" class="controls"><button value="no" autofocus>Cancel</button><button class="danger" value="yes">Confirm</button></form></dialog><script src="/dashboard.js"></script></html>`;

export function dashboard(request = fetch) {
  const $ = (id) => document.getElementById(id);
  let page = 'Rooms',
    data,
    busy = false;
  const box = (parent, cls = '', txt = '', tag = 'div') => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = txt;
    parent.append(el);
    return el;
  };
  function button(row, label, fn, cls = '') {
    const b = box(row, cls, label, 'button');
    b.onclick = fn;
    return b;
  }
  const panels = ['Rooms', 'Matchmaking', 'Reports', 'Standings', 'Activity'];
  for (const tab of panels)
    button($('nav'), tab, () => {
      page = tab;
      render();
    });
  function confirm(label, detail, action) {
    const d = $('confirm');
    $('question').textContent = label;
    $('detail').textContent = detail;
    d.returnValue = 'no';
    d.onclose = () => {
      if (d.returnValue === 'yes') load(action);
    };
    d.showModal();
  }
  function render() {
    if (!data) return;
    $('host').textContent = 'Running since ' + new Date(data.started).toLocaleString();
    $('stats').replaceChildren();
    const pending = data.reports.filter((r) => r.status === 'open').length;
    const queued = data.pools.reduce((n, p) => n + p.count, 0);
    for (const [name, n] of [
      ['Connections', data.connected],
      ['Live rooms', data.rooms.length],
      ['In queue', queued],
      ['Open reports', pending],
    ])
      box(box($('stats'), 'metric', name), '', n, 'span');
    for (const btn of $('nav').children)
      btn.setAttribute('aria-pressed', String(btn.textContent === page));
    const body = $('body');
    body.replaceChildren();
    function panel(title, hint) {
      const p = box(body, 'panel');
      const r = box(p, 'row');
      const h = box(r, 'fill');
      box(h, '', title, 'h2');
      if (hint) box(h, '', hint, 'p');
      return p;
    }
    if (page === 'Rooms') {
      const p = panel(
        'Live rooms',
        data.rooms.length
          ? 'Player names are visible here. Secret roles and private messages stay hidden.'
          : 'Waiting for a host to create a room.',
      );
      for (const room of data.rooms) {
        const r = box(p, 'row');
        const info = box(r, 'fill');
        box(info, '', room.code, 'code');
        box(info, 'muted', room.mode + ' · ' + room.deck + ' · ' + room.displays + ' displays');
        const people = box(r, 'fill');
        box(people, '', room.players.length + ' / ' + room.seats + ' seats');
        box(
          people,
          'muted',
          room.players
            .map((x) => x.name + (x.bot ? ' (bot)' : x.online ? '' : ' (away)'))
            .join(', '),
        );
        box(r, 'badge', room.phase.replaceAll('_', ' '));
        button(
          r,
          'Close room',
          () =>
            confirm(
              'Close ' + room.code + '?',
              'All players and displays will disconnect. This game cannot be resumed.',
              { action: 'close', code: room.code, created: room.created },
            ),
          'danger',
        );
      }
    } else if (page === 'Matchmaking') {
      const p = panel(
        'Matchmaking',
        !data.matchmaking
          ? 'Disabled at startup.'
          : data.enabled
            ? 'Accepting new players.'
            : 'New searches are paused.',
      );
      if (data.matchmaking)
        button(
          p.firstChild,
          data.enabled ? 'Pause queues' : 'Resume queues',
          () =>
            confirm(
              data.enabled ? 'Pause queues?' : 'Open queues?',
              data.enabled
                ? 'Waiting players return to the menu. Existing matches keep running.'
                : 'Players can search again.',
              { action: 'queues', enabled: !data.enabled },
            ),
          'primary',
        );
      for (const pool of data.pools) {
        const r = box(p, 'row');
        box(r, 'fill', pool.title);
        box(r, 'muted', pool.count + ' waiting · ' + pool.seats + ' per game');
        const meter = box(r, '', '', 'progress');
        meter.max = pool.seats;
        meter.value = pool.count;
      }
    } else if (page === 'Reports') {
      const p = panel(
        'Player reports',
        data.reports.length
          ? 'Reports contain a reason and room reference. Review before acting.'
          : 'No reports yet.',
      );
      for (const report of data.reports) {
        const r = box(p, 'row');
        const h = box(r, 'fill');
        box(h, '', report.name + ' · ' + report.reason);
        box(h, 'muted', report.code + ' · ' + new Date(report.time).toLocaleString());
        if (report.status === 'open') {
          button(r, 'Dismiss', () =>
            confirm('Dismiss report?', 'This marks the report as reviewed.', {
              action: 'dismiss',
              id: report.id,
            }),
          );
          button(
            r,
            'Suspend',
            () =>
              confirm(
                'Suspend ' + report.name + '?',
                'Disconnect this identity and prevent it joining again. Suspending a private host closes their room.',
                { action: 'suspend', id: report.id },
              ),
            'danger',
          );
        } else box(r, 'badge', report.status);
      }
      const bans = panel(
        'Suspensions',
        data.bans.length
          ? 'Guest suspensions apply to the current installation.'
          : 'No active suspensions.',
      );
      for (const u of data.bans) {
        const r = box(bans, 'row');
        box(r, 'fill', u.name);
        button(r, 'Restore', () =>
          confirm('Restore access?', u.name + ' will be able to join again.', {
            action: 'restore',
            id: u.id,
          }),
        );
      }
    } else if (page === 'Standings') {
      const p = panel(
        'Ranked Classic',
        data.ranked
          ? 'First 50 players on this host. Equal ratings share a rank.'
          : 'Ranked play requires a linked account service.',
      );
      data.board.forEach((e) => {
        const r = box(p, 'row');
        box(r, 'fill', e.rank + '. ' + e.name);
        box(r, 'muted', e.wins + ' wins · ' + e.played + ' played');
        box(r, 'badge', e.rating + ' pts');
      });
    } else {
      const p = panel(
        'Activity',
        data.events.length ? 'Most recent 100 server events.' : 'No actions yet.',
      );
      for (const evt of data.events) {
        const r = box(p, 'row');
        box(r, 'fill', evt.event);
        box(r, '', new Date(evt.time).toLocaleString(), 'time');
      }
    }
  }
  async function load(action) {
    if (busy || $('confirm').open) return;
    busy = true;
    try {
      const response = await request(
        '/state',
        action
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(action),
            }
          : {},
      );
      if (!response.ok) throw Error('Action unavailable. Refresh and try again.');
      const latest = await response.json();
      $('status').textContent = '●  Live';
      if (action) $('error').textContent = '';
      if (!latest.healthy) $('error').textContent = 'Save failed. Check the host data directory.';
      if (JSON.stringify(latest) !== JSON.stringify(data)) {
        data = latest;
        render();
      }
    } catch (e) {
      $('status').textContent = 'Unavailable';
      $('error').textContent = e.message;
    } finally {
      busy = false;
    }
  }
  load();
  setInterval(() => load(), 2500);
}
