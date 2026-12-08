import React, { useEffect, useRef, useState } from 'react';

interface ScrambleTextProps {
  text: string;
  reducedMotion: boolean;
  className?: string;
}

const CYPHER_GLYPHS = '0123456789ABCDEF#%+*';

export const ScrambleText: React.FC<ScrambleTextProps> = ({
  text,
  reducedMotion,
  className,
}) => {
  const [displayed, setDisplayed] = useState(text);
  const isFirstMount = useRef(true);

  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      setDisplayed(text);
      return;
    }

    if (reducedMotion) {
      setDisplayed(text);
      return;
    }

    let frame = 0;
    const totalFrames = 14;
    const intervalMs = 22;

    const timer = window.setInterval(() => {
      frame++;
      const progress = frame / totalFrames;
      const revealCount = Math.floor(text.length * progress);

      if (frame >= totalFrames) {
        setDisplayed(text);
        window.clearInterval(timer);
        return;
      }

      let next = '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (i < revealCount || ch === ' ' || ch === ':' || ch === ',') {
          next += ch;
        } else if (i < revealCount + 8) {
          next += CYPHER_GLYPHS[(i + frame * 3) % CYPHER_GLYPHS.length];
        } else {
          next += ch;
        }
      }
      setDisplayed(next);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [text, reducedMotion]);

  return <span className={className}>{displayed}</span>;
};
