// Football boards: Pinnacle board and the MerkurXtip vs Pinnacle comparison board.
import { useMemo } from "react";
import { fmt2, fmtKickoffShort, fmtLimit, fmtLine, fmtOdds, merkurClass, merkurTitle, pinnacleClass, timeFmt } from "../format.js";
import { CompBadge, KickoffWarning, ML_SIDES, Price } from "../ui.jsx";
import { betId, useBetslip } from "../betslip.jsx";

function OpenDelta({ match }) {
  if (!match.open || !match.ml) return <span className="muted">—</span>;
  // Biggest relative move of the home or away price since we first saw the match.
  const moves = ["home", "away"].map((side) => {
    const open = match.open[side];
    const now = match.ml?.[side]?.odds;
    return open && now ? { side, pct: (now - open) / open } : null;
  }).filter(Boolean);
  if (!moves.length) return <span className="muted">—</span>;
  const top = moves.reduce((a, b) => (Math.abs(b.pct) > Math.abs(a.pct) ? b : a));
  if (Math.abs(top.pct) < 0.005) return <span className="muted">0%</span>;
  const shortening = top.pct < 0;
  return (
    <span className={`delta ${shortening ? "short" : "drift"}`} title="Largest change of the 1 or 2 price since opening">
      {top.side === "home" ? "1" : "2"} {shortening ? "▼" : "▲"} {Math.abs(top.pct * 100).toFixed(1)}%
    </span>
  );
}

function MatchRow({ match, selected, fresh, onSelect, showLeague, competition }) {
  const kickoff = new Date(match.starts);
  return (
    <tr className={`match-row${selected ? " selected" : ""}${fresh ? " fresh" : ""}`} onClick={() => onSelect(match.id)}>
      <td className="col-time">
        <span className="kickoff">{timeFmt.format(kickoff)}</span>
      </td>
      <td className="col-match">
        <button type="button" className="match-name" aria-pressed={selected}>
          <span>{match.home}</span>
          <span>{match.away}</span>
        </button>
        {showLeague && competition && <span className="row-league"><CompBadge competition={competition} /> {competition.name}</span>}
      </td>
      {ML_SIDES.map(([side]) => (
        <td className="col-price" key={side}>
          <Price
            odds={match.ml?.[side]?.odds}
            fair={match.ml?.[side]?.fair}
            prev={match.prev?.[side]}
            open={match.open?.[side]}
          />
        </td>
      ))}
      <td className="col-margin">{match.margin != null ? `${match.margin.toFixed(1)}%` : "—"}</td>
      <td className="col-line">{match.ah ? fmtLine(match.ah.line, true) : "—"}</td>
      <td className="col-price">{match.ah ? <Price odds={match.ah.odds.home} fair={match.ah.fair.home} /> : "—"}</td>
      <td className="col-price">{match.ah ? <Price odds={match.ah.odds.away} fair={match.ah.fair.away} /> : "—"}</td>
      <td className="col-line">{match.ou ? fmtLine(match.ou.line) : "—"}</td>
      <td className="col-price">{match.ou ? <Price odds={match.ou.odds.over} fair={match.ou.fair.over} /> : "—"}</td>
      <td className="col-price">{match.ou ? <Price odds={match.ou.odds.under} fair={match.ou.fair.under} /> : "—"}</td>
      <td className="col-delta"><OpenDelta match={match} /></td>
    </tr>
  );
}

