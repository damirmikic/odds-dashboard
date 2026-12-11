// Value view: filters and the table of outcomes where MerkurXtip beats Pinnacle.
import { useEffect, useMemo, useState } from "react";
import { readStored, writeStored } from "./api.js";
import { evClass, fmt2, fmtEv, fmtKickoffShort, fmtMargins, fmtOdds, groupLabel, marketLine } from "./format.js";
import { CompBadge, DerivedTag, KickoffWarning, ModeledTag, StaleTag } from "./ui.jsx";
import { ChangeTimes } from "./priceHistory.jsx";
import { SportIcon } from "./menu.jsx";
import { MarkCell, markKey, useMarks } from "./marks.jsx";
import { betId, useBetslip } from "./betslip.jsx";

export const VALUE_LEVELS = [
  ["all", "MX > Pinnacle"],
  ["fair", "MX ≥ fair"],
  ["0.02", "MX ≥ fair +2%"],
];

export const VALUE_GROUPS = [
  ["all", "All markets"],
  ["1X2", "1X2"],
  ["Ukupno golova", "Goals"],
  ["Hendikep", "Handicap"],
  ["team", "Team goals"],
];

export function valuePasses(value, level, group) {
  if (level === "fair" && value.ev < 0) return false;
  if (level !== "all" && level !== "fair" && value.ev < Number(level)) return false;
  if (group === "team") return value.group.startsWith("Golovi ");
  return group === "all" || value.group === group;
}

// Competitions kept by the "samo top lige" switch, per sport (tennis has no fixed list: ATP and WTA tours).
const TOP_LEAGUES = {
  football: new Set(["epl", "laliga", "seriea", "bundesliga", "ligue1", "ucl", "uel", "uecl", "eredivisie", "ligapt",
    "championship", "superlig", "jupiler", "libertadores", "brasileirao", "mls", "gercup", "eflcup", "superligasrb"]),
  basketball: new Set(["nba", "euroleague", "eurocup", "bcl"]),
  hockey: new Set(["nhl", "khl", "liiga", "del", "nla"]),
  mma: new Set(["ufc"]),
};

export function isTopLeague(sport, comp) {
  if (!comp) return false;
  if (sport === "tennis") return comp.badge === "atp" || comp.badge === "wta";
  return (TOP_LEAGUES[sport] || new Set()).has(comp.key);
}

// Range of the difference vs fair price in percent; an empty bound is open.
export function rangePasses(value, min, max) {
  const pct = value.ev * 100;
  return (min === "" || pct >= Number(min)) && (max === "" || pct <= Number(max));
}

export function ValueRange({ min, max, setMin, setMax, topOnly, setTopOnly }) {
  return (
    <>
      <label className="auto" title="Difference of the MerkurXtip price from the Pinnacle fair price, in percent">
        Diff from
        <input type="number" step="0.5" className="range-input" placeholder="−∞" value={min}
          onChange={(e) => setMin(e.target.value)} />
        to
        <input type="number" step="0.5" className="range-input" placeholder="+∞" value={max}
          onChange={(e) => setMax(e.target.value)} />
        %
      </label>
      <label className="auto" title="Only the strongest competitions">
        <input type="checkbox" checked={topOnly} onChange={(e) => setTopOnly(e.target.checked)} />
        top leagues only
      </label>
    </>
  );
}

// Sort orders of the Value table: the difference vs Pinnacle's fair price or vs its quoted price, largest first.
const VALUE_SORTS = {
  fair: (v) => v.ev,
  pin: (v) => v.overPinnacle,
};

function SortHeader({ sortKey, sort, setSort, className, title, children }) {
  const active = sort === sortKey;
  return (
    <th className={`${className || ""} sortable${active ? " sorted" : ""}`} title={`${title}; click to sort by this column`}
      aria-sort={active ? "descending" : "none"} onClick={() => setSort(sortKey)}>
      {children}{active && " ▼"}
    </th>
  );
}

