const API_BASE = '/api';

async function fetchJson(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => fetchJson('/health'),
  examples: () => fetchJson('/examples'),
  overview: () => fetchJson('/overview'),
  risk: (skIdCurr) => fetchJson(`/risk/${encodeURIComponent(skIdCurr)}`),
  anomalies: (table, column, zThreshold) =>
    fetchJson(
      `/anomalies?table=${encodeURIComponent(table)}&column=${encodeURIComponent(column)}&z_threshold=${encodeURIComponent(zThreshold)}`
    ),
  segments: (columns, nClusters) =>
    fetchJson('/segments', {
      method: 'POST',
      body: JSON.stringify({ columns, n_clusters: nClusters }),
    }),
  forecast: (periodsAhead = 6) =>
    fetchJson(`/forecast?periods_ahead=${encodeURIComponent(periodsAhead)}`),
  searchPolicies: (query, topK = 5) =>
    fetchJson(
      `/policies/search?query=${encodeURIComponent(query)}&top_k=${encodeURIComponent(topK)}`
    ),
  logs: () => fetchJson('/logs'),
};

export async function streamAskQuestion(question, onEvent, signal) {
  const res = await fetch(`${API_BASE}/ask/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
    signal,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Stream request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n\n');
    buffer = lines.pop() || '';

    for (const chunk of lines) {
      const dataLine = chunk
        .split('\n')
        .find((line) => line.startsWith('data: '));
      if (!dataLine) continue;
      const jsonStr = dataLine.slice(6).trim();
      if (!jsonStr) continue;
      try {
        onEvent(JSON.parse(jsonStr));
      } catch {
        // Ignore malformed SSE fragments
      }
    }
  }
}
