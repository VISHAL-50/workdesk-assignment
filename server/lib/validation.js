const { EVENT_STATUSES } = require("./status");

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/; // E.164
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

const LIMITS = {
  id: 64,
  eventId: 100,
  text: 4096,
};

function checkId(errors, body, field, max = LIMITS.id) {
  const v = body[field];
  if (typeof v !== "string" || v.trim() === "") {
    errors.push({ field, message: `${field} is required and must be a non-empty string` });
  } else if (v.length > max) {
    errors.push({ field, message: `${field} must be at most ${max} characters` });
  } else if (!ID_PATTERN.test(v)) {
    errors.push({ field, message: `${field} may only contain letters, digits, '_' and '-'` });
  }
}

function isObject(body) {
  return body && typeof body === "object" && !Array.isArray(body);
}

function validateCreateMessage(body) {
  if (!isObject(body)) return [{ field: "body", message: "Body must be a JSON object" }];
  const errors = [];
  checkId(errors, body, "tenantId");
  checkId(errors, body, "conversationId");

  if (typeof body.to !== "string" || !PHONE_PATTERN.test(body.to)) {
    errors.push({ field: "to", message: "to must be an E.164 phone number, e.g. +919876543210" });
  }

  if (typeof body.text !== "string" || body.text.trim() === "") {
    errors.push({ field: "text", message: "text is required and must be a non-empty string" });
  } else if (body.text.length > LIMITS.text) {
    errors.push({ field: "text", message: `text must be at most ${LIMITS.text} characters` });
  }
  return errors;
}

function validateWebhookEvent(body) {
  if (!isObject(body)) return [{ field: "body", message: "Body must be a JSON object" }];
  const errors = [];
  checkId(errors, body, "eventId", LIMITS.eventId);
  checkId(errors, body, "messageId");

  if (!EVENT_STATUSES.includes(body.status)) {
    errors.push({ field: "status", message: `status must be one of ${EVENT_STATUSES.join(", ")}` });
  }

  if (
    typeof body.occurredAt !== "string" ||
    !ISO_DATE_PATTERN.test(body.occurredAt) ||
    Number.isNaN(Date.parse(body.occurredAt))
  ) {
    errors.push({ field: "occurredAt", message: "occurredAt must be an ISO-8601 timestamp" });
  }
  return errors;
}

module.exports = { validateCreateMessage, validateWebhookEvent, LIMITS };
