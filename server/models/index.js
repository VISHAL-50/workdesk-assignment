// Loads every model and wires up the relations between them.
const sequelize = require("../config/db");
const Message = require("./Message");
const WebhookEvent = require("./WebhookEvent");

Message.hasMany(WebhookEvent, { foreignKey: "messageId", sourceKey: "messageId", as: "events" });
WebhookEvent.belongsTo(Message, { foreignKey: "messageId", targetKey: "messageId" });

module.exports = { sequelize, Message, WebhookEvent };
