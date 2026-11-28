/**
 * PRIME CRM - Common API Response Helpers
 */

export function successResponse(
  res,
  data = {},
  message = "Request successful",
  statusCode = 200
) {
  return res.status(statusCode).json({
    success: true,
    message,
    data
  });
}

export function errorResponse(
  res,
  message = "Something went wrong",
  statusCode = 500,
  code = "SERVER_ERROR"
) {
  return res.status(statusCode).json({
    success: false,
    message,
    code
  });
}

export function methodNotAllowed(res, allowedMethods = []) {
  if (allowedMethods.length > 0) {
    res.setHeader("Allow", allowedMethods.join(", "));
  }

  return errorResponse(
    res,
    "Method not allowed",
    405,
    "METHOD_NOT_ALLOWED"
  );
}

export function notFoundResponse(
  res,
  message = "Resource not found"
) {
  return errorResponse(
    res,
    message,
    404,
    "NOT_FOUND"
  );
}

export function validationError(
  res,
  message = "Invalid request data",
  details = []
) {
  return res.status(400).json({
    success: false,
    message,
    code: "VALIDATION_ERROR",
    details
  });
}
