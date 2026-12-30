import { formatWeekRangeLabel } from './dateHelpers';
import { formatUnit } from './trackerTemplates';

export const getRecapTitle = (overall = {}) => {
    const rate = Number(overall.overallRate || 0);
    if (rate >= 95 && overall.totalWins > 0) return 'Locked-In Week';
    if (rate >= 80) return 'Consistent Week';
    if (rate >= 60) return 'Solid Momentum';
    if (overall.totalWins > 0) return 'Building Rhythm';
    return 'Fresh Reset';
};

const drawRoundedRect = (ctx, x, y, w, h, r) => {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
};

const wrapText = (ctx, text, maxWidth, maxLines = 2) => {
    if (!text) return [];
    const words = text.trim().split(/\s+/);
    const lines = [];
    let current = '';

    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = word;
            if (lines.length === maxLines - 1) break;
        }
    }
    if (current && lines.length < maxLines) {
        let finalLine = current;
        while (ctx.measureText(finalLine).width > maxWidth && finalLine.length > 3) {
            finalLine = `${finalLine.slice(0, -2)}…`;
        }
        lines.push(finalLine);
    }
    return lines;
};

const getDotColor = (day, accent, palette) => {
    if (day.isOffDay || day.status === 'off_day') return palette.dotOff;
    if (day.status === 'completed' || day.status === 'on_target') return accent;
    if (day.status === 'over_target') return palette.warning;
    if (day.status === 'partial') return palette.secondary;
    if (day.status === 'skipped') return palette.danger;
    return palette.dotEmpty;
};

/**
 * Renders a flat, high-contrast Weekly Recap telemetry card to PNG and triggers download.
 */
