const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

async function fetchJson(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function uploadWithProgress(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${path}`);
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        const err = new Error(data.detail || `Upload failed (${xhr.status})`);
        err.status = xhr.status;
        err.data = data;
        reject(err);
      }
    };
    xhr.onerror = () => {
      reject(new Error('Network error while uploading file. Check that the backend is running.'));
    };
    xhr.send(formData);
  });
}

export const api = {
  config: () => fetchJson('/config'),
  health: () => fetchJson('/health'),
  examples: () => fetchJson('/examples'),
  dashboard: (refresh = false) => fetchJson(`/dashboard${refresh ? '?refresh=true' : ''}`),
  datasets: () => fetchJson('/datasets'),
  tableSchema: (name) => fetchJson(`/datasets/${encodeURIComponent(name)}/schema`),
  documentUrl: (name) => `${API_BASE}/documents/${encodeURIComponent(name)}`,
  history: () => fetchJson('/history'),
  historyItem: (id) => fetchJson(`/history/${encodeURIComponent(id)}`),
  deleteHistory: (id) => fetchJson(`/history/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  cancelRun: (runId) =>
    fetchJson('/ask/cancel', {
      method: 'POST',
      body: JSON.stringify({ run_id: runId }),
    }),
  previewCsv: (file) => {
    const form = new FormData();
    form.append('file', file);
    return fetchJson('/upload/csv/preview', { method: 'POST', body: form });
  },
  uploadCsv: (file, tableName, { replace = false, onProgress } = {}) => {
    const form = new FormData();
    form.append('file', file);
    form.append('table_name', tableName);
    form.append('replace', String(replace));
    return uploadWithProgress('/upload/csv', form, onProgress);
  },
  uploadPdf: (file, { replace = false, onProgress } = {}) => {
    const form = new FormData();
    form.append('file', file);
    form.append('replace', String(replace));
    return uploadWithProgress('/upload/pdf', form, onProgress);
  },
  deleteDataset: (name) =>
    fetchJson(`/datasets/${encodeURIComponent(name)}`, { method: 'DELETE' }),
  downloadReportPdf: async (payload) => {
    const res = await fetch(`${API_BASE}/report/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Could not generate PDF report.');
    }
    return res.blob();
  },
  downloadSessionPdf: async (entries) => {
    const res = await fetch(`${API_BASE}/report/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Could not generate session PDF.');
    }
    return res.blob();
  },
};

export async function streamAskQuestion(question, runId, onEvent, signal) {
  const res = await fetch(`${API_BASE}/ask/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, run_id: runId }),
    signal,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const chunk of parts) {
      const dataLine = chunk.split('\n').find((line) => line.startsWith('data: '));
      if (!dataLine) continue;
      const raw = dataLine.slice(6).trim();
      if (!raw) continue;
      try {
        onEvent(JSON.parse(raw));
      } catch {
        // Ignore partial SSE chunks
      }
    }
  }
}
