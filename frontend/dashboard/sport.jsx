// Basketball, tennis, hockey and MMA screen (SportPane), its board, odds modal and board loading.
import { useCallback, useEffect, useMemo, useState } from "react";
import { readStored, requestJson, writeStored } from "./api.js";
import { DAY_FILTERS, clockFmt, dayKey, dayLabel, evClass, fmt2, fmtEv, fmtKickoffShort, fmtLimit, fmtLine, fmtMargins, fmtOdds, groupLabel, inDayFilter, merkurClass, merkurTitle, timeFmt } from "./format.js";
import { CompBadge, KickoffWarning, ModeledTag, StaleTag } from "./ui.jsx";
import { PriceChart, Sparkline, histKey, usePriceHistory } from "./priceHistory.jsx";
import { VALUE_LEVELS, ValueRange, ValueTable, bestPerMarket, isTopLeague, rangePasses } from "./value.jsx";
import { SideMenu, buildMenuGroups } from "./menu.jsx";
import { MissingTable, OtherOffered, SuspendedTable, missingEmpty } from "./missing.jsx";
import { SPORT_VIEWS } from "./sportViews.js";
import { matchesQuery } from "./search.jsx";
import { betId, useBetslip } from "./betslip.jsx";

const SPORT_ML = [["home", "1"], ["away", "2"]];

const SPORT_OU = [["over", "V"], ["under", "M"]];

function sportValuePasses(value, level, group, teamPrefix) {
  if (level === "fair" && value.ev < 0) return false;
  if (level !== "all" && level !== "fair" && value.ev < Number(level)) return false;
  if (group === "team") return !!teamPrefix && value.group.startsWith(teamPrefix);
  return group === "all" || value.group === group;
}

