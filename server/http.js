export class HttpError extends Error {
  constructor(status, message, retryAfter) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
export function body(req, schema) {
  const result = schema.safeParse(req.body);
  if (!result.success) throw new HttpError(400, 'Check your input and try again.');
  return result.data;
}

export function protectWrites(origin) {
  return function (req, res, next) {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method)) {
      if (
        req.method !== 'POST' ||
        req.get('Origin') !== origin ||
        req.get('X-Keyhaven-Request') !== '1' ||
        (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site') !== 'same-origin')
      ) {
        return next(new HttpError(403, 'Open the app at its configured address and try again.'));
      }
      if (!req.is('application/json')) return next(new HttpError(415, 'JSON requests only.'));
    }
    next();
  };
}

export function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    return res.status(err.status).json({ message: err.message });
  }
  if (err.type === 'entity.too.large')
    return res.status(413).json({ message: 'Request too large.' });
  if (err.status >= 400 && err.status < 500)
    return res.status(400).json({ message: 'Invalid request.' });
  console.error('Request error', err.name, err.code ?? ''); // no body, headers, URL, or stack
  return res.status(503).json({ message: 'Service unavailable. Please try again later.' });
}
