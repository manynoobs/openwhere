import type { ReactNode } from "react";

/**
 * A native select that is only as wide as its chosen option: the visible text is a span, and the
 * select sits invisibly over it, so the platform's own picker opens on click or tap.
 */
export function Pick({ value, label, className, onChange, children, aria }: {
  value: string;
  label: string;
  className: string;
  aria: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <span className={`pick ${className}`}>
      <span className="pick-text">{label}</span>
      <select value={value} aria-label={aria} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </span>
  );
}