// Fair / Pinnacle / MerkurXtip cells of one two-way line market (handicap or total points).
function SportLineCells({ cell, sides, signed, sport, match, group }) {
  const slip = useBetslip();
  if (!cell) return <td className="mc-line mc-group-strong" colSpan={7}><span className="muted">—</span></td>;
  const pickSide = (side, label) => (event) => {
    if (!slip?.pickMode) return;
    event.stopPropagation();
    slip.toggle({
      sport,
      matchId: match.id,
      home: match.home,
      away: match.away,
      starts: match.starts,
      period: "ft",
      group,
      line: cell.line,
      outcomeKey: side,
      label: signed ? (side === "home" ? match.home : match.away) : (side === "over" ? "Over" : "Under") || label,
      pinnacle: cell.pinnacle?.[side] ?? null,
      fair: cell.fair?.[side] ?? null,
      merkur: cell.merkur?.[side] ?? null,
      ev: cell.ev?.[side] ?? null,
    });
  };
  const isPicked = (side) => !!slip?.has(betId(sport, match.id, "ft", group, cell.line, side));
  return (
    <>
      <td className="mc-line mc-group-strong" title={cell.merkur ? "Line both books offer, closest to Pinnacle's main line" : "Pinnacle main line"}>
        {fmtLine(cell.line, signed)}
      </td>
      {sides.map(([side, label], i) => (
        <td
          key={`f${side}`}
          className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${isPicked(side) ? " slip-selected" : ""}`}
          onClick={pickSide(side, label)}
        >
          {fmt2(cell.fair[side])}
        </td>
      ))}
      {sides.map(([side, label], i) => (
        <td
          key={`p${side}`}
          className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${isPicked(side) ? " slip-selected" : ""}`}
          onClick={pickSide(side, label)}
        >
          <span className="mc-cell">{fmt2(cell.pinnacle[side])}</span>
        </td>
      ))}
      {sides.map(([side, label], i) => {
        const odds = cell.merkur?.[side];
        return (
          <td
            key={`m${side}`}
            className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${isPicked(side) ? " slip-selected" : ""}`}
            onClick={pickSide(side, label)}
          >
            {odds ? (
              <span
                className={`mc-cell ${merkurClass(odds, cell.pinnacle[side], cell.ev?.[side])}`}
                title={merkurTitle(odds, cell.pinnacle[side], cell.fair[side], cell.ev?.[side])}
              >
                {fmt2(odds)}
              </span>
            ) : <span className="muted" title="MerkurXtip does not offer this line">—</span>}
          </td>
        );
      })}
    </>
  );
}

function SportDetail({ sport, match, periodKey = "ft", periodLabel, history }) {
  const [open, setOpen] = useState("");
  const slip = useBetslip();
  const rows = (periodKey === "ft" ? match.rows : match.periods?.[periodKey]) || [];
  if (!match.merkur) return <p className="muted bb-detail">Match is not in the MerkurXtip offer (or not paired).</p>;
  const modeled = rows.filter((r) => r.modeled).length;
  return (
    <div className="bb-detail">
      <p className="mx-names">
        {match.merkur.home} – {match.merkur.away}
        <KickoffWarning diff={match.merkur.kickoffDiff} />
        {match.merkur.stale?.map((st) => <StaleTag key={st.group} gap={st.gap} />)}
        <small> · {rows.length} markets compared{modeled ? `, ${modeled} of them modeled` : ""}</small>
      </p>
      {!rows.length && <p className="muted">No markets that both books offer.</p>}
      {!!rows.length && (
        <table className="lines mx-table">
          <thead>
            <tr>
              <th>Market</th>
              <th>Outcome</th>
              <th>Fair</th>
              <th>PIN</th>
              <th>MX</th>
              <th title="MerkurXtip price / Pinnacle fair price − 1">Diff</th>
              <th title="Pinnacle limit (max bet) of the market">Max bet</th>
              <th title="Price movement: Pinnacle (blue) and MerkurXtip (orange). Click for the chart.">Movement</th>
            </tr>
          </thead>
          {rows.map((r, i) => {
            const spread = r.group.startsWith("Hendikep");
            const keyOf = (o) => histKey(r.period || periodKey, r.group, r.line, o.key);
            const opened = r.outcomes.find((o) => keyOf(o) === open);
            const side = (o) => (spread ? (o.key === "home" ? match.home : match.away) : o.label);
            return (
              <tbody key={`${r.group}-${r.line}`} className={i > 0 && rows[i - 1].group !== r.group ? "mx-group-start" : ""}>
                {r.outcomes.map((o, index) => {
                  const rowPeriod = r.period || periodKey;
                  const picked = !!slip?.has(betId(sport, match.id, rowPeriod, r.group, r.line, o.key));
                  const pickOutcome = () => slip?.toggle({
                    sport,
                    matchId: match.id,
                    home: match.home,
                    away: match.away,
                    starts: match.starts,
                    period: rowPeriod,
                    periodLabel,
                    group: r.group,
                    line: r.line ?? null,
                    outcomeKey: o.key,
                    label: side(o),
                    pinnacle: o.pinnacle ?? null,
                    fair: o.fair ?? null,
                    merkur: o.merkur ?? null,
                    ev: o.ev ?? null,
                  });
                  return (
                    <tr key={o.key} className={index === 0 ? "mx-first" : ""}>
                      {index === 0 && (
                        <th rowSpan={r.outcomes.length} className="mx-market">
                          {groupLabel(r.group)}
                          {r.line != null && <span>{fmtLine(r.line, spread)}{r.modeled && <ModeledTag />}</span>}
                          <small title="Margin MerkurXtip / Pinnacle">{fmtMargins(r.merkurMargin, r.pinnacleMargin)}</small>
                        </th>
                      )}
                      <td className="mx-side">{side(o)}</td>
                      <td className="mx-fair-cell">{fmtOdds(o.fair)}</td>
                      <td className={`mc-click${picked ? " slip-selected" : ""}`} onClick={pickOutcome} title="Click to add to the slip">
                        {fmtOdds(o.pinnacle)}
                      </td>
                      <td className={`mc-click${picked ? " slip-selected" : ""}`} onClick={pickOutcome} title="Click to add to the slip">
                        <span className={`mc-cell ${merkurClass(o.merkur, o.pinnacle, o.ev)}`}><b>{fmt2(o.merkur)}</b></span>
                      </td>
                      <td><span className={`ev-chip ${evClass(o.ev)}`}>{fmtEv(o.ev)}</span></td>
                      {index === 0 && (
                        <td rowSpan={r.outcomes.length} className="mx-maxbet">{fmtLimit(r.maxBet) || "—"}</td>
                      )}
                      <td>
                        <Sparkline
                          points={history?.get(keyOf(o))}
                          active={opened === o}
                          onToggle={() => setOpen((current) => (current === keyOf(o) ? "" : keyOf(o)))}
                        />
                      </td>
                    </tr>
                  );
                })}
                {opened && (
                  <tr className="hist-row">
                    <td colSpan={8}>
                      <PriceChart
                        points={history.get(open)}
                        label={`${groupLabel(r.group)}${r.line != null ? ` ${fmtLine(r.line, spread)}` : ""} · ${side(opened)}`}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      )}
    </div>
  );
}

export function SportOddsModal({ sport, matchId, boardMatch, onClose, onCalls }) {
  const [detail, setDetail] = useState(null);
  const [periodKey, setPeriodKey] = useState("ft");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    requestJson(`/api/${sport}/match/${matchId}`, { signal: controller.signal })
      .then((data) => {
        setDetail(data);
        onCalls(data.callsToday);
      })
      .catch((err) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, [sport, matchId, onCalls]);
  const history = usePriceHistory(sport, matchId);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const match = detail?.match || boardMatch;
  const periodKeys = ["ft", ...Object.keys(match?.periods || {})];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Odds comparison" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <div>
            <h2>{match?.home} <span>–</span> {match?.away}</h2>
            {match?.starts && <p>{SPORT_VIEWS[sport]?.label} · {dayLabel(new Date(match.starts))}, {timeFmt.format(new Date(match.starts))} · {match.leagueName}</p>}
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="segmented" role="tablist">
          {periodKeys.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={periodKey === key}
              className={periodKey === key ? "active" : ""}
              onClick={() => setPeriodKey(key)}
            >
              {SPORT_VIEWS[sport].periods[key]}
            </button>
          ))}
        </div>
        {error && <p className="state error" role="alert">{error}</p>}
        {!detail && !error && <p className="state">Loading odds…</p>}
        {detail?.error && <p className="state error">{detail.error} Showing the odds from the offer list.</p>}
        {detail && <SportDetail sport={sport} match={detail.match} periodKey={periodKey} periodLabel={SPORT_VIEWS[sport].periods[periodKey]} history={history} />}
        {detail?.fetchedAt && <p className="muted bb-fetched">MerkurXtip {clockFmt.format(new Date(detail.fetchedAt))}</p>}
      </div>
    </div>
  );
}

function SportRow({ sport, match, competition, expanded, onToggle, cfg }) {
  const slip = useBetslip();
  const x = match.merkur;
  const pickMl = (side, label) => (event) => {
    if (!slip?.pickMode) return;
    event.stopPropagation();
    slip.toggle({
      sport,
      matchId: match.id,
      home: match.home,
      away: match.away,
      starts: match.starts,
      period: "ft",
      group: "Pobednik",
      line: null,
      outcomeKey: side,
      label: side === "home" ? match.home : match.away || label,
      pinnacle: match.ml?.[side]?.odds ?? null,
      fair: match.ml?.[side]?.fair ?? null,
      merkur: x?.ml?.[side]?.odds ?? null,
      ev: x?.ml?.[side]?.ev ?? null,
    });
  };
  const mlPicked = (side) => !!slip?.has(betId(sport, match.id, "ft", "Pobednik", null, side));
  return (
    <>
      <tr className={`mc-row${expanded ? " selected" : ""}`} onClick={onToggle}>
        <td className="mc-match">
          <div className="mc-when">
            {fmtKickoffShort(new Date(match.starts))}
            {x && <KickoffWarning diff={x.kickoffDiff} />}
            {x?.stale?.map((st) => (
              <span key={st.group} title={`${groupLabel(st.group)}: MerkurXtip main line differs from Pinnacle`}>
                <StaleTag gap={st.gap} />
              </span>
            ))}
          </div>
          <div className="mc-teams"><b>{match.home}</b> <span>vs</span> <b>{match.away}</b></div>
          <div className="mc-league">{competition && <CompBadge competition={competition} />} {match.leagueName}</div>
        </td>
        {SPORT_ML.map(([side, label], i) => (
          <td
            key={`f${side}`}
            className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${mlPicked(side) ? " slip-selected" : ""}`}
            onClick={pickMl(side, label)}
          >
            {fmt2(match.ml?.[side]?.fair)}
          </td>
        ))}
        {SPORT_ML.map(([side, label], i) => (
          <td
            key={`p${side}`}
            className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${mlPicked(side) ? " slip-selected" : ""}`}
            onClick={pickMl(side, label)}
          >
            <span className="mc-cell">{fmt2(match.ml?.[side]?.odds)}</span>
          </td>
        ))}
        {SPORT_ML.map(([side, label], i) => {
          const odds = x?.ml?.[side]?.odds;
          const ev = x?.ml?.[side]?.ev;
          return (
            <td
              key={`m${side}`}
              className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${mlPicked(side) ? " slip-selected" : ""}`}
              onClick={pickMl(side, label)}
            >
              {odds ? (
                <span
                  className={`mc-cell ${merkurClass(odds, match.ml?.[side]?.odds, ev)}`}
                  title={merkurTitle(odds, match.ml?.[side]?.odds, match.ml?.[side]?.fair, ev)}
                >
                  {fmt2(odds)}
                </span>
              ) : <span className="muted" title={x ? "MerkurXtip has no winner market" : "Not in the MerkurXtip offer"}>—</span>}
            </td>
          );
        })}
        {cfg.spreadTitle && <SportLineCells cell={match.spread} sides={SPORT_ML} signed sport={sport} match={match} group={cfg.spreadTitle} />}
        <SportLineCells cell={match.total} sides={SPORT_OU} sport={sport} match={match} group={cfg.totalTitle} />
      </tr>
    </>
  );
}

