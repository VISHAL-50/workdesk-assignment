// Message status lifecycle and the rules for applying provider events.
//
//   QUEUED -> SENT -> DELIVERED -> READ      (forward only; steps may be skipped)
//   QUEUED | SENT  -> FAILED                 (FAILED is terminal)
//
// Ordering is decided by status rank, not by occurredAt, because provider clocks and
// delivery order are unreliable. A message never moves backwards.

const MESSAGE_STATUSES = ["QUEUED", "SENT", "DELIVERED", "READ", "FAILED"];
const EVENT_STATUSES = ["SENT", "DELIVERED", "READ", "FAILED"];

const RANK = { QUEUED: 0, SENT: 1, DELIVERED: 2, READ: 3 };

const TIMESTAMP_FIELD = {
  SENT: "sentAt",
  DELIVERED: "deliveredAt",
  READ: "readAt",
  FAILED: "failedAt",
};

/**
 * Decide whether an incoming event status should change the message's current status.
 * Returns { apply: boolean, reason: string }.
 */
function decideTransition(current, incoming) {
  if (current === "FAILED") {
    return { apply: false, reason: "Message is already FAILED (terminal)" };
  }
  if (incoming === "FAILED") {
    if (RANK[current] >= RANK.DELIVERED) {
      return { apply: false, reason: `Cannot move from ${current} to FAILED` };
    }
    return { apply: true, reason: `${current} -> FAILED` };
  }
  if (RANK[incoming] > RANK[current]) {
    return { apply: true, reason: `${current} -> ${incoming}` };
  }
  return { apply: false, reason: `Stale event: ${incoming} does not advance ${current}` };
}

module.exports = { MESSAGE_STATUSES, EVENT_STATUSES, TIMESTAMP_FIELD, decideTransition };
