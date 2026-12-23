export const sendControllerError = (res, error, fallback = "Request failed") => {
  const status = error?.code === 11000 ? 409
    : ["ValidationError", "CastError"].includes(error?.name) ? 400
      : 500;
  if (status === 500) console.error(`${fallback}: ${error?.message || "unknown error"}`);
  const message = status === 500 && process.env.NODE_ENV === "production"
    ? fallback
    : error?.message || fallback;
  return res.status(status).json({ success: false, message });
};

export const parsePagination = (page, limit, defaultLimit = 10, maxLimit = 100) => {
  const parsedPage = Number.parseInt(page, 10);
  const parsedLimit = Number.parseInt(limit, 10);
  return {
    page: Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1,
    limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, maxLimit) : defaultLimit,
  };
};

export const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
