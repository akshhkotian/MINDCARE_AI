import React, { useEffect, useMemo, useRef, useState } from 'react';

/**
 * Reusable interactive Chart.js card supporting true vector canvas zooming,
 * mouse-wheel cursor-anchored zoom, click-drag horizontal panning, quick range
 * presets, and a crisp fullscreen inspection modal.
 */
const ZoomableChartCard = ({
  title,
  ChartComponent,
  data,
  options,
  sessionsCount,
  isDark,
  ariaLabel,
}) => {
  const [zoom, setZoom] = useState(1);
  const [viewLimit, setViewLimit] = useState('all'); // 'all' | 25 | 10
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const scrollRef = useRef(null);
  const modalScrollRef = useRef(null);
  const dragStateRef = useRef({ active: false, startX: 0, scrollLeft: 0 });

  const MIN_ZOOM = 0.5;
  const MAX_ZOOM = 6.0;

  // Slice data cleanly when a quick preset (Last 10 / Last 25) is chosen
  const slicedData = useMemo(() => {
    if (viewLimit === 'all' || !data?.labels || data.labels.length <= viewLimit) {
      return data;
    }
    const start = data.labels.length - viewLimit;
    return {
      ...data,
      labels: data.labels.slice(start),
      datasets: data.datasets.map((ds) => ({
        ...ds,
        data: Array.isArray(ds.data) ? ds.data.slice(start) : ds.data,
      })),
    };
  }, [data, viewLimit]);

  const activeCount = slicedData?.labels?.length || 0;

  // Compute crisp canvas width & height from zoom level so Chart.js re-renders sharp vectors
  const baseSlotWidth = 56;
  const computedWidth = useMemo(() => {
    if (activeCount <= 7 && zoom <= 1) return '100%';
    const px = Math.round(activeCount * baseSlotWidth * zoom);
    return `${Math.max(px, 320)}px`;
  }, [activeCount, zoom]);

  const cardHeightPx = Math.round(330 + Math.max(0, zoom - 1) * 32);
  const modalHeightPx = isExpanded ? Math.max(420, Math.round(window.innerHeight * 0.65)) : cardHeightPx;

  const activeScrollRef = isExpanded ? modalScrollRef : scrollRef;

  // Scroll to latest sessions on initial data load or viewPreset change
  useEffect(() => {
    const el = activeScrollRef.current;
    if (el && activeCount > 7) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [activeCount, viewLimit, isExpanded]);

  const applyZoom = (nextZoom, anchorRatio = 0.5) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoom.toFixed(2))));
    const el = activeScrollRef.current;
    if (!el) {
      setZoom(clamped);
      return;
    }
    const prevScrollWidth = el.scrollWidth || el.clientWidth;
    const targetContentX = el.scrollLeft + el.clientWidth * anchorRatio;
    const ratio = prevScrollWidth > 0 ? targetContentX / prevScrollWidth : 0.5;

    setZoom(clamped);
    requestAnimationFrame(() => {
      if (activeScrollRef.current) {
        const newWidth = activeScrollRef.current.scrollWidth;
        activeScrollRef.current.scrollLeft = Math.max(
          0,
          ratio * newWidth - activeScrollRef.current.clientWidth * anchorRatio
        );
      }
    });
  };

  // Attach non-passive wheel zoom listener so wheel zooms chart smoothly without page jump
  useEffect(() => {
    const el = activeScrollRef.current;
    if (!el) return undefined;

    const handleWheel = (e) => {
      // Allow vertical page scroll unless Ctrl/Shift is held OR user scrolls directly inside chart
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const anchorRatio = rect.width > 0 ? Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) : 0.5;
      const step = e.deltaY < 0 ? 0.25 : -0.25;
      setZoom((prev) => {
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((prev + step).toFixed(2))));
        const prevWidth = el.scrollWidth || el.clientWidth;
        const targetX = el.scrollLeft + el.clientWidth * anchorRatio;
        const posRatio = prevWidth > 0 ? targetX / prevWidth : 0.5;
        requestAnimationFrame(() => {
          if (activeScrollRef.current) {
            const newW = activeScrollRef.current.scrollWidth;
            activeScrollRef.current.scrollLeft = Math.max(
              0,
              posRatio * newW - activeScrollRef.current.clientWidth * anchorRatio
            );
          }
        });
        return next;
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [isExpanded, activeCount]);

  // Drag-to-pan handlers
  const handleMouseDown = (e) => {
    const el = activeScrollRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e) => {
    if (!dragStateRef.current.active) return;
    const el = activeScrollRef.current;
    if (!el) return;
    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    const walk = x - dragStateRef.current.startX;
    el.scrollLeft = dragStateRef.current.scrollLeft - walk;
  };

  const stopDragging = () => {
    dragStateRef.current.active = false;
    setIsDragging(false);
  };

  // Close fullscreen modal on Escape
  useEffect(() => {
    if (!isExpanded) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isExpanded]);

  // High-DPI Chart.js options so zoomed chart re-renders razor-sharp vectors
  const crispOptions = useMemo(() => {
    const dpr = typeof window !== 'undefined' ? Math.max(window.devicePixelRatio || 1, 2) : 2;
    return {
      ...options,
      responsive: true,
      maintainAspectRatio: false,
      devicePixelRatio: dpr,
      animation: { duration: 140 },
      scales: {
        ...(options?.scales || {}),
        x: {
          ...(options?.scales?.x || {}),
          ticks: {
            ...(options?.scales?.x?.ticks || {}),
            autoSkip: zoom < 0.85,
            maxRotation: zoom >= 1.25 ? 0 : 35,
            font: {
              ...(options?.scales?.x?.ticks?.font || {}),
              size: zoom >= 1.5 ? 12 : 11,
            },
          },
        },
        y: {
          ...(options?.scales?.y || {}),
          ticks: {
            ...(options?.scales?.y?.ticks || {}),
            font: {
              ...(options?.scales?.y?.ticks?.font || {}),
              size: zoom >= 1.5 ? 12 : 11,
            },
          },
        },
      },
    };
  }, [options, zoom]);

  const renderToolbar = (inModal = false) => (
    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
      <div className="d-flex align-items-center gap-2 flex-wrap">
        <h4 className="fw-bold mb-0 text-dark">{title}</h4>
        <span className="badge bg-rose-light text-rose border border-rose rounded-pill px-2 py-1 small">
          {activeCount} / {sessionsCount} sessions
        </span>
      </div>

      <div className="d-flex align-items-center gap-1 flex-wrap">
        {/* Range presets */}
        <div className="btn-group btn-group-sm me-1" role="group" aria-label="Session range filter">
          {[
            { key: 10, label: 'Last 10' },
            { key: 25, label: 'Last 25' },
            { key: 'all', label: 'All' },
          ].map((preset) => (
            <button
              key={String(preset.key)}
              type="button"
              className={`btn btn-sm ${
                viewLimit === preset.key
                  ? 'btn-secondary'
                  : isDark
                  ? 'btn-outline-light'
                  : 'btn-outline-secondary'
              }`}
              onClick={() => setViewLimit(preset.key)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Zoom controls */}
        <button
          type="button"
          className={`btn btn-sm ${isDark ? 'btn-outline-light' : 'btn-outline-secondary'}`}
          onClick={() => applyZoom(zoom - 0.5)}
          disabled={zoom <= MIN_ZOOM}
          title="Zoom Out"
          aria-label="Zoom out chart"
        >
          <i className="bi bi-zoom-out"></i>
        </button>

        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.25}
          value={zoom}
          onChange={(e) => applyZoom(parseFloat(e.target.value))}
          style={{ width: inModal ? '110px' : '72px', accentColor: '#D4A5A5', cursor: 'pointer' }}
          aria-label="Chart zoom slider"
          title={`Zoom: ${Math.round(zoom * 100)}%`}
        />

        <span className="small fw-semibold text-secondary px-1" style={{ minWidth: '44px', textAlign: 'center' }}>
          {Math.round(zoom * 100)}%
        </span>

        <button
          type="button"
          className={`btn btn-sm ${isDark ? 'btn-outline-light' : 'btn-outline-secondary'}`}
          onClick={() => applyZoom(zoom + 0.5)}
          disabled={zoom >= MAX_ZOOM}
          title="Zoom In"
          aria-label="Zoom in chart"
        >
          <i className="bi bi-zoom-in"></i>
        </button>

        <button
          type="button"
          className={`btn btn-sm ${isDark ? 'btn-outline-light' : 'btn-outline-secondary'}`}
          onClick={() => {
            setViewLimit('all');
            applyZoom(1);
          }}
          title="Reset Zoom"
          aria-label="Reset zoom"
        >
          Reset
        </button>

        <button
          type="button"
          className={`btn btn-sm ${isDark ? 'btn-outline-light' : 'btn-outline-secondary'}`}
          onClick={() => setIsExpanded(!inModal)}
          title={inModal ? 'Close Fullscreen' : 'Expand Chart'}
          aria-label={inModal ? 'Close fullscreen chart' : 'Expand chart'}
        >
          <i className={`bi ${inModal ? 'bi-fullscreen-exit' : 'bi-arrows-fullscreen'}`}></i>
        </button>
      </div>
    </div>
  );

  const renderScrollCanvas = (refObj, heightPx) => (
    <>
      <div
        ref={refObj}
        className="chart-horizontal-scroll-wrapper"
        tabIndex={0}
        role="region"
        aria-label={ariaLabel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDragging}
        onMouseLeave={stopDragging}
        style={{
          cursor: isDragging ? 'grabbing' : 'grab',
          userSelect: 'none',
        }}
      >
        <div
          style={{
            width: computedWidth,
            minWidth: '100%',
            height: `${heightPx}px`,
            position: 'relative',
          }}
        >
          <ChartComponent data={slicedData} options={crispOptions} />
        </div>
      </div>
      <div className="d-flex justify-content-between align-items-center mt-2 text-secondary small flex-wrap gap-1">
        <span>
          <i className="bi bi-mouse me-1"></i>Scroll wheel inside chart to zoom &bull; Drag to pan
        </span>
        {zoom > 1 && <span className="text-rose fw-semibold">Crisp vector zoom active ({Math.round(zoom * 100)}%)</span>}
      </div>
    </>
  );

  return (
    <>
      <div className="card border-0 shadow-sm rounded-4 p-4 bg-white h-100">
        {renderToolbar(false)}
        {renderScrollCanvas(scrollRef, cardHeightPx)}
      </div>

      {/* Fullscreen Crisp Inspection Modal */}
      {isExpanded && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
          style={{
            backgroundColor: 'rgba(20, 16, 16, 0.72)',
            zIndex: 1060,
            backdropFilter: 'blur(3px)',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsExpanded(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label={`${title} expanded view`}
        >
          <div
            className="card border-0 shadow-lg rounded-4 p-4 bg-white w-100"
            style={{ maxWidth: '1280px', maxHeight: '92vh', overflowY: 'auto' }}
          >
            {renderToolbar(true)}
            {renderScrollCanvas(modalScrollRef, modalHeightPx)}
          </div>
        </div>
      )}
    </>
  );
};

export default ZoomableChartCard;
