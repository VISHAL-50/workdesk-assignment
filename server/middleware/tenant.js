const { ApiError } = require("../lib/errors");

// Assumption: x-tenant-id stands in for the authenticated tenant (in production it would come
// from a verified token / API key, never from a client-controlled header).
function requireTenant(req, res, next) {
  const tenantId = req.get("x-tenant-id");
  if (!tenantId || !tenantId.trim()) {
    return next(new ApiError(401, "TENANT_REQUIRED", "x-tenant-id header is required"));
  }
  req.tenantId = tenantId.trim();
  next();
}

module.exports = { requireTenant };
