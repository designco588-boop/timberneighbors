// Lets the same server code run as a Netlify Function.
module.exports = (handler) => async (event) => {
  let body = {};
  try {
    const raw = event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body) : '';
    body = raw ? JSON.parse(raw) : {};
  } catch (e) {
    return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Bad JSON' }) };
  }
  const headers = {};
  Object.entries(event.headers || {}).forEach(([k, v]) => { headers[k.toLowerCase()] = v; });
  if (headers['x-nf-client-connection-ip']) headers['x-forwarded-for'] = headers['x-nf-client-connection-ip'];
  const req = { method: event.httpMethod, headers, body };
  return new Promise((resolve) => {
    let code = 200;
    const res = {
      status(c) { code = c; return res; },
      json(o) { resolve({ statusCode: code, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) }); return res; }
    };
    Promise.resolve(handler(req, res)).catch((e) => {
      console.error(e);
      resolve({ statusCode: 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Server error' }) });
    });
  });
};
