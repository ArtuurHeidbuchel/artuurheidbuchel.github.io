/*
 * F1 prediction page: reads the model's published CSVs from its repository and renders
 * the next race, the predicted order, the backtest scores and the feature importances.
 * All values from the CSVs are escaped before they go into the page.
 */
(function () {
  "use strict";
  const BASE = "https://raw.githubusercontent.com/ArtuurHeidbuchel/F1-Prediction-Model/main/output/";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pretty = id => String(id || "").replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()).replace("Mclaren", "McLaren");
  const fmt = (v, suffix) => (v === undefined || v === null || v === "") ? "—" : v + (suffix || "");
  const surname = name => String(name || "").split(" ").pop();

  const FEATURE_LABELS = {
    grid_clean: "Starting grid", drv_form5: "Driver form (last 5)", drv_dnf10: "Driver DNF rate",
    drv_circuit_avg: "History at this circuit", team_form5: "Team form (last 5)",
    pts_before: "Championship points", standing_before: "Championship position",
    qgap_pct: "Qualifying gap to pole", qgap_vs_team: "Quali gap vs teammate",
    grid_vs_team: "Grid vs teammate", drv_qgap5: "Driver quali form",
    drv_vs_team5: "Driver vs teammate", team_qgap5: "Team quali pace", team_pts5: "Team points (last 5)"
  };

  // ---- CSV loading
  function parseCSV(text) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
      else if (c !== "\r") f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    const clean = rows.filter(r => r.length > 1 || r[0] !== "");
    if (!clean.length) return [];
    const [head, ...body] = clean;
    return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  }
  async function load(name) {
    const res = await fetch(BASE + name, { cache: "no-cache" });
    if (!res.ok) throw new Error(name + " not found");
    return parseCSV(await res.text());
  }

  function timeAgo(iso) {
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    if (!(days >= 0)) return "";
    if (days === 0) return "Updated today";
    if (days === 1) return "Updated yesterday";
    return `Updated ${days} days ago`;
  }

  // ---- next race
  function renderHero(next) {
    if (!next.race_name) {
      $("raceName").textContent = "No race coming up";
      $("raceMeta").textContent = "The next prediction appears once the new season’s schedule is out.";
      $("raceNote").textContent = "";
      return;
    }
    $("raceName").textContent = next.race_name;
    $("raceNote").textContent = next.race_name;
    const dateStr = new Date(next.race_date + "T12:00:00Z")
      .toLocaleDateString("en-GB", { year: "numeric", month: "long", day: "numeric" });
    $("raceMeta").textContent = [next.circuit_name, [next.locality, next.country].filter(Boolean).join(", "), dateStr].filter(Boolean).join(", ");

    const target = new Date(next.race_date + "T" + (next.race_time_utc || "12:00:00Z"));
    const el = $("countdown");
    (function tick() {
      const diff = target - new Date();
      if (diff <= 0) {   // race has started: say so for a couple of days, then drop the countdown
        el.hidden = diff < -2 * 86400000;
        el.innerHTML = `<div class="wide"><dt>Happening now</dt><dd>Race weekend</dd></div>`;
        return;
      }
      const d = Math.floor(diff / 86400000), h = Math.floor(diff % 86400000 / 3600000), m = Math.floor(diff % 3600000 / 60000);
      el.innerHTML = `
        <div><dt>${d === 1 ? "day" : "days"}</dt><dd>${d}</dd></div>
        <div><dt>${h === 1 ? "hour" : "hours"}</dt><dd>${h}</dd></div>
        <div><dt>min</dt><dd>${m}</dd></div>`;
      el.hidden = false;
      setTimeout(tick, 60000);
    })();
  }

  function renderBoard(preds) {
    const byModel = m => preds.filter(p => p.model === m).sort((a, b) => a.predicted_position - b.predicted_position);
    const rows = byModel("xgboost");
    if (!rows.length) { $("status").textContent = "No prediction rows found."; return; }
    const scores = rows.map(r => +r.predicted_score);
    const min = Math.min(...scores), range = Math.max(Math.max(...scores) - min, 0.0001);

    const board = rows.map((r, i) => `
      <li class="driver-row" style="--i:${Math.min(i, 12)}">
        <span class="pos">P${i + 1}</span>
        <span class="info"><span class="dname">${esc(r.driver_name)}</span><span class="team">${esc(pretty(r.constructor_id))}</span></span>
        <span class="grid-pos">Grid P${esc(r.grid)}</span>
        <span class="meter" aria-hidden="true"><span style="width:${100 - Math.round(((+r.predicted_score - min) / range) * 90)}%"></span></span>
      </li>`).join("");

    const pick = m => byModel(m)[0]?.driver_name;
    const others = [["grid", "if the grid order held"], ["standings", "if the championship order held"]]
      .filter(([m]) => pick(m)).map(([m, why]) => `${esc(surname(pick(m)))} ${why}`);
    const note = `<p class="f1-note">Winner pick: ${esc(pick("xgboost"))} by the model${others.length ? ", " + others.join(", ") : ""}.</p>`;
    $("boardWrap").innerHTML = `<ol class="board">${board}</ol>` + note;
  }

  // ---- accuracy
  function renderImportance(imp) {
    const top = imp.filter(r => r.model === "xgboost").slice(0, 6);
    const max = Math.max(...top.map(r => +r.importance), 0.0001);
    $("weightsDisplay").innerHTML = top.map(r => `
      <li><span class="w-name">${esc(FEATURE_LABELS[r.feature] || pretty(r.feature))}</span>
        <span class="meter" aria-hidden="true"><span style="width:${Math.round(+r.importance / max * 100)}%"></span></span>
        <span class="w-pct">${Math.round(r.importance * 100)}%</span></li>`).join("");
  }

  function renderAccuracy(summary, vs, races) {
    const all = summary.filter(r => r.scope === "all");
    const x = all.find(r => r.model === "xgboost");
    if (!x) { $("accuracyWrap").innerHTML = `<p class="status-line">No completed races to score yet.</p>`; return; }
    $("accuracyMeta").textContent = timeAgo(x.generated_at);

    const seasons = [...new Set(races.map(r => +r.season))];
    const span = seasons.length > 1 ? `${Math.min(...seasons)}–${Math.max(...seasons)}` : `${seasons[0] ?? ""}`;
    const line = (label, r) => r ? `<p class="f1-note">Against ${label}: ${fmt(r.winner_hit_rate, "%")} winner hit rate,
      ${fmt(r.podium_hit_rate, "%")} podium, ${fmt(r.mae_positions)} average position error.</p>` : "";
    const verdict = (b, label) => {
      const r = vs.find(v => v.model === "xgboost" && v.baseline === b && v.metric === "spearman");
      if (!r) return "";
      const d = +r.diff, lo = +r.ci_low, hi = +r.ci_high;
      const w = lo > 0 ? "better than" : hi < 0 ? "worse than" : "not clearly different from";
      return `<p class="f1-note">Ranking the whole field, it is ${w} ${label} (${d >= 0 ? "+" : ""}${d.toFixed(3)} rank correlation, 95% CI ${lo.toFixed(3)} to ${hi.toFixed(3)}).</p>`;
    };

    const stats = `
      <dl class="stats f1-stats-lg">
        <div><dt>Winner hit rate</dt><dd>${fmt(x.winner_hit_rate, "%")}</dd></div>
        <div><dt>Podium, any order</dt><dd>${fmt(x.podium_hit_rate, "%")}</dd></div>
        <div><dt>Avg. position error</dt><dd>${fmt(x.mae_positions)}</dd></div>
        <div><dt>Races scored</dt><dd>${fmt(x.races)}</dd></div>
      </dl>
      <div class="notes">
        <p class="f1-note">Backtest over ${span}. Each race is predicted using only the races before it.</p>
        ${line("the starting grid", all.find(r => r.model === "grid"))}
        ${line("the pre-race championship order", all.find(r => r.model === "standings"))}
        ${verdict("grid", "the starting grid")}
        ${verdict("standings", "the championship order")}
      </div>`;

    const cur = Math.max(...seasons);
    const rows = races.filter(r => r.model === "xgboost" && +r.season === cur)
      .sort((a, b) => b.round - a.round)
      .map(r => {
        const hit = r.winner_hit === "1";
        return `
        <li class="race-row">
          <span class="hit ${hit ? "yes" : "no"}">${hit ? "Hit" : "Miss"}</span>
          <span class="rname">${esc(r.race_name)}</span>
          <span class="matchup">Picked ${esc(surname(r.predicted_winner))}, won by ${esc(surname(r.actual_winner))}</span>
        </li>`;
      }).join("");
    const history = rows ? `<h3 class="hist-label">${cur} season, race by race</h3><ol class="race-history">${rows}</ol>` : "";
    $("accuracyWrap").innerHTML = stats + history;
  }

  async function main() {
    try {
      const next = (await load("next_race.csv"))[0];
      if (!next) throw new Error("next_race.csv is empty");
      renderHero(next);
      if (window.TrackDisplay) TrackDisplay.show(next);
      if (next.status === "predicted") renderBoard(await load("predictions.csv"));
      else $("status").textContent = next.status === "awaiting_qualifying"
        ? "Waiting for qualifying. The prediction appears once the grid is set."
        : "No upcoming race right now.";
    } catch (err) {
      console.error(err);
      $("raceName").textContent = "Next race";
      $("raceMeta").textContent = "Couldn’t load the race data right now.";
      $("status").textContent = "Couldn’t load the prediction. Try again in a bit.";
      $("status").classList.add("err");
    }
  }

  async function loadAccuracy() {
    try {
      const [summary, vs, races, imp] = await Promise.all(
        ["backtest_summary.csv", "backtest_vs_baselines.csv", "backtest_races.csv", "feature_importance.csv"].map(load));
      renderImportance(imp);
      renderAccuracy(summary, vs, races);
    } catch (e) {
      console.error(e);
      $("accuracyWrap").innerHTML = `<p class="status-line">The backtest results aren’t available right now.</p>`;
    }
  }

  main();
  loadAccuracy();
})();
