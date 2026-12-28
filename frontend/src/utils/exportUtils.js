export function formatNumber(val, maxFractionDigits = 4) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const num = Number(val);
  return Number.isInteger(num)
    ? num.toLocaleString()
    : num.toLocaleString(undefined, { maximumFractionDigits: maxFractionDigits });
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(blob, filename);
}

export function downloadCsv(rows, columns, filename) {
  if (!rows || rows.length === 0) return;
  const cols = columns && columns.length > 0 ? columns : Object.keys(rows[0]);
  const escape = (val) => {
    const s = val === null || val === undefined ? '' : String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const header = cols.map(escape).join(',');
  const body = rows.map((r) => cols.map((c) => escape(r[c])).join(',')).join('\n');
  const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, filename);
}

export function svgElementToPngDataUrl(svgEl) {
  return new Promise((resolve) => {
    if (!svgEl) {
      resolve(null);
      return;
    }
    try {
      const rect = svgEl.getBoundingClientRect();
      const width = Math.max(400, Math.round(rect.width || 640));
      const height = Math.max(240, Math.round(rect.height || 300));
      const clone = svgEl.cloneNode(true);
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(width));
      clone.setAttribute('height', String(height));

      const svgText = new XMLSerializer().serializeToString(clone);
      const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width * 2;
        canvas.height = height * 2;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(2, 2);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}

export async function exportChartPng(containerId, filename) {
  const el = document.getElementById(containerId);
  const svg = el ? el.querySelector('svg') : null;
  const dataUrl = await svgElementToPngDataUrl(svg);
  if (!dataUrl) return false;
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  downloadBlob(blob, filename);
  return true;
}

export function extractSectionLabel(text) {
  const secMatch = String(text || '').match(
    /\b(\d+\.\s+[A-Z][A-Z0-9\s/&-]{3,}?)(?=\s+[A-Z][a-z]|\s*$)/
  );
  return secMatch ? secMatch[1].trim() : 'Relevant Clause';
}

/**
 * Extracts structured evidence items (policy passages + key tool outputs)
 * with stable IDs so inline evidence tags can jump to & highlight them (EV1-EV3).
 */
export function buildEvidenceItems(trace = []) {
  const items = [];
  for (let tIdx = 0; tIdx < trace.length; tIdx += 1) {
    const step = trace[tIdx];
    const res = step.result || {};

    if (step.tool === 'search_policies' && Array.isArray(res.passages)) {
      res.passages.forEach((p, pIdx) => {
        const section = extractSectionLabel(p.text);
        const docShort = (p.source || 'Policy').replace(/\.(txt|pdf)$/i, '').replace(/_/g, ' ');
        const secNum = section.match(/^(\d+)\./)?.[1];
        items.push({
          id: `ev-policy-${tIdx}-${pIdx}`,
          kind: 'policy',
          tag: secNum ? `${docShort}, Sec. ${secNum}` : docShort,
          source: p.source || 'Policy Document',
          section,
          text: p.text || '',
          score: p.relevance_score,
          tool: 'search_policies',
          step: step.step,
        });
      });
    }

    if (step.tool === 'assess_default_risk' && res.default_risk_score !== undefined) {
      items.push({
        id: `ev-tool-${tIdx}`,
        kind: 'tool',
        tag: `${res.risk_category || 'Risk'} risk ${res.default_risk_score}`,
        source: 'assess_default_risk',
        section: `Applicant #${Number(res.sk_id_curr).toLocaleString()}`,
        text: `LightGBM default-risk score: ${res.default_risk_score} (${res.risk_category} category).`,
        score: null,
        tool: step.tool,
        step: step.step,
      });
    }

    if (step.tool === 'find_anomalies' && res.anomalies_found !== undefined) {
      const share = res.total_rows_checked
        ? ((res.anomalies_found / res.total_rows_checked) * 100).toFixed(2)
        : '0.00';
      items.push({
        id: `ev-tool-${tIdx}`,
        kind: 'tool',
        tag: `${Number(res.anomalies_found).toLocaleString()} anomalies (${share}%)`,
        source: 'find_anomalies',
        section: `Column: ${res.column || 'N/A'}`,
        text: `Flagged ${Number(res.anomalies_found).toLocaleString()} outliers out of ${Number(res.total_rows_checked || 0).toLocaleString()} rows checked (${share}% of portfolio).`,
        score: null,
        tool: step.tool,
        step: step.step,
      });
    }

    if (step.tool === 'segment_applicants' && res.segment_profiles) {
      const count = Object.keys(res.segment_profiles).length;
      items.push({
        id: `ev-tool-${tIdx}`,
        kind: 'tool',
        tag: `${count} applicant segments`,
        source: 'segment_applicants',
        section: 'K-Means clustering',
        text: `Segmented portfolio into ${count} behavioral groups using ${(res.columns_used || []).join(', ')}.`,
        score: null,
        tool: step.tool,
        step: step.step,
      });
    }

    if (step.tool === 'forecast_trend' && res.forecast) {
      const months = Object.keys(res.forecast).length;
      items.push({
        id: `ev-tool-${tIdx}`,
        kind: 'tool',
        tag: `${months}-mo forecast`,
        source: 'forecast_trend',
        section: 'ARIMA time-series forecast',
        text: `Forecasted application volume for ${months} future month(s) from historical application decisions.`,
        score: null,
        tool: step.tool,
        step: step.step,
      });
    }
  }
  return items;
}

export function extractDatasetsUsed(trace = []) {
  const used = new Set();
  for (const item of trace) {
    const args = item.args || item.arguments || {};
    if (args.table) used.add(args.table);
    if (typeof args.sql === 'string') {
      const matches = args.sql.match(/\b(?:FROM|JOIN)\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/gi) || [];
      for (const m of matches) {
        const name = m.replace(/^(?:FROM|JOIN)\s+"?/i, '').replace(/"$/, '');
        if (name && name.toLowerCase() !== 'sqlite_master') used.add(name);
      }
    }
    if (item.tool === 'search_policies' && Array.isArray(item.result?.passages)) {
      item.result.passages.forEach((p) => {
        if (p.source) used.add(p.source);
      });
    }
    if (item.tool === 'assess_default_risk') used.add('models/risk_model.txt');
  }
  return Array.from(used);
}
