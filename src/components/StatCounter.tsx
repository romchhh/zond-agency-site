"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

type StatCounterProps = {
  value: string;
};

export default function StatCounter({ value }: StatCounterProps) {
  const ref = useRef<HTMLElement>(null);
  const [display, setDisplay] = useState<number | null>(null);
  const [, digits = "", suffix = ""] = value.match(/^(\d+)(\D*)$/) ?? [];
  const number = Number(digits);
  const animate = number > 0 && Number.isSafeInteger(number);
  const padding = digits.startsWith("0") ? digits.length : 0;

  useEffect(() => {
    const el = ref.current;
    if (!el || !animate) return;

    let frame: number;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        flushSync(() => setDisplay(0));

        const duration = Math.min(2200, 900 + number * 12);
        let start: number | undefined;

        const tick = (now: number) => {
          start ??= now;
          const progress = Math.min((now - start) / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          setDisplay(Math.round(eased * number));
          if (progress < 1) frame = requestAnimationFrame(tick);
        };

        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.35, rootMargin: "0px 0px -40px 0px" },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [animate, number]);

  const counting = display !== null && display < number;
  return (
    <strong
      ref={ref}
      data-stat-pending={animate && display === null ? "" : undefined}
      data-stat-value={counting ? value : undefined}
    >
      {counting ? <span>{String(display).padStart(padding, "0") + suffix}</span> : value}
    </strong>
  );
}
