const express = require("express");
const { sequelize } = require("../models");

const router = express.Router();

// GET /health — reports DB reachability only; never returns connection details or errors.
router.get("/", async (req, res) => {
  let database = "up";
  try {
    await sequelize.authenticate();
  } catch {
    database = "down";
  }
  const ok = database === "up";
  res.status(ok ? 200 : 503).json({
    status: ok ? "ok" : "degraded",
    checks: { database },
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
