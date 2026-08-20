'use client';

import type { GroupMemberProgress, PlayerView, Tour } from '@/lib/types';

type ExportFormat = 'pdf' | 'png';

function sanitizeFilename(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value: string | number) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export function downloadResultsCsv({
  tour,
  players,
  members,
  snapshot,
}: {
  tour: Tour;
  players: PlayerView[];
  members: GroupMemberProgress[];
  snapshot: string | null;
}) {
  const orderedPlayers = players.filter((player) => player.tour === tour).sort((a, b) => a.rank - b.rank);
  const header = [
    'Ranking',
    'Jugador',
    'Pais',
    ...members.map((member) => member.name),
    'Avalo',
    'No avalo',
    'Porcentaje avalo',
    'Veredicto',
  ];

  const rows = orderedPlayers.map((player) => {
    const voteByMember = new Map((player.results ?? []).map((result) => [result.memberId, result.vote]));
    const yes = player.avaloCount ?? 0;
    const no = player.noAvaloCount ?? 0;
    const pct = members.length ? Math.round((yes / members.length) * 100) : 0;
    return [
      player.rank,
      player.name,
      player.countryCode,
      ...members.map((member) => voteByMember.get(member.id) === 'avalo' ? 'AVALO' : 'NO AVALO'),
      yes,
      no,
      `${pct}%`,
      yes > no ? 'AVALADO' : 'NO AVALADO',
    ];
  });

  // sep=; hace que Excel en configuración regional española/argentina abra las columnas correctamente.
  const csv = [
    'sep=;',
    header.map(csvCell).join(';'),
    ...rows.map((row) => row.map(csvCell).join(';')),
  ].join('\r\n');

  const suffix = snapshot || new Date().toISOString().slice(0, 10);
  downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `avalamos-tennis-${tour.toLowerCase()}-${suffix}.csv`);
}

async function waitForImages(root: HTMLElement) {
  const images = Array.from(root.querySelectorAll('img'));
  await Promise.all(images.map(async (image) => {
    if (image.complete && image.naturalWidth > 0) return;
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      image.addEventListener('load', done, { once: true });
      image.addEventListener('error', done, { once: true });
      window.setTimeout(done, 8000);
    });
  }));
  // Dos frames extra garantizan que fuentes e imágenes ya hayan repintado.
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

async function renderPages(root: HTMLElement) {
  const { default: html2canvas } = await import('html2canvas');
  await waitForImages(root);
  const pages = Array.from(root.querySelectorAll<HTMLElement>('[data-export-page]'));
  if (!pages.length) throw new Error('No se encontraron páginas para exportar.');

  const canvases = [] as HTMLCanvasElement[];
  for (const page of pages) {
    const canvas = await html2canvas(page, {
      backgroundColor: '#071015',
      scale: 1.35,
      useCORS: true,
      allowTaint: false,
      logging: false,
      imageTimeout: 10000,
    });
    canvases.push(canvas);
  }
  return canvases;
}

async function exportPng(root: HTMLElement, filename: string) {
  const canvases = await renderPages(root);
  const gap = 26;
  const width = Math.max(...canvases.map((canvas) => canvas.width));
  const height = canvases.reduce((sum, canvas) => sum + canvas.height, 0) + gap * (canvases.length - 1);
  const combined = document.createElement('canvas');
  combined.width = width;
  combined.height = height;
  const ctx = combined.getContext('2d');
  if (!ctx) throw new Error('No se pudo crear la imagen.');
  ctx.fillStyle = '#071015';
  ctx.fillRect(0, 0, width, height);
  let y = 0;
  for (const canvas of canvases) {
    ctx.drawImage(canvas, 0, y);
    y += canvas.height + gap;
  }
  const blob = await new Promise<Blob | null>((resolve) => combined.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('No se pudo generar el PNG.');
  downloadBlob(blob, filename);
}

async function exportPdf(root: HTMLElement, filename: string) {
  const [{ jsPDF }, canvases] = await Promise.all([import('jspdf'), renderPages(root)]);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  canvases.forEach((canvas, index) => {
    if (index > 0) pdf.addPage('a4', 'landscape');
    const image = canvas.toDataURL('image/jpeg', 0.9);
    const ratio = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
    const width = canvas.width * ratio;
    const height = canvas.height * ratio;
    const x = (pageWidth - width) / 2;
    const y = (pageHeight - height) / 2;
    pdf.addImage(image, 'JPEG', x, y, width, height, undefined, 'FAST');
  });

  pdf.save(filename);
}

export async function exportResultsVisual({
  format,
  tour,
  root,
  snapshot,
}: {
  format: ExportFormat;
  tour: Tour;
  root: HTMLElement;
  snapshot: string | null;
}) {
  const suffix = snapshot || new Date().toISOString().slice(0, 10);
  const filename = `avalamos-tennis-${sanitizeFilename(tour)}-${suffix}.${format}`;
  if (format === 'png') return exportPng(root, filename);
  return exportPdf(root, filename);
}
