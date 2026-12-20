const express = require("express");
const { ApiError } = require("./lib/errors");

const app = express();

app.use(express.json({ limit: "16kb" }));

app.use("/health", require("./routes/health"));
app.use("/api/v1/webhooks", require("./routes/webhooks"));
app.use("/api/v1", require("./routes/messages"));

app.use((req, res, next) => {
  next(new ApiError(404, "ROUTE_NOT_FOUND", `No route for ${req.method} ${req.path}`));
});

// Every error leaves the API in the same shape: { error: { code, message, details? } }
app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
    });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "INVALID_JSON", message: "Body is not valid JSON" } });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Body exceeds 16kb" } });
  }
  console.error(err);
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
});

module.exports = app;
