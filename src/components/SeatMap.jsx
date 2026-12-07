import React from 'react';

export function formatSeatLabel(code) {
  const match = /^R(\d+)-C(\d+)$/.exec(code);
  if (!match) return code;
  return `صف ${match[1]} • مقعد ${match[2]}`;
}

export default function SeatMap({
  rows = 5,
  cols = 8,
  blockedSeats = [],
  seatsStatus = {},
  selectedSeats = [],
  onToggleSeat,
  readOnly = false
}) {
  const safeRows = Math.max(1, Math.min(20, Number(rows) || 5));
  const safeCols = Math.max(1, Math.min(24, Number(cols) || 8));

  const getSeatState = (code) => {
    if (blockedSeats.includes(code)) return 'blocked';
    if (seatsStatus[code] === 'paid') return 'paid';
    if (seatsStatus[code] === 'pending') return 'pending';
    if (selectedSeats.includes(code)) return 'selected';
    return 'available';
  };

  const handleClick = (code, state) => {
    if (readOnly || !onToggleSeat) return;
    if (state === 'paid' || state === 'pending' || state === 'blocked') return;
    onToggleSeat(code);
  };

  return (
    <div className="seat-map-wrapper">
      <div className="stage-banner">خشبة المسرح — STAGE</div>

      <div className="seat-grid-scroll">
        <div
          className="seat-grid"
          style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(44px, 1fr))` }}
        >
          {Array.from({ length: safeRows }, (_, rIdx) => {
            const rowNum = rIdx + 1;
            return Array.from({ length: safeCols }, (_, cIdx) => {
              const colNum = cIdx + 1;
              const code = `R${rowNum}-C${colNum}`;
              const state = getSeatState(code);
              const disabled =
                readOnly ||
                state === 'paid' ||
                state === 'pending' ||
                state === 'blocked';

              return (
                <button
                  key={code}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleClick(code, state)}
                  title={`${formatSeatLabel(code)} (${code})`}
                  className={`seat-btn seat-${state}`}
                >
                  {rowNum}-{colNum}
                </button>
              );
            });
          })}
        </div>
      </div>

      <div className="seat-legend">
        <span className="legend-item">
          <i className="legend-swatch seat-available" /> متاح (أخضر)
        </span>
        <span className="legend-item">
          <i className="legend-swatch seat-selected" /> مختار الآن
        </span>
        <span className="legend-item">
          <i className="legend-swatch seat-pending" /> محجوز بانتظار الدفع (موف)
        </span>
        <span className="legend-item">
          <i className="legend-swatch seat-paid" /> مؤكد الدفع (أحمر)
        </span>
      </div>
    </div>
  );
}