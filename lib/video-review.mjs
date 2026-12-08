/** Attended video rehearsal: fixed scenes only, no camera, microphone or recording. */
export const VIDEO_SCENES = {
  clear: {
    title: "Clear fictional session",
    outcome: "passed",
    observations: [
      "The fictional person and specimen portrait match.",
      "All specimen document fields are readable.",
      "The scripted turn-and-blink sequence completes.",
      "The fictional customer confirms the demonstration consent.",
    ],
  },
  mismatch: {
    title: "Identity discrepancy",
    outcome: "needs_review",
    observations: [
      "The specimen portrait does not match the fictional person.",
      "All specimen document fields are readable.",
      "The scripted turn-and-blink sequence completes.",
      "The fictional customer confirms the demonstration consent.",
    ],
  },
  interrupted: {
    title: "Connection interrupted",
    outcome: "inconclusive",
    observations: [
      "Identity comparison could not finish.",
      "The specimen document frame is blurred.",
      "The scripted connection ends before the challenge completes.",
      "Demonstration consent was captured before the interruption.",
    ],
  },
};
export const VIDEO_CHECKLIST = [
  "Identity comparison inspected",
  "Document readability inspected",
  "Scripted liveness challenge inspected",
  "Demonstration consent inspected",
];
export const videoReady = (c) =>
  c.identityMethod !== "video" || c.videoSessions?.at(-1)?.status === "passed";
export function applyVideo(s, cmd, actor, h) {
  if (!cmd.type.startsWith("video.")) return false;
  const { c, is, ensure, text, uuid, at, event, assess } = h;
  is("admin", "reviewer");
  ensure(
    c?.identityMethod === "video" && !c.redactedAt,
    "Select a video demonstration case.",
  );
  ensure(
    c.reviewerId === actor.id,
    "Only the assigned analyst may operate this session.",
  );
  ensure(c.workflow === "video_pending", "A pending video step is required.");
  const reason = text(cmd.reason);
  c.videoSessions ||= [];
  const last = c.videoSessions.at(-1);
  if (cmd.type === "video.start") {
    ensure(
      !last || ["needs_review", "inconclusive"].includes(last.status),
      "Finish the current simulated session first.",
    );
    ensure(
      c.videoSessions.length < 8,
      "This case supports eight simulated video attempts.",
    );
    ensure(
      VIDEO_SCENES[cmd.scene],
      "Choose a supported fictional video scene.",
    );
    c.videoSessions.push({
      id: uuid(),
      scene: cmd.scene,
      status: "in_progress",
      startedAt: at,
      operator: structuredClone(actor),
      consentAt: c.videoConsentAt,
      reason,
      mode: "test",
      capture: "No camera, microphone or recording was used.",
    });
    event("video_session_started", c.id, {
      sessionId: c.videoSessions.at(-1).id,
      scene: cmd.scene,
      reason,
      simulated: true,
    });
  } else if (cmd.type === "video.cancel") {
    ensure(
      last?.status === "in_progress",
      "Only an in-progress scripted session can be interrupted.",
    );
    Object.assign(last, {
      status: "inconclusive",
      finishedAt: at,
      endedBy: structuredClone(actor),
      finishReason: reason,
    });
    const evidenceId = uuid();
    c.evidence.push({
      id: evidenceId,
      title: "Interrupted synthetic video session",
      kind: "video",
      source: "Clearcase scripted operator rehearsal",
      receivedAt: at,
      customerVisible: false,
      mode: "test",
      videoSessionId: last.id,
      result: "inconclusive",
      content:
        "The assigned analyst ended an incomplete scripted attempt. No identity result, camera capture or recording exists.",
    });
    event("video_session_interrupted", c.id, {
      sessionId: last.id,
      evidenceId,
      reason,
      simulated: true,
    });
    assess(c);
  } else if (cmd.type === "video.finish") {
    ensure(
      last?.status === "in_progress" && last.operator.id === actor.id,
      "Only the starting operator may finish this session.",
    );
    ensure(
      Array.isArray(cmd.inspected) &&
        cmd.inspected.length === 4 &&
        cmd.inspected.every((v) => v === true),
      "Inspect all four scripted observations before recording the result.",
    );
    const scene = VIDEO_SCENES[last.scene];
    Object.assign(last, {
      status: scene.outcome,
      finishedAt: at,
      observations: [...scene.observations],
      inspected: [...VIDEO_CHECKLIST],
      finishReason: reason,
    });
    const evidence = {
      id: uuid(),
      title: "Synthetic attended-video session report",
      kind: "video",
      source: "Clearcase scripted operator rehearsal",
      receivedAt: at,
      customerVisible: false,
      mode: "test",
      content: `${scene.title}. ${scene.observations.join(" ")} ${last.capture}`,
      videoSessionId: last.id,
      result: last.status,
      operator: structuredClone(actor),
    };
    c.evidence.push(evidence);
    c.manualRequired = true;
    c.reviewedBy = null;
    event("video_session_completed", c.id, {
      sessionId: last.id,
      outcome: last.status,
      evidenceId: evidence.id,
      reason,
      simulated: true,
    });
    assess(c);
  } else throw new Error("Unknown video action.");
  return true;
}
