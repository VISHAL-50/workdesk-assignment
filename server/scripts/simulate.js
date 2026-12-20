// Simulates a provider sending webhooks against a running server.
//   npm run simulate        (server must be running)
const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
const TENANT = "tenant-a";

async function call(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body && JSON.stringify(body),
  });
  const json = await res.json();
  return { status: res.status, json };
}

function show(label, { status, json }) {
  console.log(`\n### ${label} -> ${status}`);
  console.log(JSON.stringify(json, null, 2));
}

async function main() {
  const run = Date.now();
  const created = await call(
    "POST",
    "/api/v1/messages",
    { tenantId: TENANT, conversationId: "conv-100", to: "+919876543210", text: "Your order has shipped" },
    { "x-tenant-id": TENANT }
  );
  show("Create message", created);
  const messageId = created.json.data.id;

  const event = (n, status, occurredAt) => ({ eventId: `evt-${run}-${n}`, messageId, status, occurredAt });
  const webhook = (body) => call("POST", "/api/v1/webhooks/provider", body);

  show("SENT", await webhook(event(1, "SENT", "2026-10-16T08:29:00.000Z")));
  show("READ arrives before DELIVERED", await webhook(event(3, "READ", "2026-10-16T08:31:00.000Z")));
  show("Late DELIVERED (ignored, timestamp backfilled)", await webhook(event(2, "DELIVERED", "2026-10-16T08:30:00.000Z")));
  show("Retry of READ (duplicate)", await webhook(event(3, "READ", "2026-10-16T08:31:00.000Z")));
  show("Same eventId, different payload", await webhook(event(3, "SENT", "2026-10-16T08:31:00.000Z")));
  show("Unknown messageId", await webhook({ ...event(4, "SENT", "2026-10-16T08:29:00.000Z"), messageId: "msg_unknown" }));
  show("Invalid payload", await webhook({ eventId: "", status: "DONE" }));

  show("Get message", await call("GET", `/api/v1/messages/${messageId}`, null, { "x-tenant-id": TENANT }));
  show("Other tenant cannot see it", await call("GET", `/api/v1/messages/${messageId}`, null, { "x-tenant-id": "tenant-b" }));
  show("Conversation page", await call("GET", "/api/v1/conversations/conv-100/messages?limit=2", null, { "x-tenant-id": TENANT }));
  show("Health", await call("GET", "/health"));
}

main().catch((err) => {
  console.error("Simulation failed:", err.message, "- is the server running?");
  process.exit(1);
});
