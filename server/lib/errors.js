class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (details) =>
  new ApiError(400, "VALIDATION_ERROR", "Request validation failed", details);

const notFound = (code, message) => new ApiError(404, code, message);

module.exports = { ApiError, badRequest, notFound };
