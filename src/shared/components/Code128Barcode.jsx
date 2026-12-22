/**
 * Renders a real, scannable CODE128 barcode SVG (via `jsbarcode`) on top
 * with the human-readable barcode number directly underneath.
 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import JsBarcode from 'jsbarcode';

export default function Code128Barcode({
  value,
  height = 64,
  width = 2.0,
  showText = true,
  compact = false,
  align = 'center',
  className = '',
  zoomable = true
}) {
  const svgRef = useRef(null);
  const zoomSvgRef = useRef(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const text = String(value || '').trim();

  useEffect(() => {
    if (!svgRef.current || !text) return;
    try {
      const renderHeight = compact ? Math.max(height, 48) : Math.max(height, 64);
      const renderWidth = compact ? Math.max(width, 1.75) : Math.max(width, 2.1);
      JsBarcode(svgRef.current, text, {
        format: 'CODE128',
        displayValue: false,
        height: renderHeight,
        width: renderWidth,
        margin: compact ? 12 : 16,
        background: '#ffffff',
        lineColor: '#000000'
      });
    } catch (err) {
      console.warn('Code128Barcode render failed:', err);
    }
  }, [text, height, width, compact]);

  useEffect(() => {
    if (!zoomOpen || !zoomSvgRef.current || !text) return;
    try {
      JsBarcode(zoomSvgRef.current, text, {
        format: 'CODE128',
        displayValue: false,
        height: 120,
        width: 2.8,
        margin: 28,
        background: '#ffffff',
        lineColor: '#000000'
      });
    } catch (err) {
      console.warn('Code128Barcode zoom render failed:', err);
    }
  }, [zoomOpen, text]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        setZoomOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  if (!text) {
    return <div className="text-muted small">Chưa có mã</div>;
  }

  const alignClass =
    align === 'start'
      ? 'align-items-start text-start'
      : align === 'end'
        ? 'align-items-end text-end'
        : 'align-items-center text-center';

  return (
    <>
      <div
        className={`d-inline-flex flex-column ${alignClass} ${className}`}
        onClick={zoomable ? (e) => { e.stopPropagation(); setZoomOpen(true); } : undefined}
        title={zoomable ? 'Bấm để phóng to mã vạch dễ quét bằng máy' : undefined}
        style={zoomable ? { cursor: 'zoom-in' } : undefined}
      >
        <div
          className="bg-white rounded border"
          style={{
            padding: compact ? '4px 8px' : '6px 12px',
            borderColor: '#cbd5e1',
            lineHeight: 0,
            maxWidth: compact ? '320px' : '100%'
          }}
        >
          <svg
            ref={svgRef}
            style={{
              maxWidth: '100%',
              height: 'auto',
              display: 'block'
            }}
          />
        </div>
        {showText && (
          <span
            className="font-monospace fw-bold text-dark mt-1"
            style={{
              fontSize: compact ? '0.8rem' : '0.9rem',
              letterSpacing: '0.04em',
              lineHeight: 1.25,
              wordBreak: 'break-all'
            }}
          >
            {text}
          </span>
        )}
      </div>

      {zoomOpen && createPortal(
        <div
          onClick={() => setZoomOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              padding: '32px 40px',
              maxWidth: '95vw',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px'
            }}
          >
            <div style={{ fontSize: '0.9rem', color: '#475569', fontWeight: 600 }}>
              Đưa máy quét vào mã vạch bên dưới (bấm ra ngoài hoặc Esc để đóng)
            </div>
            <div style={{ background: '#ffffff', padding: '8px', overflowX: 'auto', maxWidth: '100%' }}>
              <svg ref={zoomSvgRef} style={{ display: 'block', shapeRendering: 'crispEdges' }} />
            </div>
            <div
              className="font-monospace fw-bold text-dark"
              style={{ fontSize: '1.25rem', letterSpacing: '0.08em' }}
            >
              {text}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
