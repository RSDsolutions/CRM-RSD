'use client';

import React from 'react';

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'code'; lang: string; content: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'hr' };

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^```/.test(trimmed)) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3 | 4,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: qLines });
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s|```|>|[-*+]\s|\d+\.\s|(-{3,}|\*{3,}|_{3,})$)/.test(lines[i].trim())
    ) {
      if (
        lines[i].trim().includes('|') &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      ) {
        break;
      }
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    }
  }

  return blocks;
}

function getTagTone(tag: string): string {
  const upper = tag.toUpperCase();
  if (upper.includes('CONFIRMADO') || upper.includes('VERIFICADO')) {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  }
  if (upper.includes('OBSERVADO')) {
    return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
  }
  if (upper.includes('HIPÓTESIS') || upper.includes('PENDIENTE')) {
    return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  }
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

function renderInline(text: string): React.ReactNode[] {
  const tokenRegex =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[(VERIFICADO|OBSERVADO EN CRM|CONFIRMADO POR FUNDADOR[^\]]*|HIPÓTESIS POR VALIDAR[^\]]*|PENDIENTE[^\]]*)\])/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      if (
        inner.startsWith('[') &&
        inner.endsWith(']') &&
        /VERIFICADO|OBSERVADO|CONFIRMADO|HIPÓTESIS|PENDIENTE/i.test(inner)
      ) {
        parts.push(
          <span
            key={key++}
            className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border mx-0.5 ${getTagTone(inner)}`}
          >
            {inner.slice(1, -1)}
          </span>
        );
      } else {
        parts.push(
          <code
            key={key++}
            className="px-1.5 py-0.5 rounded bg-slate-800/90 text-indigo-200 font-mono text-[12px] border border-slate-700/70"
          >
            {inner}
          </code>
        );
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-white">
          {renderInline(token.slice(2, -2))}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key++} className="italic text-slate-300">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('[') && token.endsWith(']')) {
      parts.push(
        <span
          key={key++}
          className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border mx-0.5 ${getTagTone(token)}`}
        >
          {token.slice(1, -1)}
        </span>
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function MarketingMarkdown({ content }: { content: string }) {
  const blocks = React.useMemo(() => parseMarkdownBlocks(content || ''), [content]);

  if (blocks.length === 0) {
    return <p className="text-xs text-slate-500">Sin contenido markdown registrado aún.</p>;
  }

  return (
    <div className="space-y-3.5 text-sm text-slate-300 leading-relaxed">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            if (block.level === 1) {
              return (
                <h2
                  key={idx}
                  className="text-lg font-bold text-white tracking-tight border-b border-slate-800 pb-2 pt-1"
                >
                  {renderInline(block.text)}
                </h2>
              );
            }
            if (block.level === 2) {
              return (
                <h3 key={idx} className="text-base font-bold text-white pt-2">
                  {renderInline(block.text)}
                </h3>
              );
            }
            if (block.level === 3) {
              return (
                <h4 key={idx} className="text-sm font-bold text-indigo-300 pt-1">
                  {renderInline(block.text)}
                </h4>
              );
            }
            return (
              <h5 key={idx} className="text-xs font-bold uppercase tracking-wider text-slate-400 pt-1">
                {renderInline(block.text)}
              </h5>
            );
          }

          case 'paragraph':
            return (
              <p key={idx} className="text-sm text-slate-300 leading-relaxed">
                {renderInline(block.text)}
              </p>
            );

          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-indigo-500/60 bg-indigo-500/5 rounded-r-xl px-4 py-2.5 space-y-1 text-slate-200 text-sm"
              >
                {block.lines.map((l, li) => (
                  <p key={li}>{renderInline(l)}</p>
                ))}
              </blockquote>
            );

          case 'ul':
            return (
              <ul key={idx} className="space-y-1.5 pl-4 list-disc marker:text-indigo-400">
                {block.items.map((item, ii) => {
                  const checkboxMatch = item.match(/^\[([ xX])\]\s+(.+)$/);
                  if (checkboxMatch) {
                    const checked = checkboxMatch[1].toLowerCase() === 'x';
                    return (
                      <li key={ii} className="list-none -ml-4 flex items-start gap-2">
                        <span
                          className={`mt-0.5 inline-flex w-4 h-4 rounded border items-center justify-center text-[10px] font-bold shrink-0 ${
                            checked
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                              : 'bg-slate-900 border-slate-700 text-slate-500'
                          }`}
                        >
                          {checked ? '✓' : ''}
                        </span>
                        <span className={checked ? 'text-slate-400 line-through' : 'text-slate-200'}>
                          {renderInline(checkboxMatch[2])}
                        </span>
                      </li>
                    );
                  }
                  return (
                    <li key={ii} className="text-sm text-slate-300">
                      {renderInline(item)}
                    </li>
                  );
                })}
              </ul>
            );

          case 'ol':
            return (
              <ol key={idx} className="space-y-1.5 pl-5 list-decimal marker:text-indigo-400 marker:font-semibold">
                {block.items.map((item, ii) => (
                  <li key={ii} className="text-sm text-slate-300">
                    {renderInline(item)}
                  </li>
                ))}
              </ol>
            );

          case 'code':
            return (
              <pre
                key={idx}
                className="overflow-x-auto rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-xs font-mono text-slate-200 leading-relaxed"
              >
                <code>{block.content}</code>
              </pre>
            );

          case 'table':
            return (
              <div
                key={idx}
                className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60"
              >
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/90 text-slate-300">
                      {block.headers.map((h, hi) => (
                        <th key={hi} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                          {renderInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {block.rows.map((row, ri) => (
                      <tr key={ri} className="hover:bg-slate-900/50 transition-colors">
                        {row.map((cell, ci) => (
                          <td key={ci} className="px-3 py-2.5 text-slate-300 align-top">
                            {renderInline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'hr':
            return <hr key={idx} className="border-slate-800/80 my-4" />;
        }
      })}
    </div>
  );
}
