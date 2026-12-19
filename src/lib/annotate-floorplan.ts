"use client";

import type { Viewpoint } from "./types";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("加载户型结构图失败，无法生成机位标注图"));
    img.src = src;
  });
}

/**
 * Draws the floor plan onto an offscreen canvas with a high-contrast blue viewpoint
 * marker dot, translucent 65° viewing cone, directional arrow, and label pill so
 * the image model immediately knows where the perspective originates and faces.
 */
export async function renderAnnotatedFloorPlan(
  floorPlanUrl: string,
  activeViewpoint: Viewpoint,
): Promise<Blob> {
  const img = await loadImage(floorPlanUrl);
  const naturalW = img.naturalWidth || 1200;
  const naturalH = img.naturalHeight || 840;
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const width = Math.round(naturalW * scale);
  const height = Math.round(naturalH * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("浏览器不支持 Canvas 绘图");
  }

  // White backing in case uploaded plan has transparency
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const cx = activeViewpoint.x * width;
  const cy = activeViewpoint.y * height;
  const rad = (activeViewpoint.angle * Math.PI) / 180;
  const fovHalf = (32.5 * Math.PI) / 180; // 65° total field of view
  const unit = Math.min(width, height);
  const coneRadius = Math.max(90, unit * 0.28);
  const arrowLen = Math.max(70, unit * 0.2);

  // Translucent architectural blue FOV cone
  ctx.save();
  const gradient = ctx.createRadialGradient(cx, cy, 4, cx, cy, coneRadius);
  gradient.addColorStop(0, "rgba(37, 99, 235, 0.38)");
  gradient.addColorStop(1, "rgba(37, 99, 235, 0.05)");

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, coneRadius, rad - fovHalf, rad + fovHalf);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.lineWidth = Math.max(2, unit * 0.003);
  ctx.strokeStyle = "rgba(37, 99, 235, 0.82)";
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.restore();

  // Bold directional arrow
  const ax = cx + Math.cos(rad) * arrowLen;
  const ay = cy + Math.sin(rad) * arrowLen;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(ax, ay);
  ctx.strokeStyle = "#2563EB";
  ctx.lineWidth = Math.max(4, unit * 0.006);
  ctx.lineCap = "round";
  ctx.stroke();

  const headLen = Math.max(18, unit * 0.025);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(
    ax - headLen * Math.cos(rad - Math.PI / 6),
    ay - headLen * Math.sin(rad - Math.PI / 6),
  );
  ctx.lineTo(
    ax - headLen * Math.cos(rad + Math.PI / 6),
    ay - headLen * Math.sin(rad + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fillStyle = "#2563EB";
  ctx.fill();
  ctx.restore();

  // Viewpoint origin dot with white halo
  const dotRadius = Math.max(11, unit * 0.015);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, dotRadius + 4, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.beginPath();
  ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
  ctx.fillStyle = "#2563EB";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#1E3A8A";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, dotRadius * 0.35, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();

  // High-contrast label pill positioned behind viewpoint dot
  const labelText = `VIEW · ${activeViewpoint.label}`;
  const fontSize = Math.max(14, Math.round(unit * 0.022));
  ctx.save();
  ctx.font = `700 ${fontSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  const textW = ctx.measureText(labelText).width;
  const padX = 12;
  const padY = 6;
  const pillW = textW + padX * 2;
  const pillH = fontSize + padY * 2;
  const offsetDist = dotRadius + 24;
  let px = cx - Math.cos(rad) * offsetDist - pillW / 2;
  let py = cy - Math.sin(rad) * offsetDist - pillH / 2;
  px = Math.max(8, Math.min(width - pillW - 8, px));
  py = Math.max(8, Math.min(height - pillH - 8, py));

  ctx.fillStyle = "rgba(37, 99, 235, 0.94)";
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 999);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "middle";
  ctx.fillText(labelText, px + padX, py + pillH / 2 + 1);
  ctx.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("导出机位标注图失败"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

/**
 * Rasterizes an SVG (or oversized image) into a clean white-backed PNG blob so
 * third-party image relays always receive standard raster inputs.
 */
export async function rasterizeImageToPng(imageUrl: string): Promise<Blob> {
  const img = await loadImage(imageUrl);
  const naturalW = img.naturalWidth || 1200;
  const naturalH = img.naturalHeight || 840;
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const width = Math.round(naturalW * scale);
  const height = Math.round(naturalH * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("浏览器不支持 Canvas 绘图");
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("转换 PNG 图片失败"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}
