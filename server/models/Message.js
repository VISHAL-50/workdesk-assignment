const { Model, DataTypes } = require("sequelize");
const sequelize = require("../config/db");
const { MESSAGE_STATUSES } = require("../lib/status");

class Message extends Model {
  // Shape returned by the API (hides the internal `seq` column).
  toResponse() {
    return {
      id: this.messageId,
      tenantId: this.tenantId,
      conversationId: this.conversationId,
      to: this.to,
      text: this.text,
      status: this.status,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      statusUpdatedAt: this.statusUpdatedAt,
      sentAt: this.sentAt,
      deliveredAt: this.deliveredAt,
      readAt: this.readAt,
      failedAt: this.failedAt,
    };
  }
}

Message.init(
  {
    // Internal insertion sequence: gives a stable chronological order and the pagination cursor.
    seq: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
    messageId: { type: DataTypes.STRING(40), allowNull: false, unique: true },
    tenantId: { type: DataTypes.STRING(64), allowNull: false },
    conversationId: { type: DataTypes.STRING(64), allowNull: false },
    to: { type: DataTypes.STRING(16), allowNull: false, field: "recipient" },
    text: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.ENUM(...MESSAGE_STATUSES), allowNull: false, defaultValue: "QUEUED" },
    statusUpdatedAt: { type: DataTypes.DATE(3) }, // occurredAt of the event that set the current status
    sentAt: { type: DataTypes.DATE(3) },
    deliveredAt: { type: DataTypes.DATE(3) },
    readAt: { type: DataTypes.DATE(3) },
    failedAt: { type: DataTypes.DATE(3) },
    createdAt: { type: DataTypes.DATE(3), allowNull: false },
    updatedAt: { type: DataTypes.DATE(3), allowNull: false },
  },
  {
    sequelize,
    modelName: "Message",
    tableName: "messages",
    indexes: [{ fields: ["tenantId", "conversationId", "seq"] }],
  }
);

module.exports = Message;
