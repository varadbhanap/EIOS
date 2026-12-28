import { useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Download, Maximize2 } from 'lucide-react';
import { downloadCsv, formatNumber } from '../utils/exportUtils';

const VIRTUAL_THRESHOLD = 500;
const ROW_HEIGHT = 34;
const VIEWPORT_HEIGHT = 340;
const OVERSCAN = 8;

function isNumericCol(rows, col) {
  return rows.some((r) => typeof r?.[col] === 'number');
}

function isMonoCol(col, rows) {
  return (
    isNumericCol(rows, col) ||
    /id|count|score|rate|total|amt|days|pct|size|z_score|mean|std/i.test(col)
  );
}

export default function DataTable({
  rows = [],
  columns,
  filename = 'eios_table.csv',
  emptyText = 'No rows returned.',
  onExpand,
  maxHeight = 360,
}) {
  const [sortCol, setSortCol] = useState(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [scrollTop, setScrollTop] = useState(0);
  const scrollerRef = useRef(null);

  const cols = useMemo(() => {
    if (columns && columns.length > 0) return columns;
    return rows.length > 0 ? Object.keys(rows[0]) : [];
  }, [columns, rows]);

  const sortedRows = useMemo(() => {
    if (!sortCol) return rows;
    return [...rows].sort((a, b) => {
      const av = a?.[sortCol];
      const bv = b?.[sortCol];
      if (av === bv) return 0;
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortAsc ? av - bv : bv - av;
      }
      return sortAsc
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [rows, sortCol, sortAsc]);

  if (!rows || rows.length === 0) {
    return (
      <div style={{ color: 'var(--slate)', fontSize: 13, padding: '8px 2px' }}>
        {emptyText}
      </div>
    );
  }

  const useVirtual = sortedRows.length > VIRTUAL_THRESHOLD;
  const totalHeight = sortedRows.length * ROW_HEIGHT;
  const startIdx = useVirtual
    ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
    : 0;
  const endIdx = useVirtual
    ? Math.min(
        sortedRows.length,
        Math.ceil((scrollTop + VIEWPORT_HEIGHT) / ROW_HEIGHT) + OVERSCAN
      )
    : sortedRows.length;
  const visibleRows = sortedRows.slice(startIdx, endIdx);
  const padTop = useVirtual ? startIdx * ROW_HEIGHT : 0;
  const padBottom = useVirtual ? Math.max(0, totalHeight - endIdx * ROW_HEIGHT) : 0;

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          marginBottom: 8,
          flexWrap: 'wrap',
        }}
      >
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--slate)' }}>
          {sortedRows.length.toLocaleString()} row{sortedRows.length === 1 ? '' : 's'}
          {useVirtual ? ' · virtual scrolling active' : ''}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          {onExpand && (
            <button type="button" className="btn btn-xs" onClick={onExpand}>
              <Maximize2 size={12} /> Expand
            </button>
          )}
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => downloadCsv(sortedRows, cols, filename)}
          >
            <Download size={12} /> Download CSV
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="table-scroll"
        style={{ maxHeight }}
        onScroll={(e) => {
          if (useVirtual) setScrollTop(e.currentTarget.scrollTop);
        }}
      >
        <table className="data-table">
          <thead>
            <tr>
              {cols.map((col) => (
                <th key={col}>
                  <button
                    type="button"
                    aria-label={`Sort by ${col}`}
                    onClick={() => {
                      if (sortCol === col) {
                        setSortAsc(!sortAsc);
                      } else {
                        setSortCol(col);
                        setSortAsc(true);
                      }
                    }}
                  >
                    {col}
                    <ArrowUpDown size={11} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {padTop > 0 && (
              <tr style={{ height: padTop }}>
                <td colSpan={cols.length} style={{ padding: 0, border: 'none' }} />
              </tr>
            )}
            {visibleRows.map((row, localIdx) => (
              <tr key={startIdx + localIdx} style={useVirtual ? { height: ROW_HEIGHT } : undefined}>
                {cols.map((col) => {
                  const val = row?.[col];
                  const mono = isMonoCol(col, rows);
                  return (
                    <td key={col} className={mono ? 'mono' : undefined}>
                      {val === null || val === undefined
                        ? '—'
                        : typeof val === 'number'
                          ? formatNumber(val)
                          : String(val)}
                    </td>
                  );
                })}
              </tr>
            ))}
            {padBottom > 0 && (
              <tr style={{ height: padBottom }}>
                <td colSpan={cols.length} style={{ padding: 0, border: 'none' }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
