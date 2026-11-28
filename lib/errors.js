/**
 * PRIME CRM - Central Error Handler
 */

export class AppError extends Error {
  constructor(
    message,
    statusCode = 500,
    code = "SERVER_ERROR"
  ) {
    super(message);

    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;

    Error.captureStackTrace?.(this, this.constructor);
  }
}

export function handleApiError(res, error) {
  const isOperational = error instanceof AppError;

  const statusCode = isOperational
    ? error.statusCode
    : 500;

  const message = isOperational
    ? error.message
    : "Internal server error";

  const code = isOperational
    ? error.code
    : "SERVER_ERROR";

  // Log technical details on server only
  console.error("PRIME CRM API Error:", {
    name: error?.name,
    message: error?.message,
    stack: error?.stack
  });

  return res.status(statusCode).json({
    success: false,
    message,
    code
  });
}

export function notFoundError(message = "Resource not found") {
  return new AppError(message, 404, "NOT_FOUND");
}

export function unauthorizedError(
  message = "Please login first"
) {
  return new AppError(message, 401, "UNAUTHORIZED");
}

export function forbiddenError(
  message = "You do not have permission"
) {
  return new AppError(message, 403, "FORBIDDEN");
}

export function validationError(
  message = "Invalid request data"
) {
  return new AppError(message, 400, "VALIDATION_ERROR");
}
