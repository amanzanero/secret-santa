import type { ComponentProps, ReactNode } from "react";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

const BUTTON = {
  primary: "bg-berry text-on-dark shadow-card hover:brightness-110",
  secondary: "border-2 border-midnight bg-surface text-midnight hover:bg-silver-frost",
  quiet: "border-2 border-silver bg-transparent text-midnight hover:bg-silver-frost",
};

export function Button({
  variant = "primary",
  small,
  className,
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof BUTTON; small?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full font-bold disabled:opacity-50",
        small ? "min-h-10 px-4 text-sm" : "min-h-12 px-6 text-base",
        BUTTON[variant],
        className,
      )}
    />
  );
}

const CONTROL = "min-h-12 w-full rounded-xl border-2 border-silver bg-surface px-3.5 text-lg text-midnight placeholder:text-midnight-soft/60";

function Labelled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="font-bold">
        {label}
        {hint && <span className="font-normal text-midnight-soft"> {hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function Field({ label, hint, ...props }: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <Labelled label={label} hint={hint}>
      <input {...props} className={CONTROL} />
    </Labelled>
  );
}

export function SelectField({ label, hint, ...props }: ComponentProps<"select"> & { label: string; hint?: string }) {
  return (
    <Labelled label={label} hint={hint}>
      <select {...props} className={CONTROL} />
    </Labelled>
  );
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={cx("rounded-3xl border border-silver bg-surface p-5 shadow-card sm:p-7", className)} />;
}

export function ErrorBox({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div role="alert" className="rounded-2xl border-2 border-berry bg-surface px-4 py-3">
      {title && <p className="font-hand text-3xl font-bold text-berry">{title}</p>}
      <p className="font-bold">{children}</p>
    </div>
  );
}

export function Pill({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-label text-sm font-bold whitespace-nowrap",
        done ? "border-sage-deep bg-sage-frost text-midnight" : "border-silver bg-silver-frost text-midnight-soft",
      )}
    >
      <span aria-hidden>{done ? "✓" : "○"}</span>
      {children}
    </span>
  );
}

export function StitchedDivider({ className }: { className?: string }) {
  return <hr className={cx("border-t-[3px] border-dashed border-silver", className)} />;
}

export function Label({ className, ...props }: ComponentProps<"p">) {
  return <p {...props} className={cx("font-label text-sm tracking-widest text-midnight-soft uppercase", className)} />;
}

export function DrawnStamp({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        "inline-block -rotate-8 rounded-lg border-4 border-double border-berry px-3 py-0.5 font-label text-xl font-bold tracking-widest text-berry uppercase",
        className,
      )}
    >
      Drawn!
    </span>
  );
}

export function Snowflake({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      {[0, 60, 120, 180, 240, 300].map((angle) => (
        <path key={angle} d="M24 24V5M24 12l-5-5M24 12l5-5" transform={`rotate(${angle} 24 24)`} />
      ))}
    </svg>
  );
}

export function GiftTag({ label, name }: { label: string; name: string }) {
  return (
    <div className="gift-tag relative -rotate-2">
      <div className="gift-tag-body relative bg-sage-frost py-5 pr-5 pl-20">
        <span aria-hidden className="absolute top-1/2 left-9 size-4 -translate-y-1/2 rounded-full border-4 border-silver bg-paper" />
        <div className="border-l-2 border-dashed border-sage-deep pl-4">
          <p className="font-label text-base font-bold text-sage-deep">{label}</p>
          <p className="font-hand text-5xl/tight font-bold wrap-anywhere">{name}</p>
        </div>
      </div>
      <svg aria-hidden viewBox="0 0 60 50" className="absolute top-[calc(50%-46px)] -left-5 h-12 w-14 text-midnight-soft">
        <path d="M56 46C20 40 0 22 12 10s34 6 44 36" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5 2" />
      </svg>
    </div>
  );
}
