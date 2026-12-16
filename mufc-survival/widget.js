// Man Utd relegation watch: live table + fixtures from ESPN, a season simulated 4,000 times on the iPhone.
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const TEAM = "360", HOST = "https://site.api.espn.com";
const TABLE_URL = HOST + "/apis/v2/sports/soccer/eng.1/standings";
const FIX_URL = HOST + "/apis/site/v2/sports/soccer/eng.1/teams/" + TEAM + "/schedule?fixture=true";
const P = (light, dark) => ({ light, dark });
const GROUND = P("#A8101B", "#6E0B12"), INK = "#FFFFFF", GRAY = "#FFFFFFCC", MUTED = "#FFFFFFA6", GOLD = "#F6C445", TRACK = { color: INK, opacity: 0.25 };
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 15, o = {}) => t(s, font, "regular", { color: GRAY, ...o });
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

// Match odds from a supremacy d (home side's edge, in goals per game).
const odds = d => { const x = 1.4 * d, w = 1 / (1 + Math.exp(0.6 - x)), l = 1 / (1 + Math.exp(0.6 + x)); return [w, 1 - w - l, l]; };
const HOME = 0.25;

function simulate(teams, fixtures) {
  const N = 4000, rnd = dice(20261216), idx = Object.fromEntries(teams.map((tm, i) => [tm.id, i])), me = idx[TEAM];
  const vsUs = teams.map(() => 0); fixtures.forEach(f => { if (idx[f.opp] != null) vsUs[idx[f.opp]]++; });
  const finish = Array(21).fill(0), safe = [], mine = [];
  for (let n = 0; n < N; n++) {
    const pts = teams.map(tm => tm.pts), gd = teams.map(tm => tm.gd);
    teams.forEach((tm, i) => { if (i === me) return; const left = Math.max(0, 38 - tm.gp - vsUs[i]);
      for (let g = 0; g < left; g++) { const [w, dr] = odds(tm.s + (rnd() < 0.5 ? HOME : -HOME)), r = rnd();
        if (r < w) { pts[i] += 3; gd[i]++; } else if (r < w + dr) pts[i] += 1; else gd[i]--; } });
    fixtures.forEach(f => { const j = idx[f.opp]; if (j == null) return; const [w, dr] = odds(teams[me].s - teams[j].s + (f.home ? HOME : -HOME)), r = rnd();
      if (r < w) { pts[me] += 3; gd[me]++; gd[j]--; } else if (r < w + dr) { pts[me]++; pts[j]++; } else { pts[j] += 3; gd[j]++; gd[me]--; } });
    const order = teams.map((_, i) => i).sort((a, b) => pts[b] - pts[a] || gd[b] - gd[a] || rnd() - 0.5);
    finish[order.indexOf(me) + 1]++; safe.push(pts[order[16]]); mine.push(pts[me]);
  }
  const down = finish[18] + finish[19] + finish[20], p = down === 0 ? 0 : down === N ? 100 : Math.min(99, Math.max(1, Math.round(down / N * 100)));
  safe.sort((a, b) => a - b);
  return { p, finish: finish.map(c => Math.round(c / N * 100)), safeLine: safe[N >> 1], proj: Math.round(mine.reduce((a, b) => a + b, 0) / N) };
}

