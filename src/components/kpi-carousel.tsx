"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Mars,
  QrCode,
  Users,
  Venus,
} from "lucide-react";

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

function AnimatedNumber({ value }: { value: number }) {
  const [displayValue, setDisplayValue] = useState(value);
  const displayValueRef = useRef(value);

  useEffect(() => {
    const startValue = displayValueRef.current;
    if (startValue === value) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      displayValueRef.current = value;
      const frame = requestAnimationFrame(() => setDisplayValue(value));
      return () => cancelAnimationFrame(frame);
    }

    let startTime: number | undefined;
    let frame = 0;
    const animate = (time: number) => {
      startTime ??= time;
      const progress = Math.min((time - startTime) / 420, 1);
      const eased = 1 - (1 - progress) ** 3;
      const nextValue = Math.round(startValue + (value - startValue) * eased);
      displayValueRef.current = nextValue;
      setDisplayValue(nextValue);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <>{displayValue.toLocaleString()}</>;
}

export function KpiCarousel({ metrics }: { metrics: Metric[] }) {
  const [index, setIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [slideSize, setSlideSize] = useState(248);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const pointerStart = useRef<{ id: number; y: number; index: number } | null>(null);
  const currentMetric = metrics[index];

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSlideSize(entry.contentRect.height);
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  if (!currentMetric) return null;

  function move(direction: number) {
    setIndex((current) => (current + direction + metrics.length) % metrics.length);
    setDragOffset(0);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.target instanceof Element && event.target.closest("button")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointerStart.current = { id: event.pointerId, y: event.clientY, index };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    setTilt({ x: 0, y: 0 });
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerStart.current;
    if (start && start.id === event.pointerId) {
      const distance = event.clientY - start.y;
      const atTop = start.index === 0 && distance > 0;
      const atBottom = start.index === metrics.length - 1 && distance < 0;
      setDragOffset(atTop || atBottom ? distance * 0.25 : distance);
      return;
    }
    if (event.pointerType !== "mouse") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
    const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
    setTilt({ x: -vertical * 5, y: horizontal * 5 });
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerStart.current;
    if (!start || start.id !== event.pointerId) return;
    const distance = event.clientY - start.y;
    const step = slideSize || viewportRef.current?.clientHeight || 240;
    const nearestIndex = Math.round(start.index - distance / step);
    setIndex(Math.max(0, Math.min(metrics.length - 1, nearestIndex)));
    pointerStart.current = null;
    setDragOffset(0);
    setIsDragging(false);
    setTilt({ x: 0, y: 0 });
  }

  function cancelPointer() {
    pointerStart.current = null;
    setDragOffset(0);
    setIsDragging(false);
    setTilt({ x: 0, y: 0 });
  }

  const trackOffset = -index * slideSize + dragOffset;
  const trackStyle = {
    "--kpi-track-offset": `${trackOffset}px`,
  } as CSSProperties;

  return (
    <section
      aria-label="Dashboard metrics"
      className="relative overflow-hidden rounded-[28px] border border-white/70 bg-gradient-to-br from-white/95 via-white/85 to-emerald-50/90 p-3 shadow-[0_20px_60px_-36px_rgba(16,87,56,0.55)] ring-1 ring-emerald-900/5 backdrop-blur-md sm:p-4"
    >
      <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald-200/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-20 h-52 w-52 rounded-full bg-lime-100/45 blur-3xl" />
      <div
        ref={viewportRef}
        className="kpi-viewport relative h-[248px] cursor-grab overflow-hidden rounded-3xl active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancelPointer}
        onPointerLeave={() => {
          if (!pointerStart.current) setTilt({ x: 0, y: 0 });
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "PageDown") {
            event.preventDefault();
            move(1);
          }
          if (event.key === "ArrowUp" || event.key === "PageUp") {
            event.preventDefault();
            move(-1);
          }
        }}
        tabIndex={0}
        role="region"
        aria-roledescription="vertical carousel"
        aria-label={`${currentMetric.label}: ${currentMetric.value.toLocaleString()}`}
      >
        <div
          className={`kpi-track flex h-full w-full flex-col ${isDragging ? "is-dragging" : ""}`}
          style={trackStyle}
        >
          {metrics.map((metric, metricIndex) => {
            const MetricIcon = icons[metric.icon];
            const active = metricIndex === index;
            const cardStyle = active
              ? ({
                  "--kpi-tilt-x": `${tilt.x}deg`,
                  "--kpi-tilt-y": `${tilt.y}deg`,
                } as CSSProperties)
              : undefined;
            return (
              <div
                key={metric.label}
                aria-hidden={!active}
                className="kpi-slide flex h-full w-full shrink-0 items-center justify-center px-2 py-2 sm:px-5"
              >
                <article
                  className="kpi-card relative flex h-full w-full max-w-3xl flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/80 bg-white/65 px-8 py-5 text-center shadow-[0_12px_42px_-28px_rgba(15,76,48,0.48)] backdrop-blur-sm sm:px-12"
                  data-active={active}
                  style={cardStyle}
                >
                  {active && (
                    <div className="kpi-gradient-accent absolute inset-x-10 top-0 h-1 rounded-b-full" />
                  )}
                  <div
                    className={`grid h-12 w-12 place-items-center rounded-2xl shadow-sm ring-1 ring-black/[0.03] ${metric.tone}`}
                  >
                    <MetricIcon size={22} strokeWidth={2} />
                  </div>
                  <p className="mt-3 text-4xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-5xl">
                    <AnimatedNumber value={metric.value} />
                  </p>
                  <p className="mt-1 text-xs font-bold uppercase tracking-[0.16em] text-slate-500 sm:text-sm">
                    {metric.label}
                  </p>
                  <span className="mt-3 h-1 w-10 rounded-full bg-emerald-600/20" />
                </article>
              </div>
            );
          })}
        </div>

        <div className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2 sm:right-5">
          <button
            type="button"
            aria-label="Previous metric"
            onClick={() => move(-1)}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/80 bg-white/75 text-emerald-900 shadow-sm backdrop-blur transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#26744d]"
          >
            <ChevronUp size={18} />
          </button>
          <button
            type="button"
            aria-label="Next metric"
            onClick={() => move(1)}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/80 bg-white/75 text-emerald-900 shadow-sm backdrop-blur transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#26744d]"
          >
            <ChevronDown size={18} />
          </button>
        </div>
      </div>

      <div className="relative mt-2 flex items-center justify-between gap-3 border-t border-emerald-900/10 px-2 pt-3 sm:px-4">
        <span className="min-w-0 text-xs font-medium text-slate-500">
          Drag up or down to explore
        </span>
        <div className="flex items-center gap-1.5" aria-label="Choose a metric">
          {metrics.map((metric, metricIndex) => (
            <button
              key={metric.label}
              type="button"
              aria-label={`Show ${metric.label}`}
              aria-current={index === metricIndex ? "true" : undefined}
              onClick={() => {
                setIndex(metricIndex);
                setDragOffset(0);
              }}
              className={`h-1.5 rounded-full transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#26744d] motion-reduce:transition-none ${
                index === metricIndex
                  ? "w-5 bg-[#26744d]"
                  : "w-1.5 bg-emerald-900/20 hover:bg-emerald-900/40"
              }`}
            />
          ))}
        </div>
        <span className="shrink-0 text-xs font-bold tabular-nums text-emerald-900/60">
          {String(index + 1).padStart(2, "0")} / {String(metrics.length).padStart(2, "0")}
        </span>
        <span className="sr-only" aria-live="polite">
          {currentMetric.label}: {currentMetric.value.toLocaleString()}
        </span>
      </div>
    </section>
  );
}
