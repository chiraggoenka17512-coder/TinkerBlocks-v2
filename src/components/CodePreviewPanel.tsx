import { useState, type ReactNode } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';

interface CodePreviewPanelProps {
  cppCode: string;
  boardLabel: string;
}

function highlightCppLine(line: string): ReactNode {
  const commentIdx = line.indexOf('//');
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : '';

  const tokens = codePart.split(
    /(\b(?:void|int|long|unsigned|for|if|else|return|Servo|Serial|#include)\b|\b(?:setup|loop|pinMode|digitalWrite|digitalRead|analogWrite|analogRead|delay|delayMicroseconds|pulseIn|readUltrasonicCm|write|attach|begin|print|println|tone|noTone|constrain|map|random|randomSeed)\b|\b(?:HIGH|LOW|OUTPUT|INPUT|INPUT_PULLUP|A0|A1|A2|A3|A4|A5|true|false)\b|\b\d+(?:\.\d+)?\b|<Servo\.h>)/g,
  );

  return (
    <>
      {tokens.map((token, idx) => {
        if (!token) return null;
        if (/^(void|int|long|unsigned|for|if|else|return|Servo|Serial|#include)$/.test(token)) {
          return (
            <span key={idx} className="text-[#F59E0B] font-medium">
              {token}
            </span>
          );
        }
        if (
          /^(setup|loop|pinMode|digitalWrite|digitalRead|analogWrite|analogRead|delay|delayMicroseconds|pulseIn|readUltrasonicCm|write|attach|begin|print|println|tone|noTone|constrain|map|random|randomSeed)$/.test(
            token,
          )
        ) {
          return (
            <span key={idx} className="text-[#38BDF8]">
              {token}
            </span>
          );
        }
        if (/^(HIGH|LOW|OUTPUT|INPUT|INPUT_PULLUP|A0|A1|A2|A3|A4|A5|true|false)$/.test(token)) {
          return (
            <span key={idx} className="text-[#34D399] font-medium">
              {token}
            </span>
          );
        }
        if (/^\d+(?:\.\d+)?$/.test(token)) {
          return (
            <span key={idx} className="text-[#FB923C]">
              {token}
            </span>
          );
        }
        if (token === '<Servo.h>') {
          return (
            <span key={idx} className="text-[#A7F3D0]">
              {token}
            </span>
          );
        }
        return (
          <span key={idx} className="text-[#E2E8F0]">
            {token}
          </span>
        );
      })}
      {commentPart && <span className="text-[#64748B] italic">{commentPart}</span>}
    </>
  );
}

export function CodePreviewPanel({ cppCode, boardLabel }: CodePreviewPanelProps) {
  const [copied, setCopied] = useState(false);
  const lines = cppCode.split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cppCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#1E293B] text-[#E2E8F0]">
      {/* Code Bar with One-Click Copy */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-[#0F172A] border-b border-[#334155]">
        <div className="flex items-center gap-2 text-xs text-[#94A3B8] min-w-0">
          <FileCode2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
          <span className="font-mono font-semibold text-[#F8FAFC] whitespace-nowrap">
            sketch.ino
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{boardLabel}</span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-semibold bg-[#1E293B] hover:bg-[#334155] border border-[#334155] text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#34D399]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Read-Only Code Scrollable Surface */}
      <div className="flex-1 overflow-auto p-3 font-mono text-[12.5px] leading-[1.55] select-text">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-[#334155]/35">
                <td className="pr-3 text-right text-[#64748B] select-none tabular-nums w-7 align-top">
                  {idx + 1}
                </td>
                <td className="whitespace-pre font-mono">{highlightCppLine(line)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
