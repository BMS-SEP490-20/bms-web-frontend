import React from 'react';

export const MIN_STANDARD_PRICE = 10000;
export const MAX_STANDARD_PRICE = 10000000;

export function isPriceException(price) {
  const num = Number(price);
  if (!Number.isFinite(num)) return false;
  return num < MIN_STANDARD_PRICE || num > MAX_STANDARD_PRICE;
}

export default function PriceExceptionBadge({ price, className = '', style = {} }) {
  if (!isPriceException(price)) return null;

  return (
    <span
      className={`d-inline-block px-2 py-0.5 rounded-pill fw-semibold text-start ${className}`.trim()}
      style={{
        fontSize: '10.5px',
        backgroundColor: '#FEF3C7',
        color: '#92400E',
        border: '1px solid #F59E0B',
        whiteSpace: 'normal',
        lineHeight: 1.3,
        ...style,
      }}
    >
      ✍️ Admin đã tạo, xem, ký và chấp nhận mức giá
    </span>
  );
}
