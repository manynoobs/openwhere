import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { crossFade, prefersReducedMotion, Spring } from "../motion/spring";
import { closeTeams, FEATURES, usePlan, useTeamsSheet, type Feature } from "../plan";
import { Icon } from "./Icon";
import "./teams.css";

// The Teams sheet: who Teams is for, what it adds (as the questions it answers), the access-code field
// and, once plans.json names one, who to ask. Opened from a locked feature or from Home's last row.
// It rises on the house spring and leaves along the same path (a bottom sheet on a phone, a card
// centred over the map on a wide screen); Escape, the close button and the scrim close it; focus stays
// inside while it is open and returns to what opened it. No prices: pricing is not decided.

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex='-1'])";

export function TeamsSheet({ narrow }: { narrow: boolean }) {
  const { open, from } = useTeamsSheet();
  // the sheet stays mounted while it moves out
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);
  if (!mounted) return null;
  return <Sheet open={open} from={from} narrow={narrow} onGone={() => setMounted(false)} />;
}

function Sheet({ open, from, narrow, onGone }: { open: boolean; from: Feature | null; narrow: boolean; onGone: () => void }) {
  const plan = usePlan();
  const unlocked = plan.plan === "teams";
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "wrong" | "done">("idle");
  const sheet = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const spring = useRef(new Spring(1, { response: 0.42, restDelta: 0.001, restSpeed: 0.01 })).current; // 1 = away
  const back = useRef<HTMLElement | null>(null);

  // in and out on one spring: up from below and back down the same way
  useLayoutEffect(() => {
    back.current = document.activeElement as HTMLElement | null;
    const off = spring.subscribe((p) => {
      const el = sheet.current;
      if (!el) return;
      const away = narrow ? el.offsetHeight + 24 : 56;
      el.style.transform = `translate3d(0, ${p * away}px, 0)`;
      if (!narrow) el.style.opacity = String(1 - Math.min(1, Math.max(0, p)));
      if (scrim.current) scrim.current.style.opacity = String(1 - Math.min(1, Math.max(0, p)));
    });
    return () => {
      off();
      spring.stop();
    };
  }, [spring, narrow]);

  useEffect(() => {
    if (open) {
      spring.to(0);
      if (prefersReducedMotion()) crossFade(sheet.current);
      heading.current?.focus({ preventScroll: true });
      // the question the visitor came from is in view
      const body = sheet.current?.querySelector<HTMLElement>(".tm-body");
      const mark = body?.querySelector<HTMLElement>('li[aria-current="true"]');
      if (body && mark) {
        const below = mark.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom;
        if (below > 0) body.scrollTop += below + 24;
      }
    } else {
      spring.to(1, {
        onRest: () => {
          back.current?.focus?.({ preventScroll: true });
          onGone();
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Escape closes; Tab stays inside
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeTeams();
      } else if (e.key === "Tab" && sheet.current) {
        const f = [...sheet.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim() || state === "checking") return;
    setState("checking");
    const ok = await plan.unlock(code);
    // the plain code is never saved; a wrong one stays in the field so a typo can be fixed
    if (ok) setCode("");
    setState(ok ? "done" : "wrong");
    if (!ok) input.current?.focus();
  };

  // what Teams adds, by tool, in the tools' order; the feature that opened the sheet is marked
  const byTool: { tool: string; items: Feature[] }[] = [];
  for (const k of plan.teamsFeatures) {
    const t = FEATURES[k].tool;
    const g = byTool.find((x) => x.tool === t) ?? (byTool.push({ tool: t, items: [] }), byTool[byTool.length - 1]);
    g.items.push(k);
  }

  return createPortal(
    <div className={`tm-root${narrow ? " narrow" : ""}`} {...(!open ? { inert: "" } : {})}>
      <div className="tm-scrim" ref={scrim} onClick={closeTeams} aria-hidden="true" />
      <div className="tm-sheet glass" ref={sheet} role="dialog" aria-modal="true" aria-labelledby="tm-title">
        <header className="tm-head">
          <h2 id="tm-title" ref={heading} tabIndex={-1}>
            OpenWhere for teams
          </h2>
          <button className="close" onClick={closeTeams} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="tm-body">
          <p className="tm-lead">
            For restaurant chains’ site-selection teams, who check candidate sites, follow competitors’ networks and put the evidence in an
            approval paper.
          </p>

          <h3 className="tm-h">What Teams adds</h3>
          {byTool.map((g) => (
            <section key={g.tool} className="tm-group" aria-label={g.tool}>
              <h4>{g.tool}</h4>
              <ul>
                {g.items.map((k) => (
                  <li key={k} aria-current={k === from ? "true" : undefined}>
                    {FEATURES[k].question}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* the code field stays in view while the list scrolls */}
        <footer className="tm-foot">
          <div className="tm-access">
            {unlocked ? (
              <>
                <p className="tm-unlocked" role="status">
                  <Icon name="check" size={16} />
                  {state === "done" ? "Unlocked. Teams is on for this device." : "Teams is unlocked on this device."}
                </p>
                <div className="t-actions">
                  <button type="button" className="btn primary" onClick={closeTeams}>
                    Done
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      plan.lock();
                      setState("idle");
                    }}
                  >
                    Lock
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={submit} noValidate>
                <label className="tm-h" htmlFor="tm-code">
                  Enter access code
                </label>
                <div className="tm-code">
                  <input
                    id="tm-code"
                    ref={input}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                      if (state === "wrong") setState("idle");
                    }}
                    autoComplete="off"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="XXXX-XXXX-XXXX"
                    aria-invalid={state === "wrong" || undefined}
                    aria-describedby="tm-msg"
                  />
                  <button type="submit" className="btn primary" disabled={!code.trim() || state === "checking"} aria-busy={state === "checking"}>
                    Unlock
                  </button>
                </div>
                <p id="tm-msg" className={`tm-msg${state === "wrong" ? " wrong" : ""}`} aria-live="polite">
                  {state === "wrong" ? "That code is not recognised. Check it and try again." : "Unlocks Teams on this device only."}
                </p>
              </form>
            )}
          </div>

          {plan.contact && !unlocked && (
            <p className="tm-ask">
              <b>Ask for access</b>
              <span>{plan.contact}</span>
            </p>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