export function BoardTable({ groups, competitions, selectedId, fetchedAt, onSelect, showLeague }) {
  const byId = useMemo(() => new Map(competitions.map((c) => [c.id, c])), [competitions]);
  return (
    <div className="board-scroll">
      <table className="board">
        <thead>
          <tr className="board-head-groups">
            <th colSpan={2} />
            <th colSpan={3}>1X2 <small>price / fair</small></th>
            <th />
            <th colSpan={3}>Asian handicap</th>
            <th colSpan={3}>Goals</th>
            <th />
          </tr>
          <tr>
            <th className="col-time">Time</th>
            <th className="col-match">Match</th>
            <th className="col-price">1</th>
            <th className="col-price">X</th>
            <th className="col-price">2</th>
            <th className="col-margin">Margin</th>
            <th className="col-line">Line</th>
            <th className="col-price">Home</th>
            <th className="col-price">Away</th>
            <th className="col-line">Line</th>
            <th className="col-price">Over</th>
            <th className="col-price">Under</th>
            <th className="col-delta">Since open</th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.key}>
            <tr className="group-row">
              <th colSpan={13}>
                {group.title}
                <span>{group.matches.length}</span>
              </th>
            </tr>
            {group.matches.map((match) => (
              <MatchRow
                key={match.id}
                match={match}
                competition={byId.get(match.leagueId)}
                showLeague={showLeague}
                selected={String(match.id) === selectedId}
                fresh={!!fetchedAt && match.changedAt === fetchedAt}
                onSelect={(id) => onSelect(String(id))}
              />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function CompareRow({ match, selected, onSelect, onOdds, pinStamp, mxStamp }) {
  const slip = useBetslip();
  const x = match.merkur;
  // colour only moves from the latest refresh
  const pinPrev = pinStamp && match.changedAt === pinStamp ? match.prev : null;
  const mxPrev = mxStamp && x?.changedAt === mxStamp ? x.prev : null;
  const kickoff = new Date(match.starts);
  const limit = fmtLimit(match.ah?.max || match.ou?.max);
  const oddsClick = (event) => {
    event.stopPropagation();
    onOdds(String(match.id));
  };
  const pickMl = (side, label) => (event) => {
    if (slip?.pickMode) {
      event.stopPropagation();
      slip.toggle({
        sport: "football",
        matchId: match.id,
        home: match.home,
        away: match.away,
        starts: match.starts,
        period: "ft",
        group: "1X2",
        line: null,
        outcomeKey: side,
        label,
        pinnacle: match.ml?.[side]?.odds ?? null,
        fair: match.ml?.[side]?.fair ?? null,
        merkur: x?.ml?.[side]?.odds ?? null,
        ev: x?.ml?.[side]?.ev ?? null,
      });
      return;
    }
    oddsClick(event);
  };
  const mlPicked = (side) => !!slip?.has(betId("football", match.id, "ft", "1X2", null, side));
  return (
    <tr className={`mc-row${selected ? " selected" : ""}`} onClick={() => onSelect(String(match.id))}>
      <td className="mc-match">
        <div className="mc-when">
          {fmtKickoffShort(kickoff)}
          {x && <KickoffWarning diff={x.kickoffDiff} />}
        </div>
        {limit && <div className="mc-limit" title="Pinnacle limit of the main line (handicap, otherwise goals)">{limit}</div>}
        <div className="mc-teams">
          <b>{match.home}</b> <span>vs</span> <b>{match.away}</b>
        </div>
        <div className="mc-league">{match.leagueName}</div>
      </td>
      {ML_SIDES.map(([side, label], i) => (
        <td
          key={`f${side}`}
          className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${mlPicked(side) ? " slip-selected" : ""}`}
          onClick={pickMl(side, label)}
        >
          {fmt2(match.ml?.[side]?.fair)}
        </td>
      ))}
      {ML_SIDES.map(([side, label], i) => (
        <td
          key={`p${side}`}
          className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${mlPicked(side) ? " slip-selected" : ""}`}
          onClick={pickMl(side, label)}
        >
          <span
            className={`mc-cell ${pinnacleClass(match.ml?.[side]?.odds, pinPrev?.[side])}`}
            title={match.prev?.[side] ? `Previous: ${fmtOdds(match.prev[side])}` : undefined}
          >
            {fmt2(match.ml?.[side]?.odds)}
          </span>
        </td>
      ))}
      {ML_SIDES.map(([side, label], i) => {
        const odds = x?.ml?.[side]?.odds;
        const ev = x?.ml?.[side]?.ev;
        const pin = match.ml?.[side]?.odds;
        const prev = mxPrev?.[side];
        return (
          <td
            key={`m${side}`}
            className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${mlPicked(side) ? " slip-selected" : ""}`}
            onClick={pickMl(side, label)}
          >
            {odds ? (
              <span className={`mc-cell ${merkurClass(odds, pin, ev, prev)}`} title={merkurTitle(odds, pin, match.ml?.[side]?.fair, ev, prev)}>
                {fmt2(odds)}
              </span>
            ) : (
              <span className="muted" title={x ? "MerkurXtip has no 1X2" : "Not in the MerkurXtip offer"}>—</span>
            )}
          </td>
        );
      })}
      <GoalCells match={match} goals={match.goals} pinStamp={pinStamp} mxStamp={mxStamp} onClick={oddsClick} />
    </tr>
  );
}

const OU = [["over", "O"], ["under", "U"]];

function GoalCells({ match, goals, pinStamp, mxStamp, onClick }) {
  const slip = useBetslip();
  if (!goals) {
    return <td className="mc-line mc-group-strong" colSpan={7}><span className="muted">—</span></td>;
  }
  const pinPrev = pinStamp && goals.pinChangedAt === pinStamp ? goals.pinPrev : null;
  const mxPrev = mxStamp && goals.mxChangedAt === mxStamp ? goals.mxPrev : null;
  const pickGoal = (side) => (event) => {
    if (slip?.pickMode) {
      event.stopPropagation();
      slip.toggle({
        sport: "football",
        matchId: match.id,
        home: match.home,
        away: match.away,
        starts: match.starts,
        period: "ft",
        group: "Ukupno golova",
        line: goals.line,
        outcomeKey: side,
        label: side === "over" ? "Over" : "Under",
        pinnacle: goals.pinnacle?.[side] ?? null,
        fair: goals.fair?.[side] ?? null,
        merkur: goals.merkur?.[side] ?? null,
        ev: goals.ev?.[side] ?? null,
      });
      return;
    }
    onClick(event);
  };
  const goalPicked = (side) => !!slip?.has(betId("football", match.id, "ft", "Ukupno golova", goals.line, side));
  return (
    <>
      <td className="mc-line mc-group-strong" title={goals.merkur ? "Line both books offer, closest to Pinnacle's main line" : "Pinnacle main line"}>
        {goals.line}
      </td>
      {OU.map(([side], i) => (
        <td
          key={`gf${side}`}
          className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${goalPicked(side) ? " slip-selected" : ""}`}
          onClick={pickGoal(side)}
        >
          {fmt2(goals.fair[side])}
        </td>
      ))}
      {OU.map(([side], i) => (
        <td
          key={`gp${side}`}
          className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${goalPicked(side) ? " slip-selected" : ""}`}
          onClick={pickGoal(side)}
        >
          <span
            className={`mc-cell ${pinnacleClass(goals.pinnacle[side], pinPrev?.[side])}`}
            title={pinPrev?.[side] ? `Previous: ${fmtOdds(pinPrev[side])}` : undefined}
          >
            {fmt2(goals.pinnacle[side])}
          </span>
        </td>
      ))}
      {OU.map(([side], i) => {
        const odds = goals.merkur?.[side];
        const ev = goals.ev?.[side];
        const pin = goals.pinnacle[side];
        const prev = mxPrev?.[side];
        return (
          <td
            key={`gm${side}`}
            className={`mc-odds mc-click${i === 0 ? " mc-group" : ""}${goalPicked(side) ? " slip-selected" : ""}`}
            onClick={pickGoal(side)}
          >
            {odds ? (
              <span className={`mc-cell ${merkurClass(odds, pin, ev, prev)}`} title={merkurTitle(odds, pin, goals.fair[side], ev, prev)}>
                {fmt2(odds)}
              </span>
            ) : (
              <span className="muted" title="MerkurXtip does not offer this line">—</span>
            )}
          </td>
        );
      })}
    </>
  );
}

export function CompareTable({ matches, selectedId, onSelect, onOdds, pinStamp, mxStamp }) {
  return (
    <div className="board-scroll mc-wrap">
      <table className="mc-board">
        <thead>
          <tr>
            <th rowSpan={2} className="mc-match">Match</th>
            <th colSpan={3} className="mc-group">Pinnacle no-vig</th>
            <th colSpan={3} className="mc-group">Pinnacle</th>
            <th colSpan={3} className="mc-group">MerkurXtip</th>
            <th className="mc-line mc-group-strong">Goals</th>
            <th colSpan={2} className="mc-group">No-vig</th>
            <th colSpan={2} className="mc-group">Pinnacle</th>
            <th colSpan={2} className="mc-group">MerkurXtip</th>
          </tr>
          <tr className="mc-sub">
            {["f", "p", "m"].map((group) =>
              ML_SIDES.map(([side, label], i) => (
                <th key={`${group}${side}`} className={i === 0 ? "mc-group" : ""}>{label}</th>
              )),
            )}
            <th className="mc-line mc-group-strong">line</th>
            {["gf", "gp", "gm"].map((group) =>
              OU.map(([side, label], i) => (
                <th key={`${group}${side}`} className={i === 0 ? "mc-group" : ""} title={side === "over" ? "Over" : "Under"}>
                  {label}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {matches.map((match) => (
            <CompareRow
              key={match.id}
              match={match}
              selected={String(match.id) === selectedId}
              onSelect={onSelect}
              onOdds={onOdds}
              pinStamp={pinStamp}
              mxStamp={mxStamp}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
