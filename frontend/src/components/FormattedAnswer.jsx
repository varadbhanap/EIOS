function renderInline(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function isSeparatorRow(line) {
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(line);
}

function parseTableRow(line) {
  return line
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

/**
 * Pure React markdown renderer (no dangerouslySetInnerHTML → inherently sanitized, CH2).
 */
export default function FormattedAnswer({ text }) {
  const cleanedText = String(text || '').replace(/\s*【[^】]+】/g, '');
  const lines = cleanedText.split(/\r?\n/);
  const blocks = [];
  let listItems = [];
  let listOrdered = false;
  let tableRows = [];

  function flushList() {
    if (listItems.length > 0) {
      blocks.push({ type: listOrdered ? 'ol' : 'ul', items: listItems });
      listItems = [];
    }
  }

  function flushTable() {
    if (tableRows.length > 0) {
      const filtered = tableRows.filter((r) => !isSeparatorRow(r));
      if (filtered.length > 0) {
        const parsed = filtered.map(parseTableRow);
        blocks.push({ type: 'table', headers: parsed[0], rows: parsed.slice(1) });
      }
      tableRows = [];
    }
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      flushTable();
      continue;
    }
    if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
      flushList();
      tableRows.push(trimmed);
      continue;
    }
    flushTable();
    if (/^[-*•]\s+/.test(trimmed)) {
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(trimmed.replace(/^[-*•]\s+/, ''));
      continue;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(trimmed.replace(/^\d+\.\s+/, ''));
      continue;
    }
    flushList();
    if (trimmed.startsWith('>')) {
      blocks.push({ type: 'quote', text: trimmed.replace(/^>\s*/, '') });
    } else if (/^#{1,4}\s+/.test(trimmed)) {
      blocks.push({ type: 'heading', text: trimmed.replace(/^#{1,4}\s+/, '') });
    } else {
      blocks.push({ type: 'para', text: trimmed });
    }
  }
  flushList();
  flushTable();

  return (
    <div className="answer-prose">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return <h4 key={idx}>{renderInline(block.text)}</h4>;
        }
        if (block.type === 'quote') {
          return (
            <blockquote
              key={idx}
              style={{
                margin: '8px 0',
                padding: '8px 12px',
                borderLeft: '3px solid var(--teal)',
                background: 'var(--teal-tint)',
                borderRadius: '0 6px 6px 0',
                color: 'var(--ink)',
              }}
            >
              {renderInline(block.text)}
            </blockquote>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx}>
              {block.items.map((item, liIdx) => (
                <li key={liIdx}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={idx}>
              {block.items.map((item, liIdx) => (
                <li key={liIdx}>{renderInline(item)}</li>
              ))}
            </ol>
          );
        }
        if (block.type === 'table') {
          return (
            <div key={idx} className="table-scroll" style={{ margin: '10px 0', maxHeight: 320 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    {block.headers.map((h, hIdx) => (
                      <th key={hIdx}>{renderInline(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      {r.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={/^[\d,.$%+-]+$/.test(cell.replace(/\s/g, '')) ? 'mono' : undefined}
                        >
                          {renderInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return <p key={idx}>{renderInline(block.text)}</p>;
      })}
    </div>
  );
}
