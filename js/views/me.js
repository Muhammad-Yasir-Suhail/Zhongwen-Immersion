// "Me": level, XP, streak, the weekly league (against your own past weeks), quests and badges.
import { esc } from '../util.js';
import { fox } from '../mascot.js';
import { profile, saveProfile, totalXp, levelOf, streak, bestStreak, freezes, week, league, TIERS, quests, BADGES, earned, dailyGoalXp, xpToday } from '../game.js';
import { scenesCompleted } from './situations.js';
import { SCENES } from '../content/scenes.js';

export const ring = (pct, size = 120, stroke = 12, inner = '') => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-bg"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><div class="ring-in">${inner}</div></div>`;
};
const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const weekDots = () => `<div class="week-dots">${week().map(d => { const wd = DAY[(d.day + 3) % 7]; return `<div class="wd ${d.met ? 'met' : d.active ? 'act' : ''} ${d.isToday ? 'today' : ''}" title="${d.xp} XP"><i>${d.met ? '🔥' : d.active ? '•' : ''}</i><small>${wd}</small></div>`; }).join('')}</div>`;
export const questList = () => `<div class="quests">${quests().map(q => `<a class="quest ${q.done ? 'done' : ''}" href="${q.href}"><span class="q-check">${q.done ? '✓' : ''}</span><span class="grow"><b>${esc(q.label)}</b><div class="bar"><span style="width:${100 * q.have / Math.max(1, q.n)}%"></span></div></span><small>${q.have}/${q.n}</small></a>`).join('')}</div>`;
export function leagueCard(compact = false) {
  const lg = league();
  return `<div class="league"><div class="league-badge" style="--tier:${lg.tier.color}">${lg.tier.name[0]}</div>
    <div class="grow"><b>${lg.tier.name} league</b><div class="small muted">${lg.xp} XP this week · ${lg.daysLeft} day${lg.daysLeft === 1 ? '' : 's'} left</div>
    ${lg.next ? `<div class="bar"><span style="width:${100 * (lg.xp - lg.tier.min) / (lg.next.min - lg.tier.min)}%"></span></div><div class="small muted">${lg.toNext} XP to ${lg.next.name}${lg.best ? ` · your best week: ${lg.best} XP` : ''}</div>` : '<div class="small ok">Top tier — amazing week!</div>'}</div></div>
    ${compact ? '' : `<div class="ladder">${TIERS.slice().reverse().map(t => `<div class="rung ${t.name === lg.tier.name ? 'cur' : lg.xp >= t.min ? 'past' : ''}"><i style="background:${t.color}"></i><b>${t.name}</b><small>${t.min}+ XP</small></div>`).join('')}</div>
      <h3>Your recent weeks</h3><div class="weeks-chart">${[...lg.past].reverse().concat([lg.xp]).map((x, i, a) => `<div class="wk ${i === a.length - 1 ? 'now' : ''}"><i style="height:${Math.max(4, 100 * x / Math.max(1, ...a))}%"></i><small>${i === a.length - 1 ? 'Now' : `-${a.length - 1 - i}w`}</small></div>`).join('')}</div>`}`;
}

export async function render(view) {
  const p = profile(); const lv = levelOf(); const st = streak(); const got = earned();
  view.innerHTML = `
    <div class="me-head card">
      <div class="me-fox">${fox(st > 0 ? 'cheer' : 'happy', 120)}</div>
      <div class="grow"><div class="eyebrow"><span>Level ${lv.level}</span><span>${totalXp().toLocaleString()} XP</span></div>
        <h1>${p.name ? esc(p.name) : 'Your profile'}</h1>
        <div class="bar"><span style="width:${lv.pct}%"></span></div><div class="small muted">${lv.into} / ${lv.need} XP to level ${lv.level + 1}</div></div>
    </div>
    <div class="stat-row">
      <div class="stat card"><span>🔥</span><b>${st}</b><small>day streak</small></div>
      <div class="stat card"><span>🏆</span><b>${bestStreak()}</b><small>best streak</small></div>
      <div class="stat card"><span>🧊</span><b>${freezes()}</b><small>streak freezes</small></div>
      <div class="stat card"><span>🗺️</span><b>${scenesCompleted()}/${SCENES.length}</b><small>situations</small></div>
    </div>
    <div class="grid two">
      <div class="card"><h3>Today</h3><div class="row" style="gap:20px;align-items:center">${ring(xpToday() / dailyGoalXp(), 110, 12, `<b>${xpToday()}</b><small>/ ${dailyGoalXp()} XP</small>`)}<div class="grow">${weekDots()}<p class="small muted">Earn a streak freeze for every 7-day streak (up to 2). A freeze covers one missed day automatically.</p></div></div></div>
      <div class="card"><h3>Daily quests</h3>${questList()}</div>
    </div>
    <h2>Weekly league</h2>
    <div class="card"><p class="small muted" style="margin-top:0">Your league is set by the XP you earn this week. It resets every Monday — try to beat your own best week.</p>${leagueCard()}</div>
    <h2>Badges <small class="muted">${Object.keys(got).length}/${BADGES.length}</small></h2>
    <div class="badges">${BADGES.map(b => `<div class="badge-tile ${got[b.id] ? 'got' : ''}" title="${esc(b.desc)}"><span>${b.icon}</span><b>${esc(b.name)}</b><small>${got[b.id] ? new Date(got[b.id]).toLocaleDateString() : esc(b.desc)}</small></div>`).join('')}</div>
    <h2>Settings</h2>
    <div class="card"><div class="row">
      <label class="field" style="margin:0">Daily goal<select data-min>${[5, 10, 15, 20, 30].map(m => `<option value="${m}" ${p.minutes == m ? 'selected' : ''}>${m} min a day</option>`).join('')}</select></label>
      <label class="field" style="margin:0">Name<input type="text" data-name value="${esc(p.name || '')}" maxlength="30"></label></div>
      <div class="row" style="margin-top:14px"><a class="btn" href="#/progress">Progress &amp; weak spots</a><a class="btn" href="#/stats">Statistics</a><a class="btn" href="#/settings">All settings</a></div></div>`;
  view.querySelector('[data-min]').onchange = e => { saveProfile({ minutes: +e.target.value }); render(view); };
  view.querySelector('[data-name]').onchange = e => saveProfile({ name: e.target.value.trim() });
}
