import { useEffect, useId, useRef, useState } from "react";
import { FileText, Pause, Play, Sparkles, VolumeX } from "lucide-react";
import type { AudioTranscription } from "../../types/audio";

export const voiceWave = [
  8, 14, 22, 12, 28, 34, 20, 12, 26, 18, 36, 24, 14, 30, 38, 22, 12, 20, 32, 26,
  16, 24, 12, 8,
];
export const voiceTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function AudioMessagePlayer({
  url,
  duration = 14,
  mine = false,
  transcription,
  transcriptionStatus,
}: {
  url?: string;
  duration?: number;
  mine?: boolean;
  transcription?: AudioTranscription;
  transcriptionStatus?: "pending" | "failed";
}) {
  const transcriptId = useId();
  const [transcriptVisible, setTranscriptVisible] = useState(false);
  const normalizedUrl = url?.trim() || "";
  const hasUrl = normalizedUrl.length > 0;

  const fallbackTotal =
    Number.isFinite(duration) && duration > 0 ? duration : 14;
  const audio = useRef<HTMLAudioElement>(null);
  const request = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [unavailable, setUnavailable] = useState(!hasUrl);
  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [speed, setSpeed] = useState(1);

  const total = mediaDuration ?? fallbackTotal;

  useEffect(() => {
    const element = audio.current;
    setPlaying(false);
    setUnavailable(!hasUrl);
    setMediaDuration(null);
    setTranscriptVisible(false);
    setElapsed(0);
    return () => {
      request.current += 1;
      element?.pause();
    };
  }, [hasUrl, normalizedUrl, fallbackTotal]);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed, normalizedUrl]);

  const toggle = async () => {
    const element = audio.current;
    if (!hasUrl || unavailable || !element) return;

    const token = ++request.current;
    if (playing) {
      setPlaying(false);
      element.pause();
      return;
    }

    if (elapsed >= total) {
      setElapsed(0);
      element.currentTime = 0;
    }

    try {
      element.playbackRate = speed;
      await element.play();
      if (request.current !== token) {
        element.pause();
        return;
      }
      setPlaying(true);
    } catch {
      if (request.current === token) {
        setPlaying(false);
        setUnavailable(true);
      }
    }
  };

  const handleSeek = (e: React.MouseEvent<SVGSVGElement>) => {
    if (unavailable || !audio.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const newTime = ratio * total;
    setElapsed(newTime);
    if (Number.isFinite(audio.current.duration) && audio.current.duration > 0) {
      audio.current.currentTime = Math.min(newTime, audio.current.duration);
    }
  };

  return (
    <div className={`voice-player ${mine ? "voice-player-mine" : ""}`}>
      {hasUrl && (
        <audio
          ref={audio}
          src={normalizedUrl}
          preload="metadata"
          onLoadedMetadata={() => {
            const dur = audio.current?.duration;
            if (dur && Number.isFinite(dur) && dur > 0) {
              setMediaDuration(dur);
            }
          }}
          onTimeUpdate={() => {
            if (!audio.current) return;
            const current = audio.current.currentTime;
            setElapsed(Math.min(total, current));
          }}
          onEnded={() => {
            setElapsed(total);
            setPlaying(false);
          }}
          onPause={() => {
            setPlaying(false);
          }}
          onError={() => {
            audio.current?.pause();
            setPlaying(false);
            setUnavailable(true);
          }}
        />
      )}
      <button
        type="button"
        className="voice-play"
        disabled={unavailable}
        onClick={() => void toggle()}
        aria-label={
          unavailable
            ? "Message vocal indisponible"
            : playing
              ? "Mettre en pause"
              : "Écouter la note vocale"
        }
      >
        {unavailable ? (
          <VolumeX size={18} />
        ) : playing ? (
          <Pause size={18} fill="currentColor" />
        ) : (
          <Play size={18} fill="currentColor" />
        )}
      </button>
      <div className="voice-track">
        <svg
          viewBox="0 0 144 40"
          className="voice-wave"
          role="slider"
          aria-label="Position dans la note vocale"
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round(elapsed)}
          aria-disabled={unavailable}
          tabIndex={unavailable ? -1 : 0}
          style={{
            cursor: unavailable ? "not-allowed" : "pointer",
            opacity: unavailable ? 0.5 : 1,
          }}
          onClick={handleSeek}
        >
          {voiceWave.map((height, index) => (
            <rect
              key={index}
              x={index * 6}
              y={(40 - height) / 2}
              width="3"
              height={height}
              rx="1.5"
              className={
                !unavailable && index / voiceWave.length < elapsed / total
                  ? "played"
                  : ""
              }
            />
          ))}
        </svg>
        <span className="voice-time">
          {voiceTime(elapsed)} / {voiceTime(total)}
        </span>
      </div>
      <button
        type="button"
        className="voice-speed"
        disabled={unavailable}
        aria-label={`Vitesse de lecture : ${speed}x`}
        onClick={() =>
          setSpeed((current) => (current === 1 ? 1.5 : current === 1.5 ? 2 : 1))
        }
      >
        {speed}x
      </button>
      {unavailable && (
        <small className="voice-fallback" role="status">
          Message vocal indisponible (fichier audio absent)
        </small>
      )}
      <button
        type="button"
        className="voice-transcript-toggle"
        aria-expanded={transcriptVisible}
        aria-controls={transcriptId}
        onClick={() => setTranscriptVisible((visible) => !visible)}
      >
        <FileText size={16} />
        {transcriptVisible
          ? "Masquer la transcription"
          : "Afficher la transcription"}
      </button>
      <div
        id={transcriptId}
        hidden={!transcriptVisible}
        className={transcriptVisible ? "voice-transcript" : undefined}
      >
        {transcriptVisible &&
          (transcription?.text.trim() ? (
            <>
              <p dir="auto">{transcription.text}</p>
              <small>
                <Sparkles size={12} /> Retranscription automatique Whisper
              </small>
              <small>
                Peut contenir des erreurs. Vérifiez les informations dans
                l’audio.
              </small>
            </>
          ) : (
            <p role="status">
              {transcriptionStatus === "pending"
                ? "Transcription en cours de traitement…"
                : "Transcription indisponible pour cette note vocale."}
            </p>
          ))}
      </div>
    </div>
  );
}
