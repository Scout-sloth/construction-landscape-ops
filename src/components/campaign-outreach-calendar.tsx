"use client";

import { useMemo, useState } from "react";
import { formatAssetType } from "@/lib/types";

export type CalendarOutreach = {
  id: string;
  name: string;
  channel: string;
  /** Postgres `date` may arrive as string, Date, or null */
  scheduled_on: string | Date | null;
};

type Props = {
  outreaches: CalendarOutreach[];
  /** YYYY-MM-DD seed for the first month shown (Date/null-safe) */
  initialMonth?: string | Date | null;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Normalize string | Date | null into YYYY-MM-DD, or null when missing/invalid. */
function toYmdString(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    // node-pg maps `date` to UTC midnight Date
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const ymd = trimmed.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function parseYmd(value: unknown): { y: number; m: number; d: number } | null {
  const ymd = toYmdString(value);
  if (!ymd) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return null;
  return {
    y: Number(match[1]),
    m: Number(match[2]),
    d: Number(match[3]),
  };
}

function monthLabel(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "America/Los_Angeles",
  });
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function CampaignOutreachCalendar({
  outreaches,
  initialMonth,
}: Props) {
  const seed = parseYmd(initialMonth) ?? (() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: 1 };
  })();

  const [cursor, setCursor] = useState({ year: seed.y, month: seed.m - 1 });

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarOutreach[]>();
    for (const outreach of outreaches) {
      const key = toYmdString(outreach.scheduled_on);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(outreach);
      map.set(key, list);
    }
    return map;
  }, [outreaches]);

  const unscheduled = outreaches.filter(
    (item) => !toYmdString(item.scheduled_on),
  );
  const totalDays = daysInMonth(cursor.year, cursor.month);
  const startWeekday = new Date(cursor.year, cursor.month, 1).getDay();
  const cells: Array<{ day: number | null; key: string }> = [];
  for (let i = 0; i < startWeekday; i += 1) {
    cells.push({ day: null, key: `pad-${i}` });
  }
  for (let day = 1; day <= totalDays; day += 1) {
    const mm = String(cursor.month + 1).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    cells.push({ day, key: `${cursor.year}-${mm}-${dd}` });
  }

  function shiftMonth(delta: number) {
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  return (
    <div className="outreach-calendar">
      <div className="row space-between wrap" style={{ marginBottom: "0.85rem", gap: "0.75rem" }}>
        <div>
          <h3 className="h-display" style={{ margin: 0, fontSize: "1.1rem" }}>
            Send calendar
          </h3>
          <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.88rem" }}>
            When scheduled channel messages would go out for this campaign.
          </p>
        </div>
        <div className="row wrap" style={{ gap: "0.4rem", alignItems: "center" }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: "0.35rem 0.7rem", fontSize: "0.85rem" }}
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
          >
            Prev
          </button>
          <strong style={{ minWidth: "9.5rem", textAlign: "center" }}>
            {monthLabel(cursor.year, cursor.month)}
          </strong>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: "0.35rem 0.7rem", fontSize: "0.85rem" }}
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
          >
            Next
          </button>
        </div>
      </div>

      <div className="outreach-calendar-grid" role="grid" aria-label="Campaign send calendar">
        {WEEKDAYS.map((label) => (
          <div key={label} className="outreach-calendar-weekday">
            {label}
          </div>
        ))}
        {cells.map((cell) => {
          if (cell.day == null) {
            return <div key={cell.key} className="outreach-calendar-cell empty" />;
          }
          const items = byDay.get(cell.key) ?? [];
          return (
            <div
              key={cell.key}
              className={`outreach-calendar-cell${items.length ? " has-sends" : ""}`}
              role="gridcell"
            >
              <span className="outreach-calendar-day">{cell.day}</span>
              {items.length > 0 ? (
                <ul className="outreach-calendar-events">
                  {items.map((item) => (
                    <li key={item.id} title={item.name}>
                      <span className="outreach-calendar-channel">
                        {formatAssetType(item.channel)}
                      </span>
                      <span className="outreach-calendar-name">{item.name}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </div>

      {unscheduled.length > 0 ? (
        <p className="muted" style={{ margin: "0.85rem 0 0", fontSize: "0.88rem" }}>
          Unscheduled ({unscheduled.length}):{" "}
          {unscheduled
            .map(
              (item) =>
                `${formatAssetType(item.channel)} · ${item.name || "Untitled"}`,
            )
            .join("; ")}
        </p>
      ) : null}
    </div>
  );
}
