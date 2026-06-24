/**
 * Helper to handle OPTIONS preflight requests in API routes.
 * Returns true if the request was an OPTIONS request (and handled), false otherwise.
 */
export function handlePreflight(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization');
    res.status(200).end();
    return true;
  }
  return false;
}

/**
 * Sends a standard success JSON response.
 */
export function respondSuccess(res, data = null, message = 'Success') {
  const response = { status: 'success', message };
  if (data !== null) {
    response.data = data;
  }
  return res.status(200).json(response);
}

/**
 * Sends a standard error JSON response with the appropriate HTTP status code.
 */
export function respondError(res, message, code = 400) {
  return res.status(code).json({ status: 'error', message });
}
