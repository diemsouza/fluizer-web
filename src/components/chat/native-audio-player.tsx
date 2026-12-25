"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type SyntheticEvent,
} from "react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/src/components/ui/spinner";
import { useKeepComposerFocus } from "@/src/hooks/use-keep-composer-focus";
import {
  WAVEFORM_BARS,
  WaveformBars,
} from "@/src/components/chat/waveform-bars";
import { AudioAvatar } from "@/src/components/chat/audio-avatar";
import { AudioRevealText } from "@/src/components/chat/audio-reveal-text";

export type AudioPlayerProps = {
  audioUrl: string;
  externalId?: string;
  onPlay?: (externalId: string) => void;
  textFallback?: string;
  translation?: string;
  time?: string;
  isUserBubble?: boolean;
  revealLabel?: string;
  onExport?: (event: SyntheticEvent) => void;
};

type PlayerState = "ready" | "playing" | "paused" | "error";

const DECODE_RETRY_MS = 500;
const READY_FALLBACK_MS = 2000;
const END_TOLERANCE_SEC = 0.1;
const END_STALL_MS = 500;

type DecodedAudio = { duration: number; waveform: number[] };

let activeStopper: (() => void) | null = null;
let playingCount = 0;
let decodeQueue: Promise<void> = Promise.resolve();

// TODO: diagnostico temporario do audio que para no iOS depois de rolar o
// historico. Remover antes do commit, com os logs [audio-debug].
const AUDIO_DEBUG_NO_DECODE_KEY = "fz_audio_debug_no_decode";
let debugDecodeCount = 0;

function isDecodeDisabledForDebug(): boolean {
  return window.localStorage.getItem(AUDIO_DEBUG_NO_DECODE_KEY) === "1";
}

function countLoadedAudios(): number {
  return Array.from(document.querySelectorAll("audio")).filter(
    (audio) => audio.readyState > 0,
  ).length;
}

function describeAudio(audio: HTMLAudioElement | null): Record<string, unknown> {
  return {
    code: audio?.error?.code,
    message: audio?.error?.message,
    networkState: audio?.networkState,
    readyState: audio?.readyState,
    host: audio?.currentSrc ? new URL(audio.currentSrc).host : "",
    loadedAudios: countLoadedAudios(),
    decodes: debugDecodeCount,
  };
}

function describeError(err: unknown): Record<string, unknown> {
  return err instanceof Error
    ? { name: err.name, message: err.message }
    : { value: String(err) };
}

// Um decode por vez e nunca durante reproducao: varios players na conversa
// disputando rede e CPU com o audio tocado causavam travadas no iOS.
function enqueueDecode(
  task: () => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  const run = async (): Promise<void> => {
    while (playingCount > 0 && !signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, DECODE_RETRY_MS));
    }
    if (!signal.aborted) await task();
  };
  decodeQueue = decodeQueue.then(run, run);
  return decodeQueue;
}

export function isAnyAudioPlaying(): boolean {
  return playingCount > 0;
}

export function trackAudioPlaying(): () => void {
  playingCount += 1;
  return () => {
    playingCount -= 1;
  };
}

function stopActiveAudio(exceptStopper?: () => void): void {
  if (activeStopper && activeStopper !== exceptStopper) {
    activeStopper();
  }
}

export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function buildWaveform(samples: Float32Array, bars: number): number[] {
  const bucket = Math.floor(samples.length / bars) || 1;
  const peaks: number[] = [];
  for (let i = 0; i < bars; i++) {
    let peak = 0;
    const start = i * bucket;
    const end = Math.min(start + bucket, samples.length);
    for (let j = start; j < end; j++) {
      const value = Math.abs(samples[j]);
      if (value > peak) peak = value;
    }
    peaks.push(peak);
  }
  const max = Math.max(...peaks, 0.0001);
  return peaks.map((peak) => peak / max);
}

// OfflineAudioContext so decodifica: nao ha saida de som, o que evita o bug do
// WebKit com Web Audio em rota Bluetooth/CarPlay. O som sai do <audio>. A
// duracao decodificada e a real, o <audio> pode estimar diferente no Safari.
async function decodeAudio(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const Ctor =
    window.OfflineAudioContext ||
    (
      window as typeof window & {
        webkitOfflineAudioContext?: typeof OfflineAudioContext;
      }
    ).webkitOfflineAudioContext;
  const ctx = new Ctor(1, 1, 44100);
  debugDecodeCount += 1;
  return ctx.decodeAudioData(bytes);
}

