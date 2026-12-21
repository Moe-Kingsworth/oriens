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
}: MediaVisualProps) {
  const url = useMediaUrl(mediaId ?? null);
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
        className={className}
        src={url}
        autoPlay
        loop
        muted
        playsInline
        aria-label={alt || undefined}
      />
    );
  }
  return <img className={className} src={url} alt={alt} draggable={false} />;
}
