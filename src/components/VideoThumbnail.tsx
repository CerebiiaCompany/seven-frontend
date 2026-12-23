import { useEffect, useRef, useState } from "react";
import { FileVideo } from "lucide-react";

/** Segundo del que sale el fotograma (el primero suele ser negro). */
const FRAME_SECOND = 1;
const MAX_WIDTH = 960;

/** Corta la descarga: quitar el <video> del DOM no basta para que el navegador pare. */
function stopLoading(video: HTMLVideoElement) {
  video.removeAttribute("src");
  video.load();
}

/**
 * Miniatura decorativa de un video, sin pedir nada hasta que está cerca de
 * verse. En cuanto hay un fotograma lo copia a un canvas y suelta el video: con
 * `preload="metadata"` solo, el navegador seguía bajando decenas de MB. El
 * ícono queda detrás: se ve mientras carga, sin URL o si no se puede leer.
 */
export function VideoThumbnail({ src }: { src: string | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"waiting" | "loading" | "captured" | "failed">("waiting");

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setStatus("loading");
        observer.disconnect();
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (video) stopLoading(video);
    };
  }, [status]);

  const capture = (video: HTMLVideoElement) => {
    const canvas = canvasRef.current;
    if (!canvas || video.seeking) return;
    // Solo audio o códec de imagen no soportado.
    if (!video.videoWidth) return setStatus("failed");
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
    canvas.width = video.videoWidth * scale;
    canvas.height = video.videoHeight * scale;
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    setStatus("captured");
  };

  return (
    <div
      ref={containerRef}
      aria-hidden
      onContextMenu={(e) => e.preventDefault()}
      className="absolute inset-0 bg-zinc-900"
    >
      <FileVideo className="absolute bottom-[8%] left-[5%] h-[14%] min-h-4 w-auto text-zinc-500" strokeWidth={1.5} />
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 h-full w-full object-cover ${status === "captured" ? "" : "invisible"}`}
      />
      {src && status === "loading" && (
        <video
          ref={videoRef}
          // El fragmento no viaja al servidor: no afecta la redirección ni la firma de S3.
          src={`${src}#t=${FRAME_SECOND}`}
          muted
          playsInline
          preload="metadata"
          tabIndex={-1}
          disablePictureInPicture
          disableRemotePlayback
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          onLoadedMetadata={({ currentTarget: video }) => {
            if (video.duration <= FRAME_SECOND) video.currentTime = video.duration / 2;
          }}
          onLoadedData={(e) => capture(e.currentTarget)}
          onSeeked={(e) => capture(e.currentTarget)}
          onError={() => setStatus("failed")}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/30 to-transparent" />
    </div>
  );
}