function SportCompareTable({ sport, matches, competitions, selectedId, onOpen }) {
  const cfg = SPORT_VIEWS[sport];
  const byId = useMemo(() => new Map(competitions.map((c) => [c.id, c])), [competitions]);
  return (
    <div className="board-scroll mc-wrap">
      <table className="mc-board">
        <thead>
          <tr>
            <th rowSpan={2} className="mc-match">Match</th>
            <th colSpan={6} className="mc-group-strong">Winner {cfg.winnerNote && <small>{cfg.winnerNote}</small>}</th>
            {cfg.spreadTitle && <th colSpan={7} className="mc-group-strong">{cfg.spreadTitle}</th>}
            <th colSpan={7} className="mc-group-strong">{cfg.totalTitle}</th>
          </tr>
          <tr className="mc-sub">
            {["No-vig", "Pinnacle", "MerkurXtip"].map((title) => (
              <th key={`ml${title}`} colSpan={2} className="mc-group">{title}</th>
            ))}
            {cfg.spreadTitle && (
              <>
                <th className="mc-line mc-group-strong">line</th>
                {["No-vig", "Pinnacle", "MerkurXtip"].map((title) => (
                  <th key={`h${title}`} colSpan={2} className="mc-group">{title}</th>
                ))}
              </>
            )}
            <th className="mc-line mc-group-strong">line</th>
            {["No-vig", "Pinnacle", "MerkurXtip"].map((title) => (
              <th key={`t${title}`} colSpan={2} className="mc-group">{title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matches.map((match) => (
            <SportRow
              key={match.id}
              sport={sport}
              match={match}
              competition={byId.get(match.leagueId)}
              expanded={String(match.id) === selectedId}
              onToggle={() => onOpen(String(match.id))}
              cfg={cfg}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SportPane({ board, error, loading, dayFilter, setDayFilter, query, searchBox, sport, onSport, sportCounts, searching, setCallsToday, alertsTab, valueTab, openReq }) {
  const cfg = SPORT_VIEWS[sport];
  const store = useCallback((name) => `pb.${cfg.store}.${name}`, [cfg.store]);
  const [competition, setCompetition] = useState(() => readStored(store("competition"), "all"));
  const [view, setView] = useState(() => (
    ["value", "missing", "suspended"].includes(new URLSearchParams(window.location.search).get("view"))
      ? new URLSearchParams(window.location.search).get("view") : readStored(store("view"), "compare")
  ));
  const [valueLevel, setValueLevel] = useState(() => readStored(store("valueLevel"), "fair"));
  const [valueGroup, setValueGroup] = useState(() => readStored(store("valueGroup"), "all"));
  const [showModeled, setShowModeled] = useState(() => readStored(store("modeled"), false));
  const [evMin, setEvMin] = useState(() => readStored(store("evMin"), ""));
  const [evMax, setEvMax] = useState(() => readStored(store("evMax"), ""));
  const [topOnly, setTopOnly] = useState(() => readStored(store("topOnly"), false));
  const [onlyStale, setOnlyStale] = useState(false);
  const [valueLeague, setValueLeague] = useState("all");
  const [oddsId, setOddsId] = useState(() => openReq?.id || window.location.hash.replace(/\D/g, ""));
  useEffect(() => {
    if (openReq) setOddsId(openReq.id);
  }, [openReq]);
  useEffect(() => writeStored(store("competition"), competition), [store, competition]);
  useEffect(() => writeStored(store("view"), view), [store, view]);
  useEffect(() => writeStored(store("valueLevel"), valueLevel), [store, valueLevel]);
  useEffect(() => writeStored(store("valueGroup"), valueGroup), [store, valueGroup]);
  useEffect(() => writeStored(store("modeled"), showModeled), [store, showModeled]);
  useEffect(() => writeStored(store("evMin"), evMin), [store, evMin]);
  useEffect(() => writeStored(store("evMax"), evMax), [store, evMax]);
  useEffect(() => writeStored(store("topOnly"), topOnly), [store, topOnly]);

  const competitions = useMemo(() => board?.competitions || [], [board]);
  const compById = useMemo(() => new Map(competitions.map((c) => [c.id, c])), [competitions]);
  // "Missing" also lists the untracked leagues of the PinnWire feed that MerkurXtip does not offer
  const otherCompetitions = board?.otherCompetitions;
  const allCompetitions = useMemo(() => [...competitions, ...(otherCompetitions || [])], [competitions, otherCompetitions]);
  const allById = useMemo(() => new Map(allCompetitions.map((c) => [c.id, c])), [allCompetitions]);
  const matchesById = useMemo(() => new Map((board?.matches || []).map((m) => [m.id, m])), [board]);
  const q = query.trim().toLocaleLowerCase();
  const textOk = useCallback((m) => matchesQuery(m, q), [q]);

  const missingCounts = useMemo(() => {
    const counts = new Map();
    for (const m of [...(board?.matches || []), ...(board?.otherMissing || [])]) if (!m.merkur) counts.set(m.leagueId, (counts.get(m.leagueId) || 0) + 1);
    return counts;
  }, [board]);
  const missingTotal = useMemo(() => [...missingCounts.values()].reduce((a, b) => a + b, 0), [missingCounts]);

  const filtered = useMemo(
    () => (view === "missing" ? [...(board?.matches || []), ...(board?.otherMissing || [])] : board?.matches || [])
      .filter((m) => (
        (competition === "all" || (view === "missing" ? allById : compById).get(m.leagueId)?.key === competition)
        && inDayFilter(new Date(m.starts), dayFilter) && textOk(m)
        && (view !== "missing" || !m.merkur)
      )),
    [board, competition, dayFilter, textOk, compById, allById, view],
  );
  const valueList = useMemo(
    () => (board?.values || []).filter((v) => {
      const m = matchesById.get(v.matchId);
      return m && inDayFilter(new Date(m.starts), dayFilter) && textOk(m)
        && (showModeled || !v.modeled) && (!onlyStale || v.stale != null);
    }),
    [board, matchesById, dayFilter, textOk, showModeled, onlyStale],
  );
  const levelValues = useMemo(
    () => bestPerMarket(valueList.filter((v) => sportValuePasses(v, valueLevel, valueGroup, cfg.teamPrefix)))
      .filter((v) => rangePasses(v, evMin, evMax)
        && (!topOnly || isTopLeague(sport, compById.get(matchesById.get(v.matchId).leagueId))))
      .sort((a, b) => b.ev - a.ev),
    [valueList, valueLevel, valueGroup, cfg, evMin, evMax, topOnly, sport, compById, matchesById],
  );
  const valueSummary = useMemo(() => {
    const byLeague = new Map();
    for (const v of levelValues) {
      const leagueId = matchesById.get(v.matchId).leagueId;
      const row = byLeague.get(leagueId) || { count: 0, best: -Infinity, matches: new Set() };
      row.count += 1;
      row.best = Math.max(row.best, v.ev);
      row.matches.add(v.matchId);
      byLeague.set(leagueId, row);
    }
    return byLeague;
  }, [levelValues, matchesById]);
  const shownValues = useMemo(
    () => (valueLeague === "all" ? levelValues
      : levelValues.filter((v) => String(matchesById.get(v.matchId).leagueId) === valueLeague)),
    [levelValues, valueLeague, matchesById],
  );
  const fairValueCount = useMemo(() => valueList.filter((v) => v.ev >= 0).length, [valueList]);

  const inValue = view === "value";
  const inMissing = view === "missing";
  const menuCompetitions = useMemo(
    () => (inMissing ? allCompetitions.map((c) => ({ ...c, count: missingCounts.get(c.id) || 0 })) : competitions),
    [competitions, allCompetitions, inMissing, missingCounts],
  );
  const menuGroups = useMemo(
    () => buildMenuGroups({
      competitions: menuCompetitions, valueSummary: inValue ? valueSummary : null, activeKey: competition,
      activeLeague: valueLeague,
    }),
    [menuCompetitions, inValue, valueSummary, competition, valueLeague],
  );
  const allItem = inValue
    ? { id: null, key: "all", label: "All leagues", count: levelValues.length, active: valueLeague === "all" }
    : {
      id: null, key: "all", label: "All", count: inMissing ? missingTotal : board?.matches.length || 0,
      active: competition === "all"
    };

  const groups = useMemo(() => {
    const map = new Map();
    for (const m of filtered) {
      const date = new Date(m.starts);
      const key = dayKey(date);
      if (!map.has(key)) map.set(key, { key, title: dayLabel(date), matches: [] });
      map.get(key).matches.push(m);
    }
    return [...map.values()];
  }, [filtered]);
  const onCalls = useCallback((n) => setCallsToday(n), [setCallsToday]);

  return (
    <div className="shell">
      <SideMenu
        sport={sport}
        onSport={onSport}
        alerts={alertsTab}
        valueTab={valueTab}
        sportCounts={sportCounts}
        searching={searching}
        groups={menuGroups}
        all={allItem}
        onPick={(item) => (inValue
          ? setValueLeague((cur) => (item.id == null || cur === String(item.id) ? "all" : String(item.id)))
          : setCompetition(item.key))}
        label={inValue ? "Value by competition" : "Competitions"}
      />
      <div className="content">
        <div className="filters">
          <div className="segmented view-switch">
            <button type="button" className={view === "compare" ? "active" : ""} onClick={() => setView("compare")}>
              MerkurXtip vs Pinnacle
            </button>
            <button
              type="button"
              className={view === "value" ? "active" : ""}
              onClick={() => setView("value")}
              title={`${valueList.length} outcomes where MX > Pinnacle, ${fairValueCount} of them where MX ≥ fair`}
            >
              Value <span className="view-count">{fairValueCount}/{valueList.length}</span>
            </button>
            <button
              type="button"
              className={view === "missing" ? "active" : ""}
              onClick={() => setView("missing")}
              title="Matches Pinnacle has and MerkurXtip does not"
            >
              Missing <span className="view-count">{missingTotal}</span>
            </button>
          </div>
          {inValue && (
            <>
              <div className="segmented">
                {VALUE_LEVELS.map(([key, label]) => (
                  <button key={key} type="button" className={valueLevel === key ? "active" : ""} onClick={() => setValueLevel(key)}>
                    {label}
                  </button>
                ))}
              </div>
              <label className="auto">
                Market
                <select value={valueGroup} onChange={(e) => setValueGroup(e.target.value)}>
                  {cfg.valueGroups.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <ValueRange min={evMin} max={evMax} setMin={setEvMin} setMax={setEvMax} topOnly={topOnly} setTopOnly={setTopOnly} />
              {cfg.modeled && (
                <>
                  <label className="auto" title="Lines Pinnacle does not quote; the fair price is a model estimate">
                    <input type="checkbox" checked={showModeled} onChange={(e) => setShowModeled(e.target.checked)} />
                    modeled
                  </label>
                  <label className="auto" title="Only outcomes on the side the main line gap favours (MerkurXtip lags)">
                    <input type="checkbox" checked={onlyStale} onChange={(e) => setOnlyStale(e.target.checked)} />
                    lagging only
                  </label>
                </>
              )}
            </>
          )}
          <div className="segmented">
            {DAY_FILTERS.map(([key, label]) => (
              <button key={key} type="button" className={dayFilter === key ? "active" : ""} onClick={() => setDayFilter(key)}>
                {label}
              </button>
            ))}
          </div>
          {searchBox}
          <span className="legend mc-legend">
            <span className="mc-cell mx-fair">MX ≥ fair</span>
            <span className="mc-cell mx-above">MX &gt; Pinnacle</span>
          </span>
        </div>
        <main className="workspace">
          <section className="board-wrap">
            {error && <p className="state error" role="alert">{error}</p>}
            {!board && loading && <p className="state">Loading the odds…</p>}
            {board && !inValue && view !== "suspended" && !filtered.length && (
              <p className="state">
                {inMissing ? missingEmpty(missingTotal, competition !== "all", () => setCompetition("all")) : "No matches for the selected filter."}
              </p>
            )}
            {view === "suspended" && (board?.suspended?.length
              ? <SuspendedTable matches={board.suspended} />
              : <p className="state">No match has lost its Pinnacle price since the server started.</p>)}
            {inMissing && <OtherOffered leagues={board?.otherOffered} />}
            {inMissing && !!filtered.length && <MissingTable matches={filtered} competitions={allCompetitions} sport={sport} />}
            {view === "compare" && groups.map((group) => (
              <div key={group.key} className="bb-day">
                <h3 className="bb-day-title">{group.title} <span>{group.matches.length}</span></h3>
                <SportCompareTable sport={sport} matches={group.matches} competitions={competitions} selectedId={oddsId} onOpen={setOddsId} />
              </div>
            ))}
            {board && inValue && !shownValues.length && <p className="state">No outcomes for the selected filters.</p>}
            {board && inValue && !!shownValues.length && (
              <ValueTable
                sport={sport}
                values={shownValues}
                matchesById={matchesById}
                competitions={competitions}
                selectedId={oddsId}
                onOdds={setOddsId}
                onSelect={setOddsId}
              />
            )}
          </section>
        </main>
        {oddsId && (
          <SportOddsModal
            key={oddsId}
            sport={sport}
            matchId={oddsId}
            boardMatch={matchesById.get(Number(oddsId)) || matchesById.get(oddsId)}
            onClose={() => setOddsId("")}
            onCalls={onCalls}
          />
        )}
      </div>
    </div>
  );
}

// Board of a sport served from /api/<sport>/board; the football board keeps its own loader.
export function useSportBoard(sport, setCallsToday, setApiKeySet) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (mode) => {
    setLoading(true);
    setError("");
    try {
      const suffix = mode === "full" ? "?full=1" : mode === "refresh" ? "?refresh=1" : "";
      const data = await requestJson(`/api/${sport}/board${suffix}`);
      setBoard(data);
      setCallsToday(data.callsToday);
    } catch (err) {
      setError(err.message);
      if (err.message.includes("API key")) setApiKeySet(false);
    } finally {
      setLoading(false);
    }
  }, [sport, setCallsToday, setApiKeySet]);
  const reset = useCallback(() => {
    setBoard(null);
    setError("");
  }, []);
  return { board, loading, error, load, reset };
}
