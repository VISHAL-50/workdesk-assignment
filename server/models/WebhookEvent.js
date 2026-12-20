const { Model, DataTypes } = require("sequelize");
const sequelize = require("../config/db");
const { EVENT_STATUSES } = require("../lib/status");

class WebhookEvent extends Model {}

WebhookEvent.init(
  {
    // Primary key on eventId is what makes the webhook idempotent.
    eventId: { type: DataTypes.STRING(100), primaryKey: true },
    messageId: { type: DataTypes.STRING(40), allowNull: false },
    status: { type: DataTypes.ENUM(...EVENT_STATUSES), allowNull: false },
    occurredAt: { type: DataTypes.DATE(3), allowNull: false },
    outcome: { type: DataTypes.ENUM("APPLIED", "IGNORED"), allowNull: false },
    reason: { type: DataTypes.STRING(255), allowNull: false },
    receivedAt: { type: DataTypes.DATE(3), allowNull: false },
  },
  {
    sequelize,
    modelName: "WebhookEvent",
    tableName: "webhook_events",
    createdAt: "receivedAt",
    updatedAt: false,
    indexes: [{ fields: ["messageId"] }],
  }
);

module.exports = WebhookEvent;
