async function request(method, path, body) {
  const headers = {};
  const options = { method, headers, credentials: 'same-origin' };

  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(path, options);

  if (response.status === 401) {
    window.dispatchEvent(new CustomEvent('gb:unauthorized'));
  }

  const type = response.headers.get('content-type') || '';

  if (!response.ok) {
    let message = `Permintaan gagal (${response.status}).`;
    if (type.includes('application/json')) {
      try {
        const payload = await response.json();
        if (payload.error) message = payload.error;
      } catch {
        /* abaikan */
      }
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  if (type.includes('application/json')) return response.json();
  return response;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  del: (path) => request('DELETE', path),
  form: (method, path, formData) => request(method, path, formData),
};
