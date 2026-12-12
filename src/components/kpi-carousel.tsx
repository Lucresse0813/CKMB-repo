"use client";

import { useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Mars, QrCode, Users, Venus } from "lucide-react";

type Metric = {
  label: string;
  value: number;
  icon: "users" | "male" | "female" | "qr" | "calendar";
  tone: string;
};

const icons = {
  users: Users,
  male: Mars,
  female: Venus,
  qr: QrCode,
  calendar: CalendarDays,
};

export function KpiCarousel({ metrics }: { metrics: Metric[] }) {
  const [index, setIndex] = useState(0);
  const pointerStart = useRef<{ id: number; x: number } | null>(null);
  const currentMetric = metrics[index];
  if (!currentMetric) return null;

  function move(direction: number) {
    setIndex((current) => (current + direction + metrics.length) % metrics.length);
  }

  return (
    <section
      aria-label="Dashboard metrics"
      className="group relative overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm transition-shadow hover:shadow-md"
      onPointerDown={(event) => {
        if (event.target instanceof Element && event.target.closest("button")) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        pointerStart.current = { id: event.pointerId, x: event.clientX };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={(event) => {
        const start = pointerStart.current;
        pointerStart.current = null;
        if (!start || start.id !== event.pointerId) return;
        const distance = event.clientX - start.x;
        if (Math.abs(distance) > 40) move(distance < 0 ? 1 : -1);
      }}
      onPointerCancel={() => {
        pointerStart.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") move(1);
        if (event.key === "ArrowLeft") move(-1);
      }}
      tabIndex={0}
      style={{ touchAction: "pan-y" }}
    >
      <div className="relative min-h-48 sm:min-h-52">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="flex h-full transition-transform duration-500 ease-out motion-reduce:transition-none"
            style={{ transform: `translateX(-${index * 100}%)` }}
          >
            {metrics.map((metric, metricIndex) => {
              const MetricIcon = icons[metric.icon];
              return (
                <div
                  key={metric.label}
                  aria-hidden={metricIndex !== index}
                  className="grid min-w-full place-items-center px-16 py-7 text-center"
                >
                  <div>
                    <div className={`mx-auto grid h-12 w-12 place-items-center rounded-xl ${metric.tone}`}><MetricIcon size={22} /></div>
                    <p className="mt-4 text-4xl font-bold tabular-nums text-slate-900">{metric.value.toLocaleString()}</p>
                    <p className="mt-1 text-sm font-medium text-slate-500">{metric.label}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <button type="button" aria-label="Previous metric" onClick={() => move(-1)} className="absolute left-3 top-1/2 z-10 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white/90 text-slate-600 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#26744d]"><ChevronLeft size={18} /></button>
        <button type="button" aria-label="Next metric" onClick={() => move(1)} className="absolute right-3 top-1/2 z-10 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white/90 text-slate-600 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#26744d]"><ChevronRight size={18} /></button>
      </div>
      <div className="flex items-center justify-center gap-2 border-t border-slate-100 px-4 py-3">
        <span className="mr-2 text-xs font-medium text-slate-400">Drag or swipe to explore</span>
        {metrics.map((metric, metricIndex) => (
          <button
            key={metric.label}
            type="button"
            aria-label={`Show ${metric.label}`}
            aria-current={index === metricIndex ? "true" : undefined}
            onClick={() => setIndex(metricIndex)}
            className={`h-2 rounded-full transition-all ${index === metricIndex ? "w-5 bg-[#26744d]" : "w-2 bg-slate-200 hover:bg-slate-300"}`}
          />
        ))}
        <span className="sr-only" aria-live="polite">{currentMetric.label}: {currentMetric.value}</span>
      </div>
      <div className="pointer-events-none absolute right-0 top-0 h-20 w-20 rounded-bl-full bg-emerald-50/60" />
    </section>
  );
}
