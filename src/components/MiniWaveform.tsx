import React from 'react';

interface MiniWaveformProps {
  peaks: number[];
  duration: number;
  trimStart: number;
  trimEnd: number;
  /** 0..1 progress across trimmed region when playing, or null when idle */
  playProgress: number | null;
  height?: number;
}

export const MiniWaveform: React.FC<MiniWaveformProps> = React.memo(
  ({ peaks, duration, trimStart, trimEnd, playProgress, height = 34 }) => {
    const safeDuration = Math.max(0.01, duration);
    const startRatio = Math.max(0, Math.min(1, trimStart / safeDuration));
    const endRatio = Math.max(startRatio + 0.02, Math.min(1, (trimEnd > trimStart ? trimEnd : safeDuration) / safeDuration));

    // Downsample to 48 clean bars for crisp minimalist appearance
    const barCount = 48;
    const bars: number[] = [];
    if (peaks.length === 0) {
      for (let i = 0; i < barCount; i++) bars.push(0.12);
    } else {
      for (let i = 0; i < barCount; i++) {
        const idx = Math.min(peaks.length - 1, Math.floor((i / barCount) * peaks.length));
        bars.push(Math.max(0.08, peaks[idx]));
      }
    }

    const activeAbsoluteRatio =
      playProgress !== null ? startRatio + playProgress * (endRatio - startRatio) : null;

    return (
      <div
        className="relative w-full flex items-center gap-[2px] select-none overflow-hidden"
        style={{ height }}
        aria-hidden="true"
      >
        {bars.map((amp, i) => {
          const barPos = (i + 0.5) / barCount;
          const inTrim = barPos >= startRatio && barPos <= endRatio;
          const isPlayed =
            activeAbsoluteRatio !== null && inTrim && barPos <= activeAbsoluteRatio;

          let barColor = 'var(--wave-idle)';
          let barOpacity = inTrim ? 0.72 : 0.22;

          if (isPlayed) {
            barColor = 'var(--wave-played)';
            barOpacity = 1;
          } else if (playProgress !== null && inTrim) {
            barColor = 'var(--wave-active)';
            barOpacity = 0.85;
          }

          return (
            <span
              key={i}
              className="flex-1 rounded-[1px]"
              style={{
                height: `${Math.max(14, Math.round(amp * 100))}%`,
                backgroundColor: barColor,
                opacity: barOpacity,
              }}
            />
          );
        })}
      </div>
    );
  }
);

MiniWaveform.displayName = 'MiniWaveform';
