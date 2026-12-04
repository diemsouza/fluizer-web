"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/src/components/ui/spinner";
import { useKeepComposerFocus } from "@/src/hooks/use-keep-composer-focus";
import {
  trackAudioPlaying,
  type AudioPlayerProps,
} from "@/src/components/chat/native-audio-player";
import {
  WAVEFORM_BARS,
  WaveformBars,
} from "@/src/components/chat/waveform-bars";
import { AudioAvatar } from "@/src/components/chat/audio-avatar";
import { AudioRevealText } from "@/src/components/chat/audio-reveal-text";
import {
  canResumeAudioContext,
  closeSharedAudioContext,
  getSharedAudioContext,
  hasSharedAudioContext,
  isSharedAudioContext,
  unlockSharedAudioContext,
} from "@/src/lib/shared-audio-context";

type PlayerState = "loading" | "ready" | "playing" | "paused" | "error";

type DecodedAudio = {
  channelData: Float32Array[];
  samplesDecoded: number;
  sampleRate: number;
};

const PROGRESS_TICK_MS = 100;
const LOAD_TIMEOUT_MS = 20000;

// Registro global de qual player está tocando agora, pra parar os outros
// quando um novo começa. Guarda a função de interrupção do player ativo
// (não o stopSource cru — precisa também sincronizar o state do React
// daquele player, senão ele fica preso em "playing" pra sempre).
let activeStopper: (() => void) | null = null;

function stopActiveAudio(exceptStopper?: () => void): void {
  if (activeStopper && activeStopper !== exceptStopper) {
    activeStopper();
  }
}

let lastForcedDiscardAt = 0;
const FORCED_DISCARD_COOLDOWN_MS = 800;

// Chrome/Android as vezes mantem ctx.state === "running" (e resume() continua
// resolvendo normalmente) mesmo depois do SO cortar a saida de audio real ao
// perder o foco da aba - nao ha sinal confiavel via JS pra essa falha. Por
// isso descarta o contexto sem checar o estado, tanto ao voltar de outra aba
// (visibilitychange) quanto quando uma tentativa de playback falha mesmo
// apos resume(). O cooldown evita reconstrucoes em sequencia (troca rapida
// de aba, ou cliques repetidos com audio genuinamente quebrado) que
// esgotariam o limite de AudioContext por pagina do iOS Safari.
function discardSharedContext(): void {
  if (!hasSharedAudioContext()) return;
  const now = Date.now();
  if (now - lastForcedDiscardAt < FORCED_DISCARD_COOLDOWN_MS) return;
  lastForcedDiscardAt = now;
  stopActiveAudio();
  closeSharedAudioContext();
}

let visibilityListenerAttached = false;

function attachVisibilityRecovery(): void {
  if (visibilityListenerAttached) return;
  if (typeof document === "undefined") return;
  visibilityListenerAttached = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") discardSharedContext();
  });
}

