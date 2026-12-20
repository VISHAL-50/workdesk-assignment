const crypto = require("crypto");
const express = require("express");
const { Op } = require("sequelize");
const { Message } = require("../models");
const { requireTenant } = require("../middleware/tenant");
const { validateCreateMessage } = require("../lib/validation");
const { ApiError, badRequest, notFound } = require("../lib/errors");

const router = express.Router();

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// POST /api/v1/messages
router.post("/messages", requireTenant, async (req, res) => {
  const errors = validateCreateMessage(req.body);
  if (errors.length) throw badRequest(errors);

  const { tenantId, conversationId, to, text } = req.body;
  if (tenantId !== req.tenantId) {
    throw new ApiError(403, "TENANT_MISMATCH", "tenantId in body does not match x-tenant-id");
  }

  const message = await Message.create({
    messageId: `msg_${crypto.randomUUID()}`,
    tenantId,
    conversationId,
    to,
    text,
    status: "QUEUED",
  });

  res.status(201).json({ data: message.toResponse() });
});

// GET /api/v1/messages/:messageId
router.get("/messages/:messageId", requireTenant, async (req, res) => {
  const message = await Message.findOne({
    where: { messageId: req.params.messageId, tenantId: req.tenantId },
  });
  // Another tenant's message is reported as not found so its existence is not leaked.
  if (!message) throw notFound("MESSAGE_NOT_FOUND", "Message not found");
  res.json({ data: message.toResponse() });
});

// GET /api/v1/conversations/:conversationId/messages?limit=20&cursor=...
router.get("/conversations/:conversationId/messages", requireTenant, async (req, res) => {
  let limit = DEFAULT_LIMIT;
  if (req.query.limit !== undefined) {
    limit = Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw badRequest([{ field: "limit", message: `limit must be an integer from 1 to ${MAX_LIMIT}` }]);
    }
  }

  let afterSeq = 0;
  if (req.query.cursor !== undefined) {
    afterSeq = decodeCursor(req.query.cursor);
    if (afterSeq === null) {
      throw badRequest([{ field: "cursor", message: "cursor is invalid" }]);
    }
  }

  const rows = await Message.findAll({
    where: {
      tenantId: req.tenantId,
      conversationId: req.params.conversationId,
      seq: { [Op.gt]: afterSeq },
    },
    order: [["seq", "ASC"]],
    limit: limit + 1, // fetch one extra to know whether another page exists
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  res.json({
    data: page.map((m) => m.toResponse()),
    pagination: {
      limit,
      hasMore,
      nextCursor: hasMore ? encodeCursor(page[page.length - 1].seq) : null,
    },
  });
});

// The cursor is an opaque base64url token wrapping the last row's insertion sequence.
function encodeCursor(seq) {
  return Buffer.from(String(seq)).toString("base64url");
}

function decodeCursor(cursor) {
  if (typeof cursor !== "string") return null;
  const value = Buffer.from(cursor, "base64url").toString("utf8");
  return /^\d{1,18}$/.test(value) ? Number(value) : null;
}

module.exports = router;
