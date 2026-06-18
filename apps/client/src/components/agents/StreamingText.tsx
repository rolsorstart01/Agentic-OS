'use client';
import { useEffect, useRef } from 'react';

interface Props {
  text: string;
  isStreaming: boolean;
  className?: string;
}

export function StreamingText({ text, isStreaming, className }: Props) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [text]);

  return (
    <div className={className}>
      <pre className="whitespace-pre-wrap font-sans text-sm text-slate-200 leading-relaxed">
        {text}
        {isStreaming && (
          <span className="inline-block w-0.5 h-4 bg-brand-400 ml-0.5 animate-pulse" />
        )}
      </pre>
      <div ref={endRef} />
    </div>
  );
}
