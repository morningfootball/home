// Pure stats logic (no DOM). Works in the browser and in Node for testing.
(function (root) {
  function inPeriod(dateStr, period, now) {
    if (period === 'all') return true;
    if (/^\d{4}-\d{2}$/.test(period)) return dateStr.slice(0, 7) === period;   // one named month, e.g. '2026-11'
    const d = new Date(dateStr + 'T00:00:00');
    if (period === 'year') return d.getFullYear() === now.getFullYear();
    if (period === 'week') {   // Monday to Sunday, including today
      const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
      const nextMon = new Date(mon); nextMon.setDate(mon.getDate() + 7);
      return d >= mon && d < nextMon;
    }
    if (period === 'month') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    return true;
  }

  // Result of a match from team's point of view: 'W' | 'D' | 'L'
  function resultFor(team, m) {
    if (m.score_a === m.score_b) return 'D';
    const aWon = m.score_a > m.score_b;
    return (team === 'A') === aWon ? 'W' : 'L';
  }

  // db = {players, matches, lineups}; returns array of per-player stats
  function computeStats(db, period, now) {
    now = now || new Date();
    const matches = db.matches
      .filter(m => inPeriod(m.played_on, period || 'all', now))
      .slice()
      .sort((a, b) => (a.played_on === b.played_on ? a.id - b.id : a.played_on < b.played_on ? -1 : 1));
    const byMatch = {};
    db.lineups.forEach(l => { (byMatch[l.match_id] = byMatch[l.match_id] || []).push(l); });

    const stats = {};
    db.players.forEach(p => {
      stats[p.id] = { id: p.id, name: p.name, p: 0, w: 0, d: 0, l: 0, goals: 0, assists: 0, results: [] };
    });
    matches.forEach(m => {
      (byMatch[m.id] || []).forEach(l => {
        const s = stats[l.player_id];
        if (!s) return;
        const r = resultFor(l.team, m);
        s.p++;
        s[r.toLowerCase()]++;
        s.goals += l.goals || 0;
        s.assists += l.assists || 0;
        s.results.push(r);
      });
    });
    return Object.values(stats).map(s => ({
      ...s,
      winPct: s.p ? (s.w / s.p) * 100 : 0,
      gpg: s.p ? s.goals / s.p : 0,
      pts: s.w * 3 + s.d,
      form: s.results.slice(-5).reverse() // most recent first
    }));
  }

  // Player of the month: most points in one calendar month (3 for a win, 1 for a draw).
  // A player must have played at least 40% of the month's matches, and at least 3 games.
  // Months with fewer than 3 matches are skipped. A month is final once the next month has begun.
  const MIN_MATCHES = 3, SHARE = 0.4;
  const START_MONTH = '2026-12';   // the award counts from this month on; earlier months are ignored
  const monthKeyOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  function playerOfMonth(db, key, now) {
    now = now || new Date();
    if (key < START_MONTH) return null;
    const matches = db.matches.filter(m => m.played_on.slice(0, 7) === key).length;
    if (matches < MIN_MATCHES) return null;
    const minG = Math.max(MIN_MATCHES, Math.ceil(matches * SHARE));
    const ranked = computeStats(db, key, now).filter(s => s.p >= minG)
      .sort((a, b) => b.pts - a.pts || b.w - a.w || b.goals - a.goals || b.p - a.p || a.name.localeCompare(b.name));
    if (!ranked.length) return null;
    const t = ranked[0], same = s => s.pts === t.pts && s.w === t.w && s.goals === t.goals && s.p === t.p;
    return { key, matches, minG, final: key < monthKeyOf(now), ranked, winners: ranked.filter(same) };
  }
  function monthKeys(db) {
    const set = {}; db.matches.forEach(m => { set[m.played_on.slice(0, 7)] = 1; });
    return Object.keys(set).sort().reverse();
  }

  const api = { computeStats, resultFor, inPeriod, playerOfMonth, monthKeys, monthKeyOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Stats = api;
})(typeof window !== 'undefined' ? window : globalThis);
