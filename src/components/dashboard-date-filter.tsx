"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type DatePeriod = "daily" | "monthly" | "yearly";

function isDatePeriod(value: string): value is DatePeriod {
  return value === "daily" || value === "monthly" || value === "yearly";
}

function valueForPeriod(period: DatePeriod, date: string) {
  if (period === "monthly") return date.slice(0, 7);
  if (period === "yearly") return date.slice(0, 4);
  return date;
}

function dateForValue(period: DatePeriod, value: string) {
  if (period === "monthly") return `${value}-01`;
  if (period === "yearly") return `${value}-01-01`;
  return value;
}

export function DashboardDateFilter({
  period,
  selectedDate,
  todayDate,
}: {
  period: DatePeriod;
  selectedDate: string;
  todayDate: string;
}) {
  const router = useRouter();
  const [activePeriod, setActivePeriod] = useState(period);
  const [value, setValue] = useState(valueForPeriod(period, selectedDate));
  const [pending, startTransition] = useTransition();

  function applyFilter(nextPeriod: DatePeriod, nextValue: string) {
    const maxForPeriod = valueForPeriod(nextPeriod, todayDate);
    if (nextPeriod === "yearly" && !/^\d{4}$/.test(nextValue)) {
      setValue(nextValue);
      return;
    }
    if (nextValue > maxForPeriod) return;
    setActivePeriod(nextPeriod);
    setValue(nextValue);
    const date = dateForValue(nextPeriod, nextValue);
    startTransition(() => {
      router.replace(`/dashboard?period=${nextPeriod}&date=${encodeURIComponent(date)}`, { scroll: false });
    });
  }

  function changePeriod(nextPeriod: DatePeriod) {
    const currentDate =
      activePeriod === "yearly" && !/^\d{4}$/.test(value)
        ? `${todayDate.slice(0, 4)}-01-01`
        : dateForValue(activePeriod, value);
    applyFilter(nextPeriod, valueForPeriod(nextPeriod, currentDate));
  }

  const maxValue = valueForPeriod(activePeriod, todayDate);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-xs font-semibold text-slate-500">
        Registration period
        <select
          value={activePeriod}
          onChange={(event) => {
            if (isDatePeriod(event.target.value)) changePeriod(event.target.value);
          }}
          className="mt-1 block h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 outline-none focus:border-[#26744d]"
        >
          <option value="daily">Daily</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-500">
        {activePeriod === "daily" ? "Select date" : activePeriod === "monthly" ? "Select month" : "Select year"}
        <input
          type={activePeriod === "daily" ? "date" : activePeriod === "monthly" ? "month" : "number"}
          value={value}
          min={activePeriod === "yearly" ? "1900" : undefined}
          max={maxValue}
          step={activePeriod === "yearly" ? "1" : undefined}
          onChange={(event) => applyFilter(activePeriod, event.target.value)}
          className="mt-1 block h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 outline-none focus:border-[#26744d]"
        />
      </label>
      <span aria-live="polite" className="pb-2 text-xs text-slate-400">
        {pending ? "Updating…" : "Philippine time"}
      </span>
    </div>
  );
}
