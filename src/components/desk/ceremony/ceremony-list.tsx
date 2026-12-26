import { ArrowLeft, Copy, Heart, Plus, Trash } from "iconoir-react";
import type { FormEvent } from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  createCeremony,
  deleteCeremony,
  useCeremonyList,
} from "../../../hooks/use-ceremony";
import type { CeremonyStyle, CeremonySummary } from "../../../lib/ceremony";
import {
  DEFAULT_PRINT_SETTINGS,
  STYLE_LABELS,
  TARGET_MINUTES_BY_STYLE,
  buildTemplateSections,
  coupleNames,
  formatCeremonyDate,
} from "../../../lib/ceremony";
import type { AuthHeader } from "../../../lib/desk-types";
import { TransitionLink } from "../../transition-link";

const STYLE_HINTS: Record<CeremonyStyle, string> = {
  custom: "Four basic sections to build from.",
  elopement: "About ten minutes. Welcome, vows, rings, done.",
  interfaith: "Room for two traditions, two readings, and a unity ritual.",
  modern: "Warm and personal, with their story and a reading.",
  traditional: "Classic repeat-after-me vows and a formal charge.",
};

const STYLES = Object.keys(STYLE_LABELS) as CeremonyStyle[];

export const CeremonyList = ({ authHeader }: { authHeader: AuthHeader }) => {
  const navigate = useNavigate();
  const { ceremonies, error, isLoading, setCeremonies } =
    useCeremonyList(authHeader);
  const [partnerOne, setPartnerOne] = useState("");
  const [partnerTwo, setPartnerTwo] = useState("");
  const [style, setStyle] = useState<CeremonyStyle>("modern");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy("create");
    setMessage(null);
    try {
      const names = [partnerOne, partnerTwo]
        .map((name) => name.trim())
        .filter(Boolean);
      const ceremony = await createCeremony(authHeader, {
        partnerOne: partnerOne.trim(),
        partnerTwo: partnerTwo.trim(),
        printSettings: DEFAULT_PRINT_SETTINGS,
        sections: buildTemplateSections(style),
        style,
        targetMinutes: TARGET_MINUTES_BY_STYLE[style],
        title:
          names.length > 0 ? `${names.join(" & ")} ceremony` : "New ceremony",
      });
      navigate(`/desk/ceremony/${ceremony.id}`);
    } catch (createError) {
      setMessage(
        createError instanceof Error ? createError.message : "Could not create."
      );
      setBusy(null);
    }
  };

  const duplicate = async (summary: CeremonySummary) => {
    setBusy(summary.id);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/desk-ceremony?id=${encodeURIComponent(summary.id)}`,
        { headers: authHeader ?? undefined }
      );
      const body = (await response.json()) as {
        ceremony?: Record<string, unknown>;
        error?: string;
      };
      if (!(response.ok && body.ceremony)) {
        throw new Error(body.error ?? "Could not copy this ceremony.");
      }
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = body.ceremony;
      const copy = await createCeremony(authHeader, {
        ...rest,
        status: "draft",
        title: `${summary.title} (copy)`,
      });
      navigate(`/desk/ceremony/${copy.id}`);
    } catch (copyError) {
      setMessage(
        copyError instanceof Error ? copyError.message : "Could not copy."
      );
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    setBusy(id);
    setMessage(null);
    try {
      await deleteCeremony(authHeader, id);
      setCeremonies((current) => current.filter((entry) => entry.id !== id));
    } catch (removeError) {
      setMessage(
        removeError instanceof Error ? removeError.message : "Could not delete."
      );
    } finally {
      setBusy(null);
      setPendingDelete(null);
    }
  };

  return (
    <div className="ceremony-shell">
      <header className="ceremony-hero">
        <TransitionLink className="ceremony-back" to="/desk">
          <ArrowLeft aria-hidden height={16} width={16} />
          Desk
        </TransitionLink>
        <span className="desk-eyebrow">
          <Heart aria-hidden height={18} width={18} />
          Ceremony builder
        </span>
        <h1>Write the ceremony. Print the script.</h1>
        <p>
          Start from a template, make every word your own, and print a
          large-type officiant script or a guest program.
        </p>
      </header>

      <form className="ceremony-card ceremony-new" onSubmit={create}>
        <h2>New ceremony</h2>
        <div className="ceremony-section__row">
          <label className="ceremony-field ceremony-field--grow">
            <span>Partner one</span>
            <input
              autoComplete="off"
              onChange={(event) => setPartnerOne(event.target.value)}
              value={partnerOne}
            />
          </label>
          <label className="ceremony-field ceremony-field--grow">
            <span>Partner two</span>
            <input
              autoComplete="off"
              onChange={(event) => setPartnerTwo(event.target.value)}
              value={partnerTwo}
            />
          </label>
        </div>
        <fieldset className="ceremony-styles">
          <legend>Start from</legend>
          {STYLES.map((option) => (
            <label
              className={`ceremony-style${style === option ? " is-selected" : ""}`}
              key={option}
            >
              <input
                checked={style === option}
                name="ceremony-style"
                onChange={() => setStyle(option)}
                type="radio"
                value={option}
              />
              <strong>{STYLE_LABELS[option]}</strong>
              <span>{STYLE_HINTS[option]}</span>
            </label>
          ))}
        </fieldset>
        <button
          className="ceremony-button is-primary"
          disabled={busy === "create"}
          type="submit"
        >
          <Plus aria-hidden height={16} width={16} />
          {busy === "create" ? "Creating…" : "Create ceremony"}
        </button>
      </form>

      {message || error ? (
        <p className="ceremony-message is-error" role="alert">
          {message ?? error}
        </p>
      ) : null}

      <section className="ceremony-card" aria-labelledby="ceremony-saved">
        <h2 id="ceremony-saved">Saved ceremonies</h2>
        {isLoading ? <p className="ceremony-message">Loading…</p> : null}
        {!isLoading && ceremonies.length === 0 ? (
          <p className="ceremony-message">
            No ceremonies yet. Create the first one above.
          </p>
        ) : null}
        <ul className="ceremony-saved">
          {ceremonies.map((summary) => (
            <li key={summary.id}>
              <TransitionLink
                className="ceremony-saved__link"
                to={`/desk/ceremony/${summary.id}`}
              >
                <strong>{coupleNames(summary) || summary.title}</strong>
                <span>
                  {[
                    formatCeremonyDate(summary.ceremonyDate) || "No date yet",
                    `${summary.sectionCount} sections`,
                    summary.status === "final" ? "Final" : "Draft",
                  ].join(" · ")}
                </span>
              </TransitionLink>
              {pendingDelete === summary.id ? (
                <div className="ceremony-saved__actions">
                  <span>Delete for good?</span>
                  <button
                    className="ceremony-button is-danger"
                    disabled={busy === summary.id}
                    onClick={() => remove(summary.id)}
                    type="button"
                  >
                    Delete
                  </button>
                  <button
                    className="ceremony-button"
                    onClick={() => setPendingDelete(null)}
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="ceremony-saved__actions">
                  <button
                    aria-label={`Copy ${summary.title}`}
                    className="ceremony-icon-button"
                    disabled={busy === summary.id}
                    onClick={() => duplicate(summary)}
                    type="button"
                  >
                    <Copy aria-hidden height={16} width={16} />
                  </button>
                  <button
                    aria-label={`Delete ${summary.title}`}
                    className="ceremony-icon-button is-danger"
                    onClick={() => setPendingDelete(summary.id)}
                    type="button"
                  >
                    <Trash aria-hidden height={16} width={16} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
