import React from 'react';
import { ExternalLink } from 'lucide-react';
import { normalizePortalUrl, OFFICIAL_HOST_RE_SOURCE, safeHostname } from '../lib/officialLinks';

interface MessageContentProps {
  text: string;
}

const INLINE_TOKEN_RE = new RegExp(
  `(\\[[^\\]]+\\]\\((?:https?:\\/\\/[^\\s)]+|(?:[a-z0-9-]+\\.)+(?:gov\\.in|nic\\.in|in|com)[^\\s)]*)\\)|\\*\\*[^*]+\\*\\*|https?:\\/\\/[^\\s)>,"'\`*]+|\\b${OFFICIAL_HOST_RE_SOURCE}(?:\\/[^\\s),.;<>*"'\`]*)?)`,
  'gi'
);

function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let tokenIndex = 0;

  // Use a local regex instance so recursive calls inside **bold** never clobber lastIndex
  const regex = new RegExp(INLINE_TOKEN_RE.source, 'gi');
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <React.Fragment key={`${keyPrefix}-t-${tokenIndex++}`}>
          {line.slice(lastIndex, match.index)}
        </React.Fragment>
      );
    }

    const token = match[0];

    // 1. Markdown link: [Label](url)
    const mdMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (mdMatch) {
      const href = normalizePortalUrl(mdMatch[2]);
      const cleanLabel = mdMatch[1].replace(/^\*+|\*+$/g, '').trim();
      if (href) {
        const displayLabel = /^https?:\/\//i.test(cleanLabel) ? safeHostname(href) : cleanLabel;
        parts.push(
          <a
            key={`${keyPrefix}-md-${tokenIndex++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#0f5257] underline underline-offset-2 hover:text-[#c96a1b] break-words"
          >
            {displayLabel}
            <ExternalLink className="w-3 h-3 inline shrink-0" aria-hidden="true" />
          </a>
        );
      } else {
        parts.push(<React.Fragment key={`${keyPrefix}-mt-${tokenIndex++}`}>{cleanLabel || mdMatch[1]}</React.Fragment>);
      }
      lastIndex = match.index + token.length;
      continue;
    }

    // 2. Bold text: **bold** (may contain a nested markdown link like **[Label](url)**)
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      const inner = token.slice(2, -2);
      const bKey = `${keyPrefix}-b-${tokenIndex++}`;
      parts.push(
        <strong key={bKey} className="font-semibold text-[#1c1917]">
          {renderInline(inner, bKey)}
        </strong>
      );
      lastIndex = match.index + token.length;
      continue;
    }

    // 3. Full URL or bare official government/DISCOM domain
    const cleaned = token.replace(/[.,;:)\]]+$/, '');
    const trailing = token.slice(cleaned.length);
    const href = normalizePortalUrl(cleaned);
    if (href) {
      const displayUrl = safeHostname(href);
      const labelToShow = /apepdcl\.in|meeseva\.gov\.in|meeseva\.ap\.gov\.in|src_trans_int|epds2?\.ap\.gov\.in|aepds\.ap\.gov\.in|civilsupplies\.ap\.gov\.in|swarnapanchayat\.ap\.gov\.in|gsws\.ap\.gov\.in|sgsw\.ap\.gov\.in|pgrs\.ap\.gov\.in/i.test(cleaned)
        ? displayUrl
        : cleaned;
      parts.push(
        <React.Fragment key={`${keyPrefix}-u-${tokenIndex++}`}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 font-medium text-[#0f5257] underline underline-offset-2 hover:text-[#c96a1b] break-all"
          >
            {labelToShow}
            <ExternalLink className="w-3 h-3 inline shrink-0" aria-hidden="true" />
          </a>
          {trailing}
        </React.Fragment>
      );
    } else {
      parts.push(<React.Fragment key={`${keyPrefix}-r-${tokenIndex++}`}>{token}</React.Fragment>);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    parts.push(
      <React.Fragment key={`${keyPrefix}-end`}>
        {line.slice(lastIndex)}
      </React.Fragment>
    );
  }

  return parts;
}

export function MessageContent({ text }: MessageContentProps) {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; text: string }> = [];

  const flushList = (keySuffix: number) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const items = listItems;
    listItems = [];
    if (isOrdered) {
      blocks.push(
        <ol key={`ol-${keySuffix}`} className="my-2 ml-5 list-decimal space-y-1.5 text-[15px]">
          {items.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item.text, `ol-${keySuffix}-${i}`)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`ul-${keySuffix}`} className="my-2 ml-5 list-disc space-y-1.5 text-[15px]">
          {items.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item.text, `ul-${keySuffix}-${i}`)}
            </li>
          ))}
        </ul>
      );
    }
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)/);
    if (headingMatch) {
      flushList(idx);
      blocks.push(
        <h4 key={`h-${idx}`} className="mt-3 mb-1.5 font-semibold text-[#0f5257] text-[15px]">
          {renderInline(headingMatch[1], `h-${idx}`)}
        </h4>
      );
      return;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.+)/);
    if (orderedMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: true, text: orderedMatch[1] });
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)/);
    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: false, text: bulletMatch[1] });
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="my-1.5 text-[15px] leading-[1.72]">
        {renderInline(line, `p-${idx}`)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="space-y-0.5 text-[#1c1917] break-words">{blocks}</div>;
}
