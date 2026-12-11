import { Icon } from "../components/Icon";
import { useT } from "../i18n";
import type { AskError, AskView, Chip } from "./ask";
import "./ask.css";

// The answer to an Ask the map question, under the search field: what the question was read as, as
// chips that can be taken away one at a time. Never an answer in words: the map and the tool show it.

export type AskState =
  | { q: string; status: "loading" }
  | { q: string; status: "error"; error: AskError }
  | {
      q: string;
      status: "done";
      /** the view as read (checked against the app), less any chips taken away */
      view: AskView;
      /** the view is open on the map (false: an unsupported question's closest view, waiting for Open) */
      applied: boolean;
      unsupported?: boolean;
      reason?: string;
      /** what was left out, or a brand the records do not have */
      notes: string[];
    };

const ERRORS: Record<AskError, "ask.errRate" | "ask.errOffline" | "ask.errUnavailable" | "ask.errLong"> = {
  rate: "ask.errRate",
  offline: "ask.errOffline",
  unavailable: "ask.errUnavailable",
  long: "ask.errLong",
};

interface Props {
  state: AskState;
  /** the view's parts, named in the interface language */
  chips: Chip[];
  onRemove: (key: string) => void;
  onOpen: () => void;
  onRetry: () => void;
  onClose: () => void;
}

export function AskStrip({ state, chips, onRemove, onOpen, onRetry, onClose }: Props) {
  const t = useT();
  return (
    <section className="ask" aria-label={t("ask.label")} aria-busy={state.status === "loading"}>
      <div className="ask-head">
        <p className="ask-q">{t("ask.quote", { q: state.q })}</p>
        <button type="button" className="ask-close" aria-label={t("common.close")} onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      <div aria-live="polite">
        {state.status === "loading" && <p className="ask-status">{t("ask.loading")}</p>}
        {state.status === "error" && (
          <p className="ask-status">
            {t(ERRORS[state.error])}{" "}
            {state.error !== "long" && (
              <button type="button" className="linkbtn" onClick={onRetry}>
                {t("ask.retry")}
              </button>
            )}
          </p>
        )}
        {state.status === "done" && (
          <>
            {state.unsupported && <p className="ask-reason">{state.reason || t("ask.unsupported")}</p>}
            {chips.length > 0 ? (
              <>
                <p className="ask-label">{state.unsupported ? t("ask.closest") : t("ask.readAs")}</p>
                <ul className="ask-chips">
                  {chips.map((c) => (
                    <li key={c.key}>
                      <span>{c.label}</span>
                      <button type="button" aria-label={t("ask.remove", { label: c.label })} onClick={() => onRemove(c.key)}>
                        <Icon name="x" size={12} />
                      </button>
                    </li>
                  ))}
                  {!state.applied && (
                    <li className="ask-open">
                      <button type="button" onClick={onOpen}>
                        {t("ask.open")}
                      </button>
                    </li>
                  )}
                </ul>
              </>
            ) : (
              !state.unsupported && <p className="ask-reason">{t("ask.nothing")}</p>
            )}
            {state.notes.map((n) => (
              <p key={n} className="ask-reason">
                {n}
              </p>
            ))}
            <p className="ask-note">{t("ask.note")}</p>
          </>
        )}
      </div>
    </section>
  );
}

/** three example questions for Home */
export function AskExamples({ onAsk }: { onAsk: (q: string) => void }) {
  const t = useT();
  const qs = [t("ask.ex.lease"), t("ask.ex.brand"), t("ask.ex.area")];
  return (
    <section className="ask-examples" aria-labelledby="ask-ex-h">
      <h3 id="ask-ex-h" className="ask-examples-h">{t("ask.label")}</h3>
      <ul>
        {qs.map((q) => (
          <li key={q}>
            <button type="button" onClick={() => onAsk(q)}>
              <Icon name="search" size={14} />
              <span>{q}</span>
              <Icon name="chevron" size={12} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
