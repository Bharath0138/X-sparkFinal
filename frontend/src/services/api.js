const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
const normalizedApiUrl = configuredApiUrl?.replace(/\/+$/, '');
const API_BASE = normalizedApiUrl
  ? /\/api$/i.test(normalizedApiUrl) ? normalizedApiUrl : `${normalizedApiUrl}/api`
  : null;

async function request(path, options = {}) {
  if (!API_BASE) {
    throw new Error('Backend API URL is not configured. Set VITE_API_URL to your Railway service URL.');
  }

  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    const details = Array.isArray(data?.details) ? ` (${data.details.join('; ')})` : '';
    const err = new Error(`${data?.error || `Request failed (${response.status})`}${details}`);
    err.status = response.status;
    err.details = data?.details || null;
    throw err;
  }

  return data;
}

export const api = {
  getHealth: () => request('/health'),

  getMlStatus: () => request('/ml/status'),
  trainMlModel: (options = {}) =>
    request('/ml/train', { method: 'POST', body: JSON.stringify(options) }),
  predictTraffic: (payload) =>
    request('/ml/predict', { method: 'POST', body: JSON.stringify(payload) }),
  listMlPredictions: (limit = 10) => request(`/ml/predictions?limit=${limit}`),
};
