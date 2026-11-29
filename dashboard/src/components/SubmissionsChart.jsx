import React, { useMemo, useState } from "react";

const RANGE_OPTIONS = [
  { days: 7, label: "7D" },
  { days: 14, label: "14D" },
  { days: 30, label: "30D" },
];

/**
 * Formats a local Date into a YYYY-MM-DD key so days align with the admin's timezone.
 */
function toLocalDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatAxisDate(date) {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${m}/${d}`;
}

function formatTooltipDate(date) {
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Picks clean, human-friendly Y-axis maximum and step ticks (5 intervals).
 */
function computeYAxisScale(maxValue) {
  if (maxValue <= 5) {
    return { max: 5, ticks: [0, 1, 2, 3, 4, 5] };
  }
  const rawStep = maxValue / 5;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceStep;
  if (normalized <= 1) niceStep = 1 * magnitude;
  else if (normalized <= 2) niceStep = 2 * magnitude;
  else if (normalized <= 3) niceStep = 3 * magnitude;
  else if (normalized <= 5) niceStep = 5 * magnitude;
  else niceStep = 10 * magnitude;

  const max = niceStep * 5;
  return {
    max,
    ticks: [0, niceStep, niceStep * 2, niceStep * 3, niceStep * 4, max],
  };
}

/**
 * Refined Studio dual-series line chart showing Inbox (legitimate emails) vs. Spam
 * over the last 7 / 14 / 30 days, with interactive hover crosshair and tooltip.
 */
export default function SubmissionsChart({
  submissions = [],
  siteLabel = "All Websites",
  loading = false,
}) {
  const [rangeDays, setRangeDays] = useState(30);
  const [hoveredIndex, setHoveredIndex] = useState(null);

  const series = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days = [];
    const byKey = {};

    for (let offset = rangeDays - 1; offset >= 0; offset -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const key = toLocalDayKey(d);
      const entry = {
        key,
        date: d,
        axisLabel: formatAxisDate(d),
        tooltipDate: formatTooltipDate(d),
        inbox: 0,
        spam: 0,
      };
      days.push(entry);
      byKey[key] = entry;
    }

    for (const sub of submissions) {
      if (!sub?.created_at) continue;
      const key = toLocalDayKey(new Date(sub.created_at));
      const bucket = byKey[key];
      if (!bucket) continue;
      if (sub.status === "spam") {
        bucket.spam += 1;
      } else {
        bucket.inbox += 1;
      }
    }

    let totalInbox = 0;
    let totalSpam = 0;
    let peak = 0;

    for (const d of days) {
      totalInbox += d.inbox;
      totalSpam += d.spam;
      if (d.inbox > peak) peak = d.inbox;
      if (d.spam > peak) peak = d.spam;
    }

    return {
      days,
      totalInbox,
      totalSpam,
      scale: computeYAxisScale(peak),
    };
  }, [submissions, rangeDays]);

  // SVG layout coordinates (responsive via viewBox)
  const width = 920;
  const height = 240;
  const pad = { top: 18, right: 20, bottom: 42, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const count = series.days.length;
  const xFor = (idx) =>
    count <= 1 ? pad.left + plotW / 2 : pad.left + (idx / (count - 1)) * plotW;
  const yFor = (val) =>
    pad.top + plotH - (val / series.scale.max) * plotH;

  const inboxPoints = series.days
    .map((d, i) => `${xFor(i).toFixed(1)},${yFor(d.inbox).toFixed(1)}`)
    .join(" ");
  const spamPoints = series.days
    .map((d, i) => `${xFor(i).toFixed(1)},${yFor(d.spam).toFixed(1)}`)
    .join(" ");

  // Subtle shaded area under Inbox line
  const baselineY = (pad.top + plotH).toFixed(1);
  const inboxAreaPoints = `${xFor(0).toFixed(1)},${baselineY} ${inboxPoints} ${xFor(
    count - 1
  ).toFixed(1)},${baselineY}`;

  // Choose readable X-axis tick interval (approx 8–10 labels max)
  const xTickStep = rangeDays <= 7 ? 1 : rangeDays <= 14 ? 2 : 3;

  const activePoint =
    hoveredIndex !== null && series.days[hoveredIndex]
      ? series.days[hoveredIndex]
      : null;

  const tooltipLeftPct =
    hoveredIndex !== null && count > 1
      ? ((xFor(hoveredIndex) / width) * 100).toFixed(2)
      : 50;

  return (
    <section className="chart-card" aria-label="Submissions vs Spam chart">
      <header className="chart-header">
        <div className="chart-legend-group">
          <div className="chart-legend">
            <span className="legend-item">
              <span className="legend-dot legend-dot-inbox" />
              <span className="legend-name">Inbox</span>
              <strong className="legend-count tabular">
                {series.totalInbox}
              </strong>
            </span>
            <span className="legend-item">
              <span className="legend-dot legend-dot-spam" />
              <span className="legend-name">Spam</span>
              <strong className="legend-count tabular">
                {series.totalSpam}
              </strong>
            </span>
          </div>
          <span className="chart-scope">{siteLabel}</span>
        </div>

        <div className="chart-header-right">
          <span className="chart-period-label">
            LAST {rangeDays} DAYS
          </span>
          <div className="chart-range-tabs" role="group" aria-label="Chart date range">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                className={`range-btn ${rangeDays === opt.days ? "active" : ""}`}
                onClick={() => {
                  setRangeDays(opt.days);
                  setHoveredIndex(null);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {loading ? (
        <div className="chart-skeleton" aria-label="Loading chart">
          <div className="skeleton-line w-90" />
          <div className="skeleton-line w-75" />
          <div className="skeleton-line w-90" />
        </div>
      ) : (
        <div
          className="chart-canvas-wrap"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="chart-svg"
            role="img"
            aria-label={`Line chart showing ${series.totalInbox} inbox emails and ${series.totalSpam} spam messages over the last ${rangeDays} days`}
          >
            <defs>
              <linearGradient id="fgInboxFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines + Y-axis labels */}
            {series.scale.ticks.map((tick) => {
              const y = yFor(tick);
              return (
                <g key={tick}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    className={
                      tick === 0 ? "chart-grid-baseline" : "chart-grid-line"
                    }
                  />
                  <text
                    x={pad.left - 10}
                    y={y + 3.5}
                    textAnchor="end"
                    className="chart-axis-text"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Subtle area fill under Inbox series */}
            <polygon points={inboxAreaPoints} fill="url(#fgInboxFill)" />

            {/* Active hover vertical crosshair */}
            {hoveredIndex !== null && (
              <line
                x1={xFor(hoveredIndex)}
                y1={pad.top}
                x2={xFor(hoveredIndex)}
                y2={pad.top + plotH}
                className="chart-crosshair"
              />
            )}

            {/* Inbox series line */}
            <polyline
              fill="none"
              points={inboxPoints}
              className="chart-line-inbox"
            />

            {/* Spam series line */}
            <polyline
              fill="none"
              points={spamPoints}
              className="chart-line-spam"
            />

            {/* Data point markers + X-axis date ticks + invisible hover columns */}
            {series.days.map((d, idx) => {
              const cx = xFor(idx);
              const isHovered = hoveredIndex === idx;
              const showLabel =
                idx === count - 1 || (count - 1 - idx) % xTickStep === 0;
              const colWidth = count > 1 ? plotW / (count - 1) : plotW;

              return (
                <g key={d.key}>
                  {/* Inbox dot */}
                  <circle
                    cx={cx}
                    cy={yFor(d.inbox)}
                    r={isHovered ? 5.2 : 3.4}
                    className="chart-dot-inbox"
                  />

                  {/* Spam dot */}
                  <circle
                    cx={cx}
                    cy={yFor(d.spam)}
                    r={isHovered ? 5.2 : 3.4}
                    className="chart-dot-spam"
                  />

                  {/* X-axis angled date label */}
                  {showLabel && (
                    <text
                      x={cx}
                      y={height - 14}
                      textAnchor="middle"
                      className={`chart-axis-text ${
                        isHovered ? "chart-axis-active" : ""
                      }`}
                    >
                      {d.axisLabel}
                    </text>
                  )}

                  {/* Full-height invisible hit target for smooth hover */}
                  <rect
                    x={Math.max(pad.left, cx - colWidth / 2)}
                    y={pad.top}
                    width={colWidth}
                    height={plotH}
                    fill="transparent"
                    className="chart-hit-col"
                    onMouseEnter={() => setHoveredIndex(idx)}
                  />
                </g>
              );
            })}
          </svg>

          {/* Floating tooltip on hover */}
          {activePoint && (
            <div
              className="chart-tooltip"
              style={{
                left: `clamp(72px, ${tooltipLeftPct}%, calc(100% - 72px))`,
              }}
            >
              <div className="tooltip-date">{activePoint.tooltipDate}</div>
              <div className="tooltip-row">
                <span className="legend-dot legend-dot-inbox" />
                <span>Inbox</span>
                <strong className="tabular">{activePoint.inbox}</strong>
              </div>
              <div className="tooltip-row">
                <span className="legend-dot legend-dot-spam" />
                <span>Spam</span>
                <strong className="tabular">{activePoint.spam}</strong>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