export function NativeAudioPlayer({
  audioUrl,
  externalId,
  onPlay,
  textFallback,
  translation,
  time,
  onExport,
  isUserBubble,
  revealLabel,
  onUnsupported,
}: AudioPlayerProps & { onUnsupported?: () => void }) {
  const t = useTranslations("app.chat");
  const { buttonProps, sliderProps, restoreFocus } = useKeepComposerFocus();
  const tErrors = useTranslations("app.errors");
  const [state, setState] = useState<PlayerState>("ready");
  const [elementDuration, setElementDuration] = useState(0);
  const [decoded, setDecoded] = useState<DecodedAudio | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [showErrorHint, setShowErrorHint] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playFiredRef = useRef(false);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isCountedPlayingRef = useRef(false);
  const decodeRef = useRef<(() => Promise<void>) | null>(null);
  const hasDecodeStartedRef = useRef(false);
  const duration = decoded?.duration || elementDuration;
  const waveform = decoded?.waveform ?? [];
  const durationRef = useRef(0);
  durationRef.current = duration;

  const paintProgress = useCallback((seconds: number): void => {
    const total = durationRef.current;
    const fraction = total > 0 ? Math.min(1, seconds / total) : 0;
    waveRef.current?.style.setProperty("--p", String(fraction));
  }, []);

  const interruptPlayback = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const syncDuration = useCallback((): void => {
    const audio = audioRef.current;
    if (!audio) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setElementDuration(audio.duration);
    }
  }, []);

  useEffect(() => {
    setState("ready");
    setIsReady(false);
    setElementDuration(0);
    setDecoded(null);
    setProgress(0);
    syncDuration();
  }, [audioUrl, syncDuration]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setIsVisible(true);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  // Carrega assim que o player aparece, para o clique tocar direto. O iOS
  // ignora preload sem gesto, entao o load() explicito e o timeout evitam o
  // botao ficar desabilitado para sempre.
  useEffect(() => {
    if (!isVisible) return;
    audioRef.current?.load();
    const timer = setTimeout(() => setIsReady(true), READY_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [isVisible, audioUrl]);

  const markPlaying = useCallback((isOn: boolean): void => {
    if (isOn === isCountedPlayingRef.current) return;
    isCountedPlayingRef.current = isOn;
    playingCount += isOn ? 1 : -1;
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    const controller = new AbortController();
    const decode = async (): Promise<void> => {
      if (hasDecodeStartedRef.current) return;
      hasDecodeStartedRef.current = true;
      if (isDecodeDisabledForDebug()) return;
      try {
        const res = await fetch(audioUrl, { signal: controller.signal });
        if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
        const buffer = await decodeAudio(await res.arrayBuffer());
        if (controller.signal.aborted || buffer.length === 0) return;
        setDecoded({
          duration: buffer.duration,
          waveform: buildWaveform(buffer.getChannelData(0), WAVEFORM_BARS),
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("[NativeAudioPlayer] decode failed", err);
        console.error("[audio-debug] decode", {
          ...describeError(err),
          ...describeAudio(audioRef.current),
        });
      }
    };
    decodeRef.current = decode;
    void enqueueDecode(decode, controller.signal);
    return () => {
      controller.abort();
      decodeRef.current = null;
      hasDecodeStartedRef.current = false;
    };
  }, [audioUrl, isVisible]);

  useEffect(() => {
    if (state === "playing") return;
    paintProgress(progress);
  }, [state, progress, duration, paintProgress]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      markPlaying(false);
      audio?.pause();
      if (activeStopper === interruptPlayback) {
        activeStopper = null;
      }
    };
  }, [interruptPlayback, markPlaying]);

  const handleError = useCallback((): void => {
    const code = audioRef.current?.error?.code;
    console.error("[NativeAudioPlayer] media error", code);
    console.error("[audio-debug] media error", describeAudio(audioRef.current));
    setState("error");
    if (code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) onUnsupported?.();
  }, [onUnsupported]);

  const handleEnded = useCallback((): void => {
    markPlaying(false);
    if (activeStopper === interruptPlayback) {
      activeStopper = null;
    }
    setProgress(0);
    setState("ready");
  }, [interruptPlayback, markPlaying]);

  const handlePause = useCallback((): void => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.ended) {
      handleEnded();
      return;
    }
    markPlaying(false);
    setProgress(audio.currentTime);
    setState((current) => (current === "playing" ? "paused" : current));
  }, [markPlaying, handleEnded]);

  const finishPlayback = useCallback((): void => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    handleEnded();
  }, [handleEnded]);

  // O iOS as vezes nao entrega o "ended" (ou entrega um "playing" depois dele),
  // entao durante a reproducao a tela confere o proprio elemento.
  useEffect(() => {
    if (state !== "playing") return;
    let frame = 0;
    let lastTime = -1;
    let lastAdvanceAt = 0;
    const tick = (now: number): void => {
      const audio = audioRef.current;
      if (!audio) return;
      if (audio.currentTime !== lastTime) {
        lastTime = audio.currentTime;
        lastAdvanceAt = now;
      }
      const total = durationRef.current;
      const isStalledAtEnd =
        total > 0 &&
        audio.currentTime >= total - END_TOLERANCE_SEC &&
        now - lastAdvanceAt >= END_STALL_MS;
      if (audio.ended || isStalledAtEnd) {
        finishPlayback();
        return;
      }
      if (audio.paused) {
        handlePause();
        return;
      }
      paintProgress(audio.currentTime);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state, paintProgress, handlePause, finishPlayback]);

  const handlePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    // Tocar num audio com erro carrega de novo: o load() dentro do toque vale
    // como gesto no iOS e o play() logo depois toca quando terminar.
    if (state === "error") {
      setShowErrorHint(true);
      setState("ready");
      setIsReady(false);
      audio.load();
    }

    if (!audio.paused && !audio.ended) {
      audio.pause();
      return;
    }

    if (!playFiredRef.current && externalId) {
      playFiredRef.current = true;
      onPlay?.(externalId);
    }

    // Tocar antes do decode sair da fila deixaria as barras em pontinhos ate o
    // fim: o decode deste audio fura a fila e roda durante a propria reproducao.
    if (!decoded) void decodeRef.current?.();

    stopActiveAudio(interruptPlayback);
    activeStopper = interruptPlayback;
    audio.play().catch((err: unknown) => {
      console.error("[NativeAudioPlayer] playback", err);
      console.error("[audio-debug] play", {
        ...describeError(err),
        ...describeAudio(audio),
      });
      setState("error");
    });
  }, [state, decoded, externalId, onPlay, interruptPlayback]);

  const handleSeek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      const clamped = Math.max(0, Math.min(seconds, duration));
      if (audio) audio.currentTime = clamped;
      setProgress(clamped);
    },
    [duration],
  );

  const isError = state === "error";
  const showElapsed = state === "playing" || state === "paused";
  const displayTime = showElapsed ? progress : duration;

  return (
    <div
      ref={rootRef}
      className="flex w-full flex-col gap-1 py-1"
    >
      <audio
        ref={audioRef}
        src={audioUrl}
        preload={isVisible ? "auto" : "none"}
        onLoadedMetadata={syncDuration}
        onDurationChange={syncDuration}
        onTimeUpdate={(e) => setProgress(e.currentTarget.currentTime)}
        onSeeked={(e) => setProgress(e.currentTarget.currentTime)}
        onCanPlay={() => setIsReady(true)}
        onLoadedData={() => setIsReady(true)}
        onPlaying={(e) => {
          if (e.currentTarget.paused || e.currentTarget.ended) return;
          markPlaying(true);
          setState("playing");
        }}
        onPause={handlePause}
        onEnded={handleEnded}
        onError={handleError}
      />
      <div className={`flex items-center gap-3${isError ? " opacity-50" : ""}`}>
        <button
          type="button"
          {...buttonProps}
          onClick={() => {
            handlePlayPause();
            restoreFocus();
          }}
          aria-label={state === "playing" ? t("pause") : t("play")}
          disabled={!isReady && !isError}
          className="touch-target shrink-0 rounded-full p-1 transition-colors active:bg-foreground/10 disabled:opacity-60"
        >
          <span className="flex h-7 w-7 items-center justify-center">
            {!isReady && !isError ? (
              <Spinner className="border-current" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-7 w-7 fill-current"
              >
                <path
                  d={
                    state === "playing"
                      ? "M6 5h4v14H6zM14 5h4v14h-4z"
                      : "M8 5v14l11-7z"
                  }
                />
              </svg>
            )}
          </span>
        </button>

        <div
          ref={waveRef}
          className="flex-1 relative h-6 min-w-0"
          style={{ "--p": 0 } as CSSProperties}
        >
          {[0.3, 0.85].map((opacity) => (
            <WaveformBars
              key={opacity}
              heights={waveform}
              barOpacity={opacity}
              barClassName="transition-[height] duration-300"
              className="absolute inset-0 pointer-events-none"
              style={
                opacity === 0.85
                  ? { clipPath: "inset(0 calc((1 - var(--p)) * 100%) 0 0)" }
                  : undefined
              }
            />
          ))}
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.01}
            value={progress}
            disabled={!isReady || isError || duration === 0}
            {...sliderProps}
            onChange={(e) => handleSeek(Number(e.target.value))}
            onClick={restoreFocus}
            aria-label={t("audio_position_aria")}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
          />
          {duration > 0 && (
            <div
              className="absolute top-1/2 w-2 h-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current shadow pointer-events-none"
              style={{ left: "calc(var(--p) * 100%)" }}
            />
          )}
        </div>

        <AudioAvatar />
      </div>

      <div className="flex items-center gap-3">
        <div className="w-9 shrink-0" aria-hidden="true" />
        <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
          <span
            className="select-none text-chat-meta opacity-60 tabular-nums"
            onDoubleClick={() =>
              window.open(audioUrl, "_blank", "noopener,noreferrer")
            }
          >
            {formatTime(displayTime)}
          </span>
          {time && (
            <span
              className="select-none text-chat-meta opacity-55 whitespace-nowrap"
              onDoubleClick={onExport}
              onContextMenu={onExport}
            >
              {time}
            </span>
          )}
        </div>
        <div className="w-9 shrink-0" aria-hidden="true" />
      </div>

      {isError && textFallback && (
        <p className="mt-1 min-w-0 whitespace-pre-line leading-[1.5] break-words opacity-80">
          {textFallback}
        </p>
      )}
      {isError && showErrorHint && (
        <p className="mt-0.5 text-caption opacity-60">
          {tErrors("audio_load_failed")}
        </p>
      )}
      {translation && !isError && (
        <AudioRevealText
          label={revealLabel ?? t("translation_label")}
          text={translation}
          isUserBubble={isUserBubble}
        />
      )}
    </div>
  );
}
