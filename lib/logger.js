const LOG_LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

const isProduction = process.env.NODE_ENV === "production";

const currentLevel =
  process.env.LOG_LEVEL ||
  (isProduction ? "info" : "debug");

const minimumLevel = LOG_LEVELS[currentLevel] ?? LOG_LEVELS.info;

const sensitiveKeyPattern =
  /password|token|secret|authorization|cookie|api.?key|mongodb.?uri/i;

function redact(value, key = "") {
  if (sensitiveKeyPattern.test(key)) {
    return "[REDACTED]";
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      ...(isProduction ? {} : { stack: value.stack })
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item));
  }

  if (value && typeof value === "object") {
    const result = {};

    for (const [childKey, childValue] of Object.entries(value)) {
      result[childKey] = redact(childValue, childKey);
    }

    return result;
  }

  return value;
}

function writeLog(level, message, meta = {}) {
  if (LOG_LEVELS[level] < minimumLevel) {
    return;
  }

  const entry = {
    timestamp: new Date().toISOString(),
    app: "PRIME CRM",
    level,
    message: String(message),
    ...(meta && typeof meta === "object" ? meta : { meta })
  };

  const safeEntry = redact(entry);
  const output = JSON.stringify(safeEntry);

  if (level === "error") {
    console.error(output);
  } else if (level === "warn") {
    console.warn(output);
  } else {
    console.log(output);
  }
}

export const logger = {
  debug(message, meta = {}) {
    writeLog("debug", message, meta);
  },

  info(message, meta = {}) {
    writeLog("info", message, meta);
  },

  warn(message, meta = {}) {
    writeLog("warn", message, meta);
  },

  error(message, error, meta = {}) {
    writeLog("error", message, {
      ...meta,
      ...(error instanceof Error ? { error } : {}),
      ...(error && !(error instanceof Error)
        ? { errorDetails: error }
        : {})
    });
  }
};

export default logger;
