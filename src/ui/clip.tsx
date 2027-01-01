import { useEffect, useRef, useState } from 'preact/hooks';

/** Recordings of the games, so that everybody sees at once what they are about. */

export type GameId = 'turn-tide' | 'scramble-tunnel' | 'case-rush';

/** The Android app only brings the wide recordings along, so that it stays small. */
const HAS_TALL = import.meta.env.MODE !== 'android';
const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');

interface ClipProps {
  game: GameId;
  shape: 'wide' | 'tall';
  /** Only one plays at a time, so that the page stays calm. */
  isPlaying?: boolean;
  /** Starts over at the end. Otherwise `onEnd` hears about it. */
  isLooping?: boolean;
  onEnd?: () => void;
}

/** A still picture that starts to move once it may. */
export function Clip({ game, shape, isPlaying = true, isLooping = true, onEnd }: ClipProps) {
  const element = useRef<HTMLVideoElement>(null);
  const [isVisible, setVisible] = useState(false);
  const file = `/games/${game}-${HAS_TALL ? shape : 'wide'}`;

  useEffect(() => {
    const video = element.current;
    if (!video) return;
    if (!isPlaying) return video.pause();
    // Until its first picture is there, a video is black.
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(() => setVisible(true));
    else setVisible(true);
    // The browser may refuse, for example to save power. Then the still picture stays.
    void video.play().catch(() => {});
  }, [isPlaying, file]);

  useEffect(() => {
    const video = element.current;
    return () => {
      if (!video) return;
      // Without this, a video goes on where nobody can see it.
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [file]);

  return (
    <div class="clip" aria-hidden="true">
      <img src={`${file}.webp`} alt="" />
      {!calm?.matches && <video key={file} ref={element} src={`${file}.mp4`} data-visible={isVisible} muted playsInline loop={isLooping} preload="none" onEnded={onEnd} />}
    </div>
  );
}
