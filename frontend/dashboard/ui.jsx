// Small components shared by every sport: competition badge, price, tags and kickoff warning.
import { fmtOdds, movement } from "./format.js";

export const ML_SIDES = [["home", "1"], ["draw", "X"], ["away", "2"]];

export function CompBadge({ competition }) {
  return <i className={`comp-badge ${competition.badge || competition.key}`} aria-hidden="true">{competition.code}</i>;
}

const DERIVED_HINT =
  "Derived: MerkurXtip does not offer this line as a two-way market. The price comes from 1X2, double chance or European handicap, so it has no margin.";

export function DerivedTag() {
  return <i className="derived-tag" title={DERIVED_HINT}>der.</i>;
}

export function ModeledTag() {
  return (
    <i className="derived-tag" title="Pinnacle does not quote this line. The fair price is estimated by a model from Pinnacle's line ladder.">
      model
    </i>
  );
}

export function StaleTag({ gap }) {
  const text = `${gap > 0 ? "+" : "−"}${Math.abs(gap)}`;
  return (
    <i className="stale-tag" title={`MerkurXtip main line differs from Pinnacle by ${text}: the offer is lagging.`}>
      late {text}
    </i>
  );
}

export function Price({ odds, fair, prev, open, compact }) {
  const move = movement(odds, prev);
  const title = [
    fair ? `Fair: ${fmtOdds(fair)}` : null,
    prev ? `Previous: ${fmtOdds(prev)}` : null,
    open ? `Opening: ${fmtOdds(open)}` : null,
  ].filter(Boolean).join(" · ");
  return (
    <span className={`price ${move}`} title={title}>
      <span className="price-odds">
        {fmtOdds(odds)}
        {move && <i className="arrow" aria-label={move === "up" ? "rising" : "falling"}>{move === "up" ? "▲" : "▼"}</i>}
      </span>
      {!compact && <span className="price-fair">{fmtOdds(fair)}</span>}
    </span>
  );
}

export function KickoffWarning({ diff }) {
  if (!diff) return null;
  return (
    <span className="kickoff-warn" title="Kickoff time in the MerkurXtip offer differs from Pinnacle's">
      ⏱ MX {diff > 0 ? "+" : "−"}{Math.abs(diff)} min
    </span>
  );
}
