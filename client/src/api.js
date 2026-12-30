export async function api(path, data) {
  const post = data !== undefined;
  let response;
  try {
    response = await fetch('/api/' + path, {
      method: post ? 'POST' : 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: post ? { 'Content-Type': 'application/json', 'X-Keyhaven-Request': '1' } : {},
      body: post ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('Cannot reach Keyhaven. Check the server and try again.');
  }
  if (response.status === 204) return;
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const retry = Number(response.headers.get('Retry-After'));
    const text = retry ? 'Too many attempts. Try again in ' + retry + ' seconds.' : json.message;
    const error = new Error(text || 'Something went wrong. Try again.');
    error.status = response.status;
    throw error;
  }
  return json;
}
