import { useEffect, useRef } from 'react';
import { useMediaUrl } from '../../lib/media';
import { Icon } from '../ui/Icon';

interface MediaVisualProps {
  mediaId: string | undefined | null;
  mime?: string;
  className?: string;
  alt?: string;
  /** Render as a video when the MIME type indicates video. */
  allowVideo?: boolean;
  fallbackIcon?: boolean;
  /** Background video playback speed (1 = normal). */
  playbackRate?: number;
  /** Background video looping (default true). */
  loop?: boolean;
}

/**
 * Displays an image or video from the local media library using an object
 * URL (or the relay media cache in an OBS Browser Source).
 */
export function MediaVisual({
  mediaId,
  mime = '',
  className,
  alt = '',
  allowVideo = true,
  fallbackIcon = false,
  playbackRate = 1,
  loop = true,
}: MediaVisualProps) {
  const url = useMediaUrl(mediaId ?? null);
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const rate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
    video.playbackRate = rate;
    video.loop = loop;
    const apply = () => {
      try {
        video.playbackRate = rate;
      } catch {
        /* ignore */
      }
    };
    video.addEventListener('loadedmetadata', apply);
    video.addEventListener('play', apply);
    return () => {
      video.removeEventListener('loadedmetadata', apply);
      video.removeEventListener('play', apply);
    };
  }, [playbackRate, loop, url]);
  if (!url) {
    if (!fallbackIcon) return null;
    return (
      <div className={`media-fallback ${className ?? ''}`} aria-hidden="true">
        <Icon name="image" size={28} />
      </div>
    );
  }
  const isVideo = allowVideo && mime.startsWith('video/');
  if (isVideo) {
    return (
      <video
        ref={videoRef}
        className={className}
        src={url}
        autoPlay
        loop={loop}
        muted
        playsInline
        aria-label={alt || undefined}
      />
    );
  }
  return <img className={className} src={url} alt={alt} draggable={false} />;
}