// Rows of the all-sports screen carry their own `match`, `comp` and `sport` (shown as an icon); onOdds/onSelect get the row too.
// `sport` is the screen's sport for rows without their own (the key of the shared value marks).
export function ValueTable({ values, matchesById, competitions, selectedId, onSelect, onOdds, sport: screenSport }) {
  const slip = useBetslip();
  const byComp = useMemo(() => new Map(competitions.map((c) => [c.id, c])), [competitions]);
  const [sort, setSort] = useState(() => {
    const stored = readStored("pb.valueSort", "fair");
    return VALUE_SORTS[stored] ? stored : "fair";
  });
  useEffect(() => writeStored("pb.valueSort", sort), [sort]);
  const marks = useMarks();
  const [hideMarked, setHideMarked] = useState(() => readStored("pb.hideMarked", false));
  useEffect(() => writeStored("pb.hideMarked", hideMarked), [hideMarked]);
  const markOf = (v) => marks[markKey(v.sport || screenSport, v)];
  const markedCount = values.filter((v) => markOf(v)).length;
  const sorted = useMemo(() => {
    const by = VALUE_SORTS[sort];
    const shown = hideMarked ? values.filter((v) => !marks[markKey(v.sport || screenSport, v)]) : values;
    return [...shown].sort((a, b) => (by(b) ?? -Infinity) - (by(a) ?? -Infinity));
  }, [values, sort, hideMarked, marks, screenSport]);
  return (
    <>
    <div className="mark-bar">
      <label title="Marked outcomes (every user of this server sees the marks)">
        <input type="checkbox" checked={hideMarked} onChange={(e) => setHideMarked(e.target.checked)} />
        hide handled ({markedCount})
      </label>
    </div>
    <div className="board-scroll mc-wrap">
      <table className="mc-board value-board">
        <thead>
          <tr>
            <th className="mc-match">Match</th>
            <th>Market</th>
            <th>Outcome</th>
            <th className="mc-group">MX</th>
            <th>PIN</th>
            <th>Fair</th>
            <SortHeader sortKey="pin" sort={sort} setSort={setSort} className="mc-group"
              title="MerkurXtip price / Pinnacle price − 1">MX vs PIN</SortHeader>
            <SortHeader sortKey="fair" sort={sort} setSort={setSort}
              title="MerkurXtip price / Pinnacle fair price − 1">MX vs fair</SortHeader>
            <th className="mc-group" title="Market margin MerkurXtip / Pinnacle">Margin MX / PIN</th>
            <th className="mc-group" title="Last price change at MerkurXtip and Pinnacle (bold: in the last 15 min)">Change</th>
            <th className="mc-group" title="What was done about the outcome; every user sees the comments">Trader comment</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((v) => {
            const match = v.match || matchesById.get(v.matchId);
            const comp = v.comp || byComp.get(match.leagueId);
            const id = String(v.matchId);
            const rowSport = v.sport || screenSport;
            const mark = markOf(v);
            const rowPeriod = v.period || "ft";
            const picked = !!slip?.has(betId(rowSport, v.matchId, rowPeriod, v.group, v.line, v.key));
            const toggleSlip = (event) => {
              event.stopPropagation();
              slip?.toggle({
                sport: rowSport,
                matchId: v.matchId,
                home: match.home,
                away: match.away,
                starts: match.starts,
                period: rowPeriod,
                periodLabel: v.periodLabel,
                group: v.group,
                line: v.line ?? null,
                outcomeKey: v.key,
                label: v.label,
                pinnacle: v.pinnacle ?? null,
                fair: v.fair ?? null,
                merkur: v.merkur ?? null,
                ev: v.ev ?? null,
              });
            };
            const oddsClick = (event) => {
              event.stopPropagation();
              if (slip?.pickMode) {
                toggleSlip(event);
                return;
              }
              onOdds(id, v);
            };
            return (
              <tr
                key={`${v.sport || ""}-${v.matchId}-${v.period}-${v.group}-${v.line}-${v.key}`}
                className={`mc-row${id === selectedId ? " selected" : ""}${mark ? " marked" : ""}`}
                onClick={() => onSelect(id, v)}
              >
                <td className="mc-match">
                  <div className="mc-when">
                    {v.sport && <SportIcon sport={v.sport} />}
                    {fmtKickoffShort(new Date(match.starts))}
                    {comp && <CompBadge competition={comp} />}
                    <KickoffWarning diff={match.merkur?.kickoffDiff} />
                  </div>
                  <div className="mc-teams">
                    <b>{match.home}</b> <span>vs</span> <b>{match.away}</b>
                  </div>
                </td>
                <td className="value-market">
                  {groupLabel(v.group)}
                  {v.line != null && <b> {marketLine(v.group, v.line)}</b>}
                  {v.derived && <DerivedTag />}
                  {v.modeled && <ModeledTag />}
                  {v.stale != null && <StaleTag gap={v.stale} />}
                  {v.period && v.period !== "ft" && <small>{v.periodLabel || "1st half"}</small>}
                </td>
                <td className="value-side">
                  <button
                    type="button"
                    className={`slip-mini-btn${picked ? " active" : ""}`}
                    onClick={toggleSlip}
                    title={picked ? "Remove from the slip" : "Add to the slip"}
                    aria-pressed={picked}
                  >
                    {picked ? "✓" : "+"}
                  </button>
                  <span>{v.label}</span>
                </td>
                <td className={`mc-odds mc-click mc-group${picked ? " slip-selected" : ""}`} onClick={oddsClick}>
                  <span className={`mc-cell ${v.ev >= 0 ? "mx-fair" : "mx-above"}`}>{fmt2(v.merkur)}</span>
                </td>
                <td className={`mc-odds mc-click${picked ? " slip-selected" : ""}`} onClick={oddsClick}>{fmtOdds(v.pinnacle)}</td>
                <td className={`mc-odds mc-click muted${picked ? " slip-selected" : ""}`} onClick={oddsClick}>{fmtOdds(v.fair)}</td>
                <td className="mc-odds mc-group value-pct">{fmtEv(v.overPinnacle)}</td>
                <td className="mc-odds">
                  <span className={`ev-chip ${evClass(v.ev)}`}>{fmtEv(v.ev)}</span>
                </td>
                <td className="mc-group muted value-margin">
                  {fmtMargins(v.merkurMargin, v.pinnacleMargin)}
                </td>
                <td className="mc-group value-change"><ChangeTimes value={v} /></td>
                <td className="mc-group value-mark">
                  <MarkCell key={`${markKey(rowSport, v)}|${mark?.status || ""}|${mark?.note || ""}`}
                    sport={rowSport} value={v} match={match} mark={mark} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}

// One outcome per line market of a match (the largest edge); markets without a line keep every outcome.
export function bestPerMarket(values) {
  const best = new Map();
  const out = [];
  for (const v of values) {
    if (v.line == null) {
      out.push(v);
      continue;
    }
    const key = `${v.matchId}|${v.period}|${v.group}`;
    if (!best.has(key) || v.ev > best.get(key).ev) best.set(key, v);
  }
  return [...out, ...best.values()];
}
