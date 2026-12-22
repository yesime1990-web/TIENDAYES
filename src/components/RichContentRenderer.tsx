import React from 'react';
import type { RichContentBlock } from '../types';
import { isSafeLinkUrl, isSafeMediaUrl } from '../lib/format';
import { sanitizeFontFamilyName } from '../lib/typography';

interface RichContentRendererProps {
  blocks: RichContentBlock[];
  className?: string;
}

export const RichContentRenderer: React.FC<RichContentRendererProps> = ({
  blocks,
  className = '',
}) => {
  if (!blocks || blocks.length === 0) return null;

  return (
    <div className={`space-y-4 ${className}`}>
      {blocks.map((block) => {
        const style: React.CSSProperties = {
          fontFamily: block.fontFamily ? `"${sanitizeFontFamilyName(block.fontFamily)}", sans-serif` : undefined,
          color: block.color || undefined,
          fontSize: block.sizePx ? `${block.sizePx}px` : undefined,
          fontWeight: block.bold ? 700 : undefined,
          fontStyle: block.italic ? 'italic' : undefined,
          textAlign: block.align || undefined,
        };

        switch (block.type) {
          case 'heading':
            return (
              <h3 key={block.id} style={style} className="font-serif text-2xl text-[#1A1A1A] leading-tight">
                {block.text}
              </h3>
            );
          case 'subheading':
            return (
              <h4 key={block.id} style={style} className="text-[14px] tracking-[0.08em] uppercase text-[#4F4438] font-medium">
                {block.text}
              </h4>
            );
          case 'paragraph':
            return (
              <p key={block.id} style={style} className="text-[14px] leading-relaxed text-[#4F4438] whitespace-pre-line">
                {block.text}
              </p>
            );
          case 'list':
            return (
              <ul key={block.id} style={style} className="list-disc pl-5 space-y-1.5 text-[14px] text-[#4F4438]">
                {(block.items || []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            );
          case 'link': {
            if (!isSafeLinkUrl(block.url)) return null;
            const isExternal = block.url!.startsWith('http');
            return (
              <p key={block.id} style={style}>
                <a
                  href={block.url}
                  target={isExternal ? '_blank' : undefined}
                  rel={isExternal ? 'noopener noreferrer' : undefined}
                  className="text-[13px] underline underline-offset-4 text-[#1A1A1A] hover:text-[#C4512E]"
                >
                  {block.linkLabel || block.text || block.url}
                </a>
              </p>
            );
          }
          case 'image':
            if (!isSafeMediaUrl(block.url)) return null;
            return (
              <figure key={block.id} className="my-3">
                <img
                  src={block.url}
                  alt={block.alt || block.text || 'Imagen editorial YES'}
                  className="w-full max-h-96 object-cover border border-[#D8C1A3]"
                />
                {block.text && (
                  <figcaption className="mt-1.5 text-[11.5px] text-[#4F4438]">{block.text}</figcaption>
                )}
              </figure>
            );
          case 'divider':
            return <hr key={block.id} className="border-t border-[#D8C1A3] my-4" />;
          case 'callout':
            return (
              <div
                key={block.id}
                style={style}
                className="p-4 bg-[#EFE0C9] border-l-2 border-[#0B4D5C] text-[13.5px] leading-relaxed text-[#1A1A1A]"
              >
                {block.text}
              </div>
            );
          default:
            return null;
        }
      })}
    </div>
  );
};
