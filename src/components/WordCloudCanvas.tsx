import React, { useMemo, useRef } from "react";
import { Volume2 } from "lucide-react";
import { StudyAudioController } from "../core/audio/studyAudioController";
import type { WordMedia } from "../services/tauriApi";

interface WordCloudCanvasProps {
  words: WordMedia[];
  emptyText: string;
}

export const WordCloudCanvas: React.FC<WordCloudCanvasProps> = ({ words, emptyText }) => {
  const audioRef = useRef<StudyAudioController | null>(null);

  const displayWords = useMemo(() => {
    return words.slice(0, 28).map((w, idx) => {
      const weight = 13 + ((w.topicId + idx * 7) % 10);
      const tone = idx % 3 === 0 ? "primary" : idx % 3 === 1 ? "secondary" : "tertiary";
      return { item: w, fontSize: weight, tone };
    });
  }, [words]);

  const handlePlay = (media: WordMedia) => {
    if (!audioRef.current) audioRef.current = new StudyAudioController();
    audioRef.current.playUrl(media.m4aAudioPath || media.amrAudioPath);
  };

  if (displayWords.length === 0) {
    return (
      <div
        style={{
          padding: "28px 16px",
          textAlign: "center",
          color: "var(--md-on-surface-variant)",
          fontSize: 13,
        }}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 10,
        alignItems: "center",
        justifyContent: "center",
        padding: "14px 8px",
        minHeight: 140,
      }}
    >
      {displayWords.map(({ item, fontSize, tone }) => {
        const bg =
          tone === "primary"
            ? "var(--md-primary-container)"
            : tone === "secondary"
              ? "var(--md-secondary-container)"
              : "var(--md-tertiary-container)";
        const fg =
          tone === "primary"
            ? "var(--md-on-primary-container)"
            : tone === "secondary"
              ? "var(--md-on-secondary-container)"
              : "var(--md-on-tertiary-container)";
        return (
          <button
            key={item.topicId}
            type="button"
            onClick={() => handlePlay(item)}
            title={`${item.word} — ${item.wordMeanCn}`}
            style={{
              border: "none",
              background: bg,
              color: fg,
              fontSize,
              fontWeight: 700,
              padding: "6px 14px",
              borderRadius: "var(--md-radius-pill)",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>{item.word}</span>
            {(item.m4aAudioPath || item.amrAudioPath) && <Volume2 size={12} />}
          </button>
        );
      })}
    </div>
  );
};