export const exportWeeklyRecapPng = (reviewData, { theme = 'dark', reflection = '' } = {}) => {
    if (!reviewData) return false;

    const isLight = theme === 'light';
    const palette = isLight
        ? {
            bg: '#f4f5f7',
            card: '#ffffff',
            raised: '#f4f5f7',
            border: '#dfe3eb',
            textPrimary: '#111318',
            textSecondary: '#586070',
            textMuted: '#848d9e',
            accent: '#0f9d66',
            secondary: '#1e6fd9',
            warning: '#d97706',
            danger: '#dc2626',
            dotEmpty: '#e2e6ef',
            dotOff: '#c4cad6'
        }
        : {
            bg: '#0b0c0e',
            card: '#14161a',
            raised: '#1c1f25',
            border: '#262b35',
            textPrimary: '#f4f5f7',
            textSecondary: '#9097a5',
            textMuted: '#5f6674',
            accent: '#16c784',
            secondary: '#267fe8',
            warning: '#f59e0b',
            danger: '#ef4444',
            dotEmpty: '#242934',
            dotOff: '#4a5262'
        };

    const trackers = (reviewData.trackers || []).slice(0, 6);
    const extraCount = Math.max(0, (reviewData.trackers || []).length - trackers.length);
    const cleanReflection = (reflection || reviewData.review?.reflection || '').trim();

    const width = 760;
    const pad = 40;
    const rowHeight = 64;
    const rowGap = 10;
    const headerHeight = 122;
    const kpiHeight = 90;
    const trackersHeight = trackers.length > 0
        ? trackers.length * (rowHeight + rowGap) + (extraCount > 0 ? 28 : 0)
        : 60;
    const reflectionHeight = cleanReflection ? 86 : 0;
    const footerHeight = 46;
    const height = pad + headerHeight + 20 + kpiHeight + 24 + trackersHeight + (reflectionHeight ? 18 + reflectionHeight : 0) + 20 + footerHeight;

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.scale(scale, scale);

    // Background
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);

    // Outer frame card
    drawRoundedRect(ctx, 16, 16, width - 32, height - 32, 14);
    ctx.fillStyle = palette.card;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Accent top hairline
    ctx.fillStyle = palette.accent;
    ctx.fillRect(16, 16, width - 32, 4);

    let y = pad + 12;

    // Header kicker & range
    ctx.fillStyle = palette.accent;
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText('TRACK STAR · WEEKLY RECAP', pad, y);

    const rangeLabel = formatWeekRangeLabel(reviewData.weekStart, reviewData.weekEnd).toUpperCase();
    ctx.fillStyle = palette.textSecondary;
    const rangeW = ctx.measureText(rangeLabel).width;
    ctx.fillText(rangeLabel, width - pad - rangeW, y);

    y += 38;
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '800 32px "Plus Jakarta Sans", -apple-system, sans-serif';
    ctx.fillText(getRecapTitle(reviewData.overall), pad, y);

    y += 24;
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '500 14px "Plus Jakarta Sans", -apple-system, sans-serif';
    const subText = reviewData.overall?.bestDay
        ? `Strongest day: ${reviewData.overall.bestDay.dayName} (${reviewData.overall.bestDay.winRate}% on target)`
        : `${reviewData.overall?.trackersCount || 0} active habits reviewed`;
    ctx.fillText(subText, pad, y);

    // KPI Strip (3 flat tiles)
    y += 28;
    const kpiGap = 12;
    const kpiWidth = (width - pad * 2 - kpiGap * 2) / 3;
    const overall = reviewData.overall || {};

    const kpis = [
        {
            label: 'ON-TARGET RATE',
            value: `${overall.overallRate ?? 0}%`,
            color: palette.accent
        },
        {
            label: 'PERFECT DAYS',
            value: `${overall.perfectDays ?? 0} / 7`,
            color: palette.textPrimary
        },
        overall.hasAtMostTracker
            ? {
                label: 'DRY / ZERO DAYS',
                value: `${overall.totalDryDays ?? 0}`,
                color: palette.textPrimary
            }
            : {
                label: 'DAYS WON',
                value: `${overall.totalWins ?? 0} / ${overall.totalTrackable ?? 0}`,
                color: palette.textPrimary
            }
    ];

    kpis.forEach((kpi, idx) => {
        const kx = pad + idx * (kpiWidth + kpiGap);
        drawRoundedRect(ctx, kx, y, kpiWidth, kpiHeight, 8);
        ctx.fillStyle = palette.raised;
        ctx.fill();
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = palette.textMuted;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillText(kpi.label, kx + 16, y + 26);

        ctx.fillStyle = kpi.color;
        ctx.font = '700 28px "JetBrains Mono", monospace';
        ctx.fillText(kpi.value, kx + 16, y + 66);
    });

    y += kpiHeight + 24;

    // Trackers Rows
    const weekdayInitials = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    trackers.forEach((entry) => {
        const t = entry.tracker;
        const s = entry.summary;
        const accent = t.color || palette.accent;

        drawRoundedRect(ctx, pad, y, width - pad * 2, rowHeight, 8);
        ctx.fillStyle = palette.raised;
        ctx.fill();
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Left accent stripe
        ctx.fillStyle = accent;
        ctx.fillRect(pad, y + 8, 4, rowHeight - 16);

        // Tracker Name
        ctx.fillStyle = palette.textPrimary;
        ctx.font = '700 15px "Plus Jakarta Sans", -apple-system, sans-serif';
        ctx.fillText(t.name, pad + 18, y + 27);

        // Summary Metric Subtitle
        ctx.fillStyle = palette.textSecondary;
        ctx.font = '600 12px "JetBrains Mono", monospace';
        const metricStr = t.mode === 'count'
            ? `${s.actualTotal} / ${s.plannedTotal} ${formatUnit(s.plannedTotal, t)} · ${s.rate}%`
            : `${s.winDays} / ${s.trackableDays} days · ${s.rate}%`;
        ctx.fillText(metricStr, pad + 18, y + 48);

        // 7-day status squares on right
        const sqSize = 18;
        const sqGap = 6;
        const stripW = 7 * sqSize + 6 * sqGap;
        const stripX = width - pad - 16 - stripW;

        (entry.days || []).slice(0, 7).forEach((day, dIdx) => {
            const dx = stripX + dIdx * (sqSize + sqGap);
            drawRoundedRect(ctx, dx, y + 16, sqSize, sqSize, 4);
            ctx.fillStyle = getDotColor(day, accent, palette);
            ctx.fill();

            ctx.fillStyle = palette.textMuted;
            ctx.font = '600 9px "JetBrains Mono", monospace';
            const lbl = weekdayInitials[dIdx];
            const lw = ctx.measureText(lbl).width;
            ctx.fillText(lbl, dx + (sqSize - lw) / 2, y + 48);
        });

        y += rowHeight + rowGap;
    });

    if (extraCount > 0) {
        ctx.fillStyle = palette.textMuted;
        ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`+ ${extraCount} more active ${extraCount === 1 ? 'tracker' : 'trackers'}`, pad, y + 14);
        y += 28;
    }

    // Optional Reflection Quote
    if (cleanReflection) {
        y += 12;
        drawRoundedRect(ctx, pad, y, width - pad * 2, reflectionHeight, 8);
        ctx.fillStyle = palette.raised;
        ctx.fill();
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = palette.textMuted;
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillText('WEEKLY REFLECTION', pad + 16, y + 22);

        ctx.fillStyle = palette.textPrimary;
        ctx.font = '500 13px "Plus Jakarta Sans", -apple-system, sans-serif';
        const lines = wrapText(ctx, `“${cleanReflection}”`, width - pad * 2 - 32, 2);
        lines.forEach((line, idx) => {
            ctx.fillText(line, pad + 16, y + 46 + idx * 20);
        });
        y += reflectionHeight;
    }

    // Footer
    const footerY = height - 30;
    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText('TRACK STAR · WEEKLY HABIT TELEMETRY', pad, footerY);

    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `track-star-recap-${reviewData.weekStart}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
};
