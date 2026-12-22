import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, X } from 'lucide-react';
import type { Category } from '../types/soundpad';
import { formatTimecode } from '../utils/audioMath';
import { useI18n } from '../i18n/I18nContext';

interface MicRecorderModalProps {
  categories: Category[];
  defaultCategoryId: string;
  onRecordedBlob: (blob: Blob, title: string, categoryId: string) => Promise<void>;
  onClose: () => void;
}

export const MicRecorderModal: React.FC<MicRecorderModalProps> = ({
  categories,
  defaultCategoryId,
  onRecordedBlob,
  onClose,
}) => {
  const { t } = useI18n();
  const [title, setTitle] = useState(() => t('mic.defaultClipName'));
  const [categoryId, setCategoryId] = useState(defaultCategoryId || categories[0]?.id || '');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const cleanupStreams = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  useEffect(() => {
    return () => {
      cleanupStreams();
    };
  }, []);

  const startRecording = async () => {
    setError(null);
    setRecordedBlob(null);
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Live input meter
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const updateMeter = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        setMicLevel(Math.min(1, Math.sqrt(sum / data.length) * 3.2));
        meterRafRef.current = requestAnimationFrame(updateMeter);
      };
      updateMeter();

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRecordedBlob(blob);
        cleanupStreams();
      };

      recorder.start(100);
      setIsRecording(true);
      const started = performance.now();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((performance.now() - started) / 1000);
      }, 50);
    } catch {
      setError(t('mic.permissionErr'));
      cleanupStreams();
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleSaveClip = async () => {
    if (!recordedBlob) return;
    setSaving(true);
    try {
      await onRecordedBlob(recordedBlob, title.trim() || t('mic.defaultClipName'), categoryId);
      onClose();
    } catch {
      setError(t('mic.decodeErr'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={t('mic.title')}
    >
      <div
        className="w-full max-w-md rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-3.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-sm font-semibold">{t('mic.title')}</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopRecording();
              cleanupStreams();
              onClose();
            }}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)]"
            aria-label={t('mic.close')}
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                {t('mic.clipName')}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-9 px-3 text-xs rounded-lg border outline-none focus:border-[var(--accent-primary)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                {t('editor.category')}
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs rounded-lg border outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Recorder Meter Box */}
          <div
            className="p-4 rounded-lg border flex flex-col items-center gap-3"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="font-mono text-2xl font-semibold tabular-nums">
              {formatTimecode(elapsedSec)}
            </div>

            {/* Level bar */}
            <div
              className="w-full h-2 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <div
                className="h-full transition-transform duration-75 origin-left"
                style={{
                  transform: `scaleX(${Math.max(0.02, micLevel)})`,
                  backgroundColor: isRecording ? 'var(--accent-danger)' : 'var(--accent-primary)',
                }}
              />
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  className="h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--accent-danger)',
                    color: '#ffffff',
                  }}
                >
                  <Mic className="w-3.5 h-3.5" />
                  {recordedBlob ? t('mic.recordAgain') : t('mic.startRecording')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  {t('mic.stopRecording')}
                </button>
              )}
            </div>
          </div>

          {error && (
            <p className="text-xs" style={{ color: 'var(--accent-danger)' }}>
              {error}
            </p>
          )}
        </div>

        <div
          className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={() => {
              stopRecording();
              cleanupStreams();
              onClose();
            }}
            className="h-8 px-3.5 rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={!recordedBlob || isRecording || saving}
            onClick={() => void handleSaveClip()}
            className="h-8 px-4 rounded-lg text-xs font-medium disabled:opacity-45"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-fg)',
            }}
          >
            {saving ? t('mic.adding') : t('mic.addToBoard')}
          </button>
        </div>
      </div>
    </div>
  );
};
