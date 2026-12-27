import { useEffect, useRef, useState } from 'react';
import {
  normalizedToCanvasPixels,
  type HeatmapPoint,
  type MapMetadata,
} from '@valtracker/shared';

export type HeatmapLayerMode = 'both' | 'kills' | 'deaths';

interface MinimapCanvasProps {
  map: MapMetadata;
  points: HeatmapPoint[];
  layerMode: HeatmapLayerMode;
  showHeatGlow: boolean;
  showExactPins: boolean;
  showCallouts: boolean;
}

const CANVAS_SIZE = 1024;

export function MinimapCanvas({
  map,
  points,
  layerMode,
  showHeatGlow,
  showExactPins,
  showCallouts,
}: MinimapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [map.displayIconUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    const visiblePoints = points.filter((p) => {
      if (!p.inBounds) return false;
      if (layerMode === 'kills') return p.eventType === 'kill';
      if (layerMode === 'deaths') return p.eventType === 'death';
      return true;
    });

    // 1. Soft Gaussian-style radial heat glow
    if (showHeatGlow) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const radius = 38;
      for (const p of visiblePoints) {
        const { px, py } = normalizedToCanvasPixels(p.normX, p.normY, CANVAS_SIZE, CANVAS_SIZE);
        const grad = ctx.createRadialGradient(px, py, 2, px, py, radius);
        if (p.eventType === 'kill') {
          grad.addColorStop(0, 'rgba(45, 212, 191, 0.36)');
          grad.addColorStop(0.55, 'rgba(45, 212, 191, 0.14)');
          grad.addColorStop(1, 'rgba(45, 212, 191, 0)');
        } else {
          grad.addColorStop(0, 'rgba(255, 70, 85, 0.38)');
          grad.addColorStop(0.55, 'rgba(255, 70, 85, 0.15)');
          grad.addColorStop(1, 'rgba(255, 70, 85, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Crisp event markers
    if (showExactPins) {
      for (const p of visiblePoints) {
        const { px, py } = normalizedToCanvasPixels(p.normX, p.normY, CANVAS_SIZE, CANVAS_SIZE);
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fillStyle = p.eventType === 'kill' ? '#2dd4bf' : '#ff4655';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#090d13';
        ctx.stroke();
      }
    }

    // 3. Official valorant-api.com callouts for visual alignment verification
    if (showCallouts && map.callouts.length > 0) {
      ctx.save();
      ctx.font = '600 16px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const c of map.callouts) {
        const { px, py } = normalizedToCanvasPixels(c.normX, c.normY, CANVAS_SIZE, CANVAS_SIZE);
        const label = c.superRegionName ? `${c.superRegionName} ${c.regionName}` : c.regionName;

        // Small anchor dot
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
        ctx.fill();

        // Dark pill behind label for legibility
        const textWidth = ctx.measureText(label).width;
        const padX = 6;
        const boxH = 22;
        ctx.fillStyle = 'rgba(9, 13, 19, 0.78)';
        ctx.fillRect(px - textWidth / 2 - padX, py - 24, textWidth + padX * 2, boxH);
        ctx.fillStyle = '#fde68a';
        ctx.fillText(label, px, py - 13);
      }
      ctx.restore();
    }
  }, [map.callouts, points, layerMode, showHeatGlow, showExactPins, showCallouts]);

  return (
    <div className="minimap-stage">
      {map.displayIconUrl && !imageFailed ? (
        <img
          src={map.displayIconUrl}
          alt={`${map.displayName} minimap`}
          className="minimap-img"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div className="minimap-fallback">
          <span>{map.displayName} (minimap image unavailable)</span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        width={CANVAS_SIZE}
        height={CANVAS_SIZE}
        className="minimap-canvas"
        aria-label={`${map.displayName} kill and death heatmap overlay`}
      />
    </div>
  );
}
