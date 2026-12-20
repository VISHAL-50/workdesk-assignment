const express = require("express");
const { UniqueConstraintError } = require("sequelize");
const { sequelize, Message, WebhookEvent } = require("../models");
const { validateWebhookEvent } = require("../lib/validation");
const { decideTransition, TIMESTAMP_FIELD } = require("../lib/status");
const { ApiError, badRequest, notFound } = require("../lib/errors");

const router = express.Router();

// POST /api/v1/webhooks/provider
router.post("/provider", async (req, res) => {
  const errors = validateWebhookEvent(req.body);
  if (errors.length) throw badRequest(errors);

  const input = {
    eventId: req.body.eventId,
    messageId: req.body.messageId,
    status: req.body.status,
    occurredAt: new Date(req.body.occurredAt),
  };

  try {
    // The event record and the message update are committed together before we respond.
    const result = await sequelize.transaction(async (t) => {
      const existing = await WebhookEvent.findByPk(input.eventId, { transaction: t });
      if (existing) return { duplicate: true, event: existing };

      // Row lock serialises concurrent events for the same message.
      const message = await Message.findOne({
        where: { messageId: input.messageId },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!message) throw notFound("MESSAGE_NOT_FOUND", `Unknown messageId: ${input.messageId}`);

      const decision = decideTransition(message.status, input.status);
      const field = TIMESTAMP_FIELD[input.status];

      if (decision.apply) {
        message.status = input.status;
        message.statusUpdatedAt = input.occurredAt;
        message[field] = input.occurredAt;
      } else if (input.status !== "FAILED" && message.status !== "FAILED" && !message[field]) {
        // A late event that arrived out of order: keep the status, but record when it happened.
        message[field] = input.occurredAt;
      }

      // Inserting the event first: a concurrent duplicate fails here on the primary key.
      const event = await WebhookEvent.create(
        { ...input, outcome: decision.apply ? "APPLIED" : "IGNORED", reason: decision.reason },
        { transaction: t }
      );
      if (message.changed()) await message.save({ transaction: t });

      return { duplicate: false, event, messageStatus: message.status };
    });

    return sendResult(res, input, result);
  } catch (err) {
    // Lost a race with an identical eventId being processed concurrently.
    if (err instanceof UniqueConstraintError) {
      const event = await WebhookEvent.findByPk(input.eventId);
      if (event) return sendResult(res, input, { duplicate: true, event });
    }
    throw err;
  }
});

async function sendResult(res, input, { duplicate, event, messageStatus }) {
  if (duplicate && !samePayload(event, input)) {
    throw new ApiError(
      409,
      "EVENT_ID_CONFLICT",
      "eventId was already received with a different payload"
    );
  }
  if (!messageStatus) {
    const message = await Message.findOne({ where: { messageId: event.messageId } });
    messageStatus = message ? message.status : null;
  }
  res.status(200).json({
    data: {
      eventId: event.eventId,
      messageId: event.messageId,
      duplicate,
      outcome: event.outcome,
      reason: event.reason,
      messageStatus,
    },
  });
}

function samePayload(event, input) {
  return (
    event.messageId === input.messageId &&
    event.status === input.status &&
    new Date(event.occurredAt).getTime() === input.occurredAt.getTime()
  );
}

module.exports = router;
