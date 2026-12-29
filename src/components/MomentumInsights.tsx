"use client";

import { computeMomentumInsights } from "@/lib/insights";
import type { WinRecord } from "@/lib/types";

interface MomentumInsightsProps {
  wins: WinRecord[];
}

export function MomentumInsights({ wins }: MomentumInsightsProps) {
  if (wins.length === 0) return null;
  const stats = computeMomentumInsights(wins);

  return (
    <section className="insights-wrap" aria-label="Momentum insights">
      <div className="insights-head">
        <h3>14-day momentum (IST)</h3>
        <span className="insights-sub">
          {stats.activeDays14}/14 active days · {stats.totalMinutesStarted} min started
        </span>
      </div>

      <div className="heatmap-grid" role="list" aria-label="Last 14 days activity">
        {stats.heatmap14.map((day) => (
          <div
            key={day.dayKey}
            role="listitem"
            className={`heat-cell level-${day.level}`}
            title={`${day.label}: ${day.count} win${day.count === 1 ? "" : "s"}`}
            aria-label={`${day.label}: ${day.count} win${day.count === 1 ? "" : "s"}`}
          >
            <span>{day.dayKey.slice(8)}</span>
          </div>
        ))}
      </div>

      <div className="insights-cols">
        <div className="insights-panel">
          <p className="mini-label">Top excuse patterns</p>
          <div className="insights-bars">
            {stats.topExcuses.map((item) => (
              <div key={item.label} className="insight-bar-row">
                <span className="insight-label">{item.label}</span>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: `${Math.max(10, item.pct)}%` }} />
                </div>
                <span className="bar-pct">{item.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="insights-panel">
          <p className="mini-label">Languages used</p>
          <div className="insights-bars">
            {stats.languages.map((item) => (
              <div key={item.label} className="insight-bar-row">
                <span className="insight-label">{item.label}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill secondary"
                    style={{ width: `${Math.max(10, item.pct)}%` }}
                  />
                </div>
                <span className="bar-pct">{item.pct}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