function formatTime(seconds: number): string {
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

export function OggAudioPlayer({
  audioUrl,
  externalId,
  onPlay,
  textFallback,
  translation,
  time,
  onExport,
  isUserBubble,
  revealLabel,
}: AudioPlayerProps) {
  const t = useTranslations("app.chat");
  const { buttonProps, sliderProps, restoreFocus } = useKeepComposerFocus();
  const tErrors = useTranslations("app.errors");
  const [state, setState] = useState<PlayerState>("loading");
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState(0);
  const [waveform, setWaveform] = useState<number[]>([]);
  const [showErrorHint, setShowErrorHint] = useState(false);

  const decodedRef = useRef<DecodedAudio | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startedAtRef = useRef(0);
  const offsetRef = useRef(0);
  const rateRef = useRef(1);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const playFiredRef = useRef(false);
  const stateRef = useRef<PlayerState>("loading");
  stateRef.current = state;

  useEffect(() => {
    attachVisibilityRecovery();
  }, []);

  useEffect(() => {
    if (state !== "playing") return;
    return trackAudioPlaying();
  }, [state]);

  const fail = useCallback((reason: string, err?: unknown): void => {
    console.error(`[CustomAudioPlayer] ${reason}`, err);
    setState("error");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let timedOut = false;
    let decoder: { free: () => void } | null = null;

    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, LOAD_TIMEOUT_MS);

    (async () => {
      try {
        const res = await fetch(audioUrl, { signal: controller.signal });
        if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
        const bytes = new Uint8Array(await res.arrayBuffer());

        const { OggOpusDecoder } = await import("ogg-opus-decoder");
        const instance = new OggOpusDecoder();
        decoder = instance;
        await instance.ready;
        const decoded = await instance.decodeFile(bytes);
        instance.free();
        decoder = null;
        if (cancelled) return;

        if (decoded.samplesDecoded === 0) throw new Error("empty decode");

        decodedRef.current = {
          channelData: decoded.channelData,
          samplesDecoded: decoded.samplesDecoded,
          sampleRate: decoded.sampleRate,
        };
        setDuration(decoded.samplesDecoded / decoded.sampleRate);
        setWaveform(buildWaveform(decoded.channelData[0], WAVEFORM_BARS));
        setState("ready");
      } catch (err) {
        if (cancelled) return;
        if (timedOut) {
          fail("load timeout");
          return;
        }
        if (controller.signal.aborted) return;
        fail("load failed", err);
      } finally {
        clearTimeout(timeout);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      controller.abort();
      try {
        decoder?.free();
      } catch (err) {
        console.error("[CustomAudioPlayer] decoder cleanup:", err);
      }
    };
  }, [audioUrl, fail]);

  const stopTicker = useCallback(() => {
    if (intervalRef.current != null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const stopSource = useCallback(() => {
    const source = sourceRef.current;
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // já parado
      }
      source.disconnect();
      sourceRef.current = null;
    }
    stopTicker();
  }, [stopTicker]);

  const currentPosition = useCallback((): number => {
    const buffer = bufferRef.current;
    if (!buffer) return offsetRef.current;
    if (stateRef.current !== "playing") return offsetRef.current;
    // Usa o contexto que efetivamente iniciou esta reproducao, nao o
    // sharedContext atual - ele pode ter sido substituido nesse meio tempo
    // (voltou do background), e misturar relogios de contextos diferentes
    // produz uma posicao errada.
    const ctx = audioCtxRef.current;
    if (!ctx) return offsetRef.current;
    const pos =
      offsetRef.current +
      (ctx.currentTime - startedAtRef.current) * rateRef.current;
    return Math.min(pos, buffer.duration);
  }, []);

  // Chamado quando ESTE player é interrompido por outro começando a tocar.
  // Diferente de stopSource (que só mexe no audio), isto também sincroniza
  // o state do React pra "paused" com a posição real de quando parou —
  // sem isso o botão fica preso mostrando pause e a posição salva fica
  // errada (o bug que você reportou).
  const interruptPlayback = useCallback(() => {
    if (stateRef.current === "playing") {
      const pos = currentPosition();
      offsetRef.current = pos;
      setProgress(pos);
      setState("paused");
    }
    stopSource();
    if (activeStopper === interruptPlayback) {
      activeStopper = null;
    }
  }, [stopSource, currentPosition]);

  useEffect(() => {
    return () => {
      stopSource();
      if (activeStopper === interruptPlayback) {
        activeStopper = null;
      }
    };
  }, [stopSource, interruptPlayback]);

  const getBuffer = useCallback((): AudioBuffer | null => {
    if (bufferRef.current) return bufferRef.current;
    const decoded = decodedRef.current;
    if (!decoded) return null;
    const ctx = getSharedAudioContext();
    if (!ctx) {
      fail("audiocontext");
      return null;
    }
    try {
      const buffer = ctx.createBuffer(
        decoded.channelData.length,
        decoded.samplesDecoded,
        decoded.sampleRate,
      );
      decoded.channelData.forEach((channel, i) =>
        buffer.getChannelData(i).set(channel),
      );
      bufferRef.current = buffer;
      return buffer;
    } catch (err) {
      fail("buffer", err);
      return null;
    }
  }, [fail]);

  const startPlayback = useCallback(
    (fromSeconds: number) => {
      const buffer = getBuffer();
      if (!buffer) return;
      const ctx = getSharedAudioContext();
      if (!ctx) {
        fail("audiocontext");
        return;
      }

      stopActiveAudio(interruptPlayback);
      stopSource();

      (async () => {
        if (canResumeAudioContext(ctx.state)) {
          try {
            await ctx.resume();
          } catch (err) {
            console.error("[CustomAudioPlayer] resume failed:", err);
          }
        }

        if (ctx.state !== "running") {
          // Estado nao confiavel apos tentar resume() (comum depois de voltar
          // do background) - descarta pro proximo clique criar um contexto
          // novo, dentro do gesto dele, em vez de repetir a mesma falha.
          console.warn(
            "[CustomAudioPlayer] audiocontext unusable after resume attempt, discarding for next click",
          );
          if (isSharedAudioContext(ctx)) discardSharedContext();
          return;
        }

        try {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.playbackRate.value = rateRef.current;
          source.connect(ctx.destination);
          source.onended = () => {
            if (sourceRef.current !== source) return;
            stopSource();
            if (activeStopper === interruptPlayback) {
              activeStopper = null;
            }
            offsetRef.current = 0;
            setProgress(0);
            setState("ready");
          };

          offsetRef.current = fromSeconds;
          startedAtRef.current = ctx.currentTime;
          audioCtxRef.current = ctx;
          source.start(
            0,
            Math.min(fromSeconds, Math.max(buffer.duration - 0.01, 0)),
          );
          sourceRef.current = source;
          activeStopper = interruptPlayback;
          setState("playing");
        } catch (err) {
          stopSource();
          fail("playback", err);
          return;
        }

        intervalRef.current = setInterval(() => {
          setProgress(currentPosition());
        }, PROGRESS_TICK_MS);
      })();
    },
    [getBuffer, stopSource, interruptPlayback, currentPosition, fail],
  );

  const handlePlayPause = useCallback(() => {
    if (stateRef.current === "error") {
      setShowErrorHint(true);
      return;
    }
    unlockSharedAudioContext();
    if (stateRef.current === "loading") return;

    if (stateRef.current === "playing") {
      const pos = currentPosition();
      stopSource();
      if (activeStopper === interruptPlayback) {
        activeStopper = null;
      }
      offsetRef.current = pos;
      setProgress(pos);
      setState("paused");
      return;
    }

    if (!playFiredRef.current && externalId) {
      playFiredRef.current = true;
      onPlay?.(externalId);
    }

    const total = decodedRef.current
      ? decodedRef.current.samplesDecoded / decodedRef.current.sampleRate
      : 0;
    const from = offsetRef.current >= total - 0.05 ? 0 : offsetRef.current;
    startPlayback(from);
  }, [
    currentPosition,
    stopSource,
    interruptPlayback,
    externalId,
    onPlay,
    startPlayback,
  ]);

  const handleSeek = useCallback(
    (seconds: number) => {
      const total = duration;
      const clamped = Math.max(0, Math.min(seconds, total));
      offsetRef.current = clamped;
      setProgress(clamped);
      if (stateRef.current === "playing") startPlayback(clamped);
    },
    [duration, startPlayback],
  );

  const isLoading = state === "loading";
  const isError = state === "error";
  const filledBars =
    duration > 0 ? Math.round((progress / duration) * WAVEFORM_BARS) : 0;
  const showElapsed = state === "playing" || state === "paused";
  const displayTime = showElapsed ? progress : duration;
  const thumbLeft =
    duration > 0 ? Math.min(100, (progress / duration) * 100) : 0;

  return (
    <div
      className="flex w-full flex-col gap-1 py-1"
    >
      <div className={`flex items-center gap-3${isError ? " opacity-50" : ""}`}>
        <button
          type="button"
          {...buttonProps}
          onClick={() => {
            handlePlayPause();
            restoreFocus();
          }}
          disabled={isLoading}
          aria-label={state === "playing" ? t("pause") : t("play")}
          className="touch-target shrink-0 rounded-full p-1 transition-colors active:bg-foreground/10 disabled:opacity-60"
        >
          {isLoading ? (
            <Spinner className="border-current" />
          ) : state === "playing" ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="w-7 h-7 fill-current"
            >
              <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="w-7 h-7 fill-current"
            >
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        <div className="flex-1 relative h-6 min-w-0">
          <WaveformBars
            heights={waveform}
            barOpacity={(i) => (i < filledBars ? 0.85 : 0.3)}
            className="absolute inset-0 pointer-events-none"
          />
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.01}
            value={progress}
            disabled={isLoading || isError || duration === 0}
            {...sliderProps}
            onChange={(e) => handleSeek(Number(e.target.value))}
            onClick={restoreFocus}
            aria-label={t("audio_position_aria")}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
          />
          {duration > 0 && (
            <div
              className="absolute top-1/2 w-2 h-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current shadow pointer-events-none"
              style={{ left: `${thumbLeft}%` }}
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
      {translation && !isLoading && !isError && (
        <AudioRevealText
          label={revealLabel ?? t("translation_label")}
          text={translation}
          isUserBubble={isUserBubble}
        />
      )}
    </div>
  );
}