widget = {
  layout: 2,
  initialState: { at: 0, p: null, pos: null, pts: 0, gp: 0, gap: 0, safeLine: null, proj: null, finish: [], table: [], fixtures: [], hist: [], smallView: "risk" },
  refreshMinutes: 60,
  async load(ctx) {
    const [a, b] = await Promise.all([fetch(TABLE_URL), fetch(FIX_URL)]);
    if (!a.ok) throw new Error("HTTP " + a.status + " for standings: " + (await a.text()).slice(0, 200));
    if (!b.ok) throw new Error("HTTP " + b.status + " for fixtures: " + (await b.text()).slice(0, 200));
    const entries = (await a.json())?.children?.[0]?.standings?.entries;
    if (!Array.isArray(entries) || entries.length < 20) throw new Error("bad standings shape");
    const teams = entries.map(e => { const st = Object.fromEntries((e.stats || []).map(q => [q.name, q.value])), gp = st.gamesPlayed || 0, ppg = gp ? st.points / gp : 1.37;
      return { id: String(e.team.id), name: e.team.shortDisplayName || e.team.displayName, pts: st.points || 0, gp, gd: st.pointDifferential || 0, rank: st.rank,
        s: (0.5 * (gp ? st.pointDifferential / gp : 0) + 0.6 * (ppg - 1.37)) * gp / (gp + 6) }; }).sort((x, y) => x.rank - y.rank);
    const us = teams.find(x => x.id === TEAM);
    if (!us) throw new Error("team missing from standings");
    const events = (await b.json())?.events || [];
    const fixtures = events.filter(e => e.competitions?.[0]?.status?.type?.state === "pre").map(e => { const c = e.competitions[0], o = c.competitors.find(x => String(x.team.id) !== TEAM), h = c.competitors.find(x => String(x.team.id) === TEAM);
      return { opp: String(o?.team?.id), name: o?.team?.shortDisplayName || o?.team?.displayName || "TBC", home: h?.homeAway === "home", at: Date.parse(e.date), url: e.links?.[0]?.href || "https://www.espn.com/soccer/team/_/id/360" }; })
      .sort((x, y) => x.at - y.at).slice(0, 38 - us.gp);
    const sim = simulate(teams, fixtures), byId = Object.fromEntries(teams.map(x => [x.id, x]));
    const next = fixtures.slice(0, 3).map(f => { const o = byId[f.opp], [w, d] = odds(us.s - (o?.s ?? 0) + (f.home ? HOME : -HOME)), xp = 3 * w + d;
      return { name: f.name, home: f.home, at: f.at, url: f.url, xp: Math.round(xp * 10) / 10, diff: xp >= 1.8 ? 1 : xp >= 1.4 ? 2 : xp >= 1.0 ? 3 : xp >= 0.6 ? 4 : 5 }; });
    const r = us.rank, gap = r >= 18 ? teams[16].pts - us.pts : us.pts - teams[17].pts;
    const today = dayOf(ctx.now, ctx.timeZone), hist = (ctx.state.hist || []).filter(h => h[0] !== today).concat([[today, sim.p]]).slice(-60);
    Object.assign(ctx.state, { at: ctx.now, p: sim.p, pos: r, pts: us.pts, gp: us.gp, gap, safeLine: sim.safeLine, proj: sim.proj, finish: sim.finish,
      table: (r <= 15 ? [us, ...teams.slice(16, 20)] : teams.slice(15, 20)).map(x => [x.rank, x.name, x.pts, x.id === TEAM ? 1 : 0]), fixtures: next, hist });
  },
  leftOut: { small: ["refresh"], medium: ["turn"], large: ["turn"], extraLarge: ["turn"] },   // only small needs to turn its view
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
    turn(ctx) { ctx.state.smallView = ctx.state.smallView === "next" ? "risk" : "next"; },   // small only: risk view <-> the 3 fixtures
  },
  render(ctx) {
    const s = ctx.state, f = ctx.family, ready = s.p != null, W = ctx.width - 40, H = ctx.height - 40;
    const gapText = !ready ? "Waiting for the table" : s.pos >= 18 ? (s.gap > 0 ? s.gap + " pts from safety" : "Level with 17th") : s.gap + " pts above the drop";
    const gapShort = !ready ? "Loading table" : s.pos >= 18 ? (s.gap > 0 ? s.gap + " pts adrift" : "Level on points") : s.gap + " pts clear";
    const pctText = ready ? s.p + "%" : "–";
    const root = { containerBackground: { linear: [GROUND, GROUND] }, tint: GOLD, color: INK, lineGap: 3, padding: 4, ...FULL };
    const hero = (font) => t(pctText, font, "bold", { color: GOLD, accentable: true, contentTransition: "numericText", privacy: false });
    const refresh = Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: "topTrailing" }));
    const when = (x, big) => formatOf(ctx.locale, big ? { weekday: "short", day: "numeric", month: "short", timeZone: ctx.timeZone } : { day: "numeric", month: "short", timeZone: ctx.timeZone }).format(x.at);
    const word = n => ["", "easy", "fair", "even", "hard", "very hard"][n];
    const pips = (n, w = 6) => HStack({ spacing: 2, label: "Difficulty " + n + " of 5, " + word(n) }, [1, 2, 3, 4, 5].map(i => Capsule({ fill: i <= n ? INK : TRACK, width: w, height: 12 })));
    const venue = x => big => big ? (x.home ? "home" : "away") : (x.home ? "H" : "A");
    const xpText = (x, big) => t(x.xp.toFixed(1) + (big ? " pts" : ""), big ? 15 : 13, "semibold", { monospacedDigit: true });
    // size: "big" (large up), "mid" (medium), "tiny" (small: no pips, the expected points on the date line)
    const row = (h, size) => x => { const big = size === "big";
      return Link(x.url, size === "tiny"
        ? VStack({ align: "leading", spacing: 4, height: h, ...LEFT }, t(x.name, 13, "semibold"), HStack({ spacing: 6 }, second(venue(x)(false) + " · " + when(x, false), 13, LEFT), xpText(x, false)))
        : HStack({ spacing: 8, height: h, ...LEFT },
          VStack({ align: "leading", spacing: big ? 6 : 4, ...LEFT }, t(x.name, big ? 15 : 13, "semibold"), second(when(x, big) + " · " + venue(x)(big), big ? 15 : 13)),
          VStack({ align: "trailing", spacing: 6, width: big ? 64 : 38 }, pips(x.diff, big ? 8 : 6), xpText(x, big)))); };
    const empty = VStack({ spacing: 6, ...FULL }, Icon("soccer-ball", { font: 28, style: "duotone", color: INK, fill: GOLD }), second(ready ? "No fixtures left" : "Loading fixtures"));
    const fixtures = (h, size, title, corner) => !s.fixtures.length ? (title ? ZStack({ align: "topTrailing", ...FULL }, empty, corner) : empty)
      : title ? ZStack({ align: "topTrailing", ...FULL }, List({ id: "next", spacing: 0 }, Header({ height: 32, padding: { trailing: 32 } }, t(title, size === "big" ? 17 : 15, "semibold", { minScale: 0.8, ...LEFT })), s.fixtures.map(row(h, size))), corner)
      : List({ id: "next", spacing: 0 }, s.fixtures.map(row(h, size)));
    const turn = (icon, label) => Button({ action: "turn" }, Icon(icon, { label, font: 17, color: GRAY, width: 32, height: 32, frameAlign: "topTrailing" }));
    // The motif: the bottom of the table, a gold drop line under 17th.
    const slice = (w, rh) => VStack({ spacing: 0, width: w }, s.table.map(([rank, name, pts, us]) => ZStack({ align: "top" },
      HStack({ spacing: 6, height: rh }, t(rank, 13, us ? "bold" : "regular", { color: us ? INK : GRAY, width: 20, frameAlign: "leading", monospacedDigit: true }),
        t(name, 13, us ? "bold" : "regular", { color: us ? INK : GRAY, ...LEFT }), t(pts, 13, us ? "bold" : "regular", { color: us ? INK : GRAY, monospacedDigit: true })),
      rank === 18 ? Capsule({ fill: GOLD, height: 2, maxWidth: "infinity", label: "Relegation line", offset: { x: 0, y: -1 } }) : null)));
    const head = (corner, o = {}) => HStack({ spacing: 6, height: 32, ...o }, t("Man Utd", 15, "semibold", LEFT), corner);

    if (f === "small") return s.smallView === "next"
      ? ZStack({ ...root, align: "topTrailing" }, fixtures((ctx.height - 68) / 2, "tiny", "Next", turn("x", "Back to relegation odds")))
      : VStack({ ...root, align: "leading", spacing: 0 }, head(turn("calendar-blank", "Next 3 fixtures")), Spacer({ minLength: 0 }), second("Relegation", 15), hero(34), second(gapShort, 15));

    if (f === "medium") return HStack({ ...root, spacing: 16, align: "top" },
      VStack({ spacing: 0, width: 146, maxHeight: "infinity" }, fixtures(Math.floor((ctx.height - 64) / 2), "mid")),
      VStack({ align: "leading", spacing: 0, maxWidth: "infinity", maxHeight: "infinity" }, head(refresh), Spacer({ minLength: 0 }), second("Relegation", 15), hero(34), second(gapShort, 15, { padding: { top: 2 } })));

    const summary = VStack({ align: "leading", spacing: 0, ...LEFT }, second("Relegation chance", 15), hero(48), second(gapShort, 15));
    const top = HStack({ spacing: 16, align: "top" }, summary, slice(132, 20));
    const finishChart = h => VStack({ align: "leading", spacing: 6, height: h, maxWidth: "infinity" }, t("Where they could finish", 17, "semibold"),
      second(ready ? "Projected " + s.proj + " pts · safety ≈ " + s.safeLine : "Waiting for the table", 15),
      Chart({ type: "bar", data: Array.from({ length: 10 }, (_, i) => ({ x: ord(11 + i), y: s.finish[11 + i] || 0, color: 11 + i >= 18 ? GOLD : INK })), barRadius: 3, yAxis: false, axisColor: GRAY, maxWidth: "infinity", maxHeight: "infinity", padding: { top: 4 } }));
    const TITLE = "Next 3 · expected pts";
    if (f === "extraWide") return HStack({ ...root, spacing: 32, align: "top" },
      VStack({ spacing: 16, width: (W - 32) / 2, maxHeight: "infinity" }, top, finishChart(H - 120)),
      VStack({ spacing: 0, width: (W - 32) / 2, maxHeight: "infinity" }, fixtures(Math.floor((H - 32) / 3), "big", TITLE, refresh)));
    const xl = f === "extraLarge";
    return VStack({ ...root, spacing: 16, align: "leading" }, top, xl ? finishChart(180) : null,
      fixtures(Math.floor((H - (xl ? 344 : 148)) / 3), "big", TITLE, refresh));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => ctx.state.p != null ? Gauge({ value: ctx.state.p, min: 0, max: 100, label: "Drop", valueLabel: String(ctx.state.p), style: "circularCapacity" }) : Text("–", { font: 20, lineLimit: 1 }),
    rectangular: ctx => { const s = ctx.state, n = s.fixtures?.[0];
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" }, Text("Man Utd drop risk", { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(s.p != null ? s.p + "% · " + ord(s.pos) + " place" : "Waiting for the table", { font: 15, lineLimit: 1, minScale: 0.6 }),
        n ? Text("Next: " + n.name + (n.home ? " (H)" : " (A)"), { font: 15, lineLimit: 1, minScale: 0.6, color: "secondary" }) : null); },
    inline: ctx => Text(ctx.state.p != null ? "Man Utd drop risk " + ctx.state.p + "%" : "Man Utd drop risk", { lineLimit: 1 }),
  },
};
