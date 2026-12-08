"use client";
import { useEffect, useState } from "react";
import { VIDEO_CHECKLIST, VIDEO_SCENES } from "../../lib/video-review.mjs";
export default function VideoReview({ customer: c, actor, dispatch, busy }) {
  const [scene, setScene] = useState("clear"),
    [inspected, setInspected] = useState([false, false, false, false]),
    [reason, setReason] = useState("");
  const sessions = c.videoSessions || [],
    last = sessions.at(-1);
  useEffect(() => {
    setInspected([false, false, false, false]);
    setReason("");
  }, [last?.id, actor.id]);
  const canOperate =
    ["admin", "reviewer"].includes(actor.role) &&
    c.reviewerId === actor.id &&
    c.workflow === "video_pending";
  const act = (type) =>
    dispatch({ type, customerId: c.id, scene, inspected, reason });
  return (
    <section className="lc-card lc-stack">
      <div className="lc-section-head">
        <h2>Attended video rehearsal</h2>
        <span className="lc-pill">Scripted · no recording</span>
      </div>
      <p>
        No camera or microphone is accessed. An assigned analyst inspects fixed
        fictional observations, records a result, then hands the case to a
        separate approver.
      </p>
      {!c.reviewerId && (
        <p className="lc-callout">
          Save an analyst and a different approver in Case ownership first.
        </p>
      )}
      {c.workflow === "awaiting_customer" && (
        <p className="lc-callout">
          The fictional customer must submit and consent before an operator can
          start.
        </p>
      )}
      {last?.status === "in_progress" ? (
        <div className="lc-video-scene">
          <span className="lc-pill">
            SIMULATION · {VIDEO_SCENES[last.scene].title}
          </span>
          <div className="lc-video-specimen">
            <span aria-hidden="true">CC</span>
            <div>
              <strong>{c.name}</strong>
              <p>Fictional participant and specimen document</p>
              <small>Scripted observations replace a live video feed.</small>
            </div>
          </div>
          {VIDEO_SCENES[last.scene].observations.map((observation, i) => (
            <label className="lc-check" key={i}>
              <input
                type="checkbox"
                checked={inspected[i]}
                disabled={!canOperate || last.operator.id !== actor.id}
                onChange={(e) =>
                  setInspected(
                    inspected.map((v, n) => (n === i ? e.target.checked : v)),
                  )
                }
              />
              <span>
                <strong>{VIDEO_CHECKLIST[i]}</strong>
                <span className="lc-block">{observation}</span>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <label className="lc-field">
          Fictional session scenario
          <select
            value={scene}
            onChange={(e) => setScene(e.target.value)}
            disabled={!canOperate}
          >
            {Object.entries(VIDEO_SCENES).map(([id, s]) => (
              <option key={id} value={id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="lc-field">
        Operator rationale
        <textarea
          value={reason}
          maxLength={1500}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Explain what the scripted evidence shows…"
          aria-describedby="video-rationale-help video-action-help"
        />
        <small id="video-rationale-help">
          Use your own words; no special phrase is required. At least 10
          characters, excluding spaces at the beginning and end. Describe what
          you observed and why it supports your result. Do not enter real personal data.
          The rationale resets when an attempt starts or the acting person changes.
        </small>
        <small>
          Example for a clear result: “All four scripted observations are
          consistent with the fictional identity.” Adapt this to the evidence.
        </small>
      </label>
      <div id="video-action-help" role="status" className="lc-callout">
        {busy
          ? "Saving. Please wait."
          : !c.reviewerId
            ? "To continue: save an assigned analyst and a different approver in Case ownership above."
            : !["admin", "reviewer"].includes(actor.role) || c.reviewerId !== actor.id
              ? "To continue: use the assigned analyst’s account (or select that analyst in this browser demo)."
              : c.workflow !== "video_pending"
                ? last?.status === "passed"
                  ? "Video inspection is complete. Continue with Investigation below; another video attempt is not needed."
                  : "Video is not ready to start. Complete the customer submission and video consent first."
                : last?.status === "in_progress" && last.operator.id !== actor.id
                  ? "The analyst who started this attempt must record its result. If reassigned, enter a rationale and end the incomplete attempt before starting a new one."
                  : <>
                      Rationale: {reason.trim().length}/10 minimum characters.
                      {reason.trim().length < 10 && " Add a short explanation to enable the action."}
                      {last?.status === "in_progress" && ` Observations inspected: ${inspected.filter(Boolean).length}/4. Read and check all four before recording the result.`}
                      {reason.trim().length >= 10 && (last?.status !== "in_progress" || inspected.every(Boolean)) && " Ready to continue."}
                    </>}
      </div>
      <button
        className="lc-btn"
        disabled={
          busy ||
          !canOperate ||
          reason.trim().length < 10 ||
          (last?.status === "in_progress" &&
            (!inspected.every(Boolean) || last.operator.id !== actor.id))
        }
        onClick={() =>
          act(last?.status === "in_progress" ? "video.finish" : "video.start")
        }
      >
        {last?.status === "in_progress"
          ? "Record scripted result"
          : sessions.length
            ? "Start another scripted attempt"
            : "Start scripted session"}
      </button>
      {last?.status === "in_progress" && (
        <button
          className="lc-text-button"
          disabled={busy || !canOperate || reason.trim().length < 10}
          onClick={() => act("video.cancel")}
        >
          End incomplete scripted attempt
        </button>
      )}
      {sessions.length > 0 && (
        <div>
          <h3>Session history</h3>
          {[...sessions].reverse().map((s) => (
            <details className="lc-evidence" key={s.id}>
              <summary>
                <strong>
                  Attempt {sessions.indexOf(s) + 1} ·{" "}
                  {VIDEO_SCENES[s.scene].title}
                </strong>
                <span>{s.status.replaceAll("_", " ")}</span>
              </summary>
              <p>{s.finishReason || s.reason}</p>
              <p>
                {s.operator.label} ·{" "}
                {new Date(s.startedAt).toLocaleString("en")}
              </p>
              <ul>
                {s.observations?.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
              <small>{s.capture}</small>
            </details>
          ))}
        </div>
      )}
      {last?.status === "passed" && (
        <p className="lc-callout">
          Scripted video inspection passed. Complete the analyst investigation
          and independent approval below.
        </p>
      )}
    </section>
  );
}
