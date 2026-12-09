import { useEffect, useMemo, useRef, type KeyboardEvent, type UIEvent } from 'react';
import { getLineNumberFromCharOffset } from '../engine/jsonLineLocator';

export interface JsonLineRangeHighlight {
  startLine: number;
  endLine: number;
}

export interface JsonJumpTarget {
  startLine: number;
  endLine: number;
  startChar?: number;
  endChar?: number;
  nonce: number;
}

interface JsonCodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  highlightRange?: JsonLineRangeHighlight | null;
  jumpTarget?: JsonJumpTarget | null;
  errorLine?: number | null;
  onCursorLineChange?: (lineNumber: number) => void;
  onShortcutApply?: () => void;
  className?: string;
}

const LINE_HEIGHT_PX = 20;
const TOP_PADDING_PX = 12;

export default function JsonCodeEditor({
  value,
  onChange,
  highlightRange = null,
  jumpTarget = null,
  errorLine = null,
  onCursorLineChange,
  onShortcutApply,
  className = 'h-[540px]',
}: JsonCodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const lineCount = useMemo(() => {
    if (!value) return 1;
    let count = 1;
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) === 10) count++;
    }
    return count;
  }, [value]);

  const lineNumbers = useMemo(() => {
    const arr = new Array<number>(lineCount);
    for (let i = 0; i < lineCount; i++) arr[i] = i + 1;
    return arr;
  }, [lineCount]);

  const syncScrollPositions = (top: number) => {
    if (gutterRef.current) gutterRef.current.scrollTop = top;
    if (backdropRef.current) backdropRef.current.scrollTop = top;
  };

  const handleScroll = (e: UIEvent<HTMLTextAreaElement>) => {
    syncScrollPositions(e.currentTarget.scrollTop);
  };

  const reportCursorLine = () => {
    if (!onCursorLineChange || !textareaRef.current) return;
    const pos = textareaRef.current.selectionStart ?? 0;
    onCursorLineChange(getLineNumberFromCharOffset(value, pos));
  };

  // Auto-scroll and focus/select when 3D mesh click or quick-jump updates jumpTarget
  useEffect(() => {
    if (!jumpTarget) return;
    const ta = textareaRef.current;
    if (!ta) return;

    const targetTop = Math.max(
      0,
      TOP_PADDING_PX + (jumpTarget.startLine - 1) * LINE_HEIGHT_PX - ta.clientHeight * 0.24,
    );
    ta.scrollTop = targetTop;
    syncScrollPositions(targetTop);

    if (typeof jumpTarget.startChar === 'number') {
      const start = Math.max(0, Math.min(jumpTarget.startChar, value.length));
      const end =
        typeof jumpTarget.endChar === 'number'
          ? Math.max(start, Math.min(jumpTarget.endChar, value.length))
          : start;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(start, end);
      // Re-apply scrollTop after setSelectionRange so browser doesn't snap to bottom of block
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.scrollTop = targetTop;
          syncScrollPositions(targetTop);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTarget?.nonce]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onShortcutApply?.();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        ta.setSelectionRange(start + 2, start + 2);
      });
    }
  };

  const handleGutterLineClick = (lineNum: number) => {
    onCursorLineChange?.(lineNum);
    const ta = textareaRef.current;
    if (!ta) return;
    let offset = 0;
    let curLine = 1;
    while (offset < value.length && curLine < lineNum) {
      if (value.charCodeAt(offset) === 10) curLine++;
      offset++;
    }
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(offset, offset);
  };

  const highlightBandTop =
    highlightRange !== null
      ? TOP_PADDING_PX + (highlightRange.startLine - 1) * LINE_HEIGHT_PX
      : 0;
  const highlightBandHeight =
    highlightRange !== null
      ? Math.max(1, highlightRange.endLine - highlightRange.startLine + 1) * LINE_HEIGHT_PX
      : 0;

  const errorBandTop =
    errorLine !== null ? TOP_PADDING_PX + (errorLine - 1) * LINE_HEIGHT_PX : 0;

  const contentTotalHeight = TOP_PADDING_PX * 2 + lineCount * LINE_HEIGHT_PX;

  return (
    <div
      className={`relative flex bg-[#11141B] border border-[#242B38] focus-within:border-[#E59A3C] rounded-xl overflow-hidden ${className}`}
    >
      {/* Synchronized Line-Number Gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-12 shrink-0 bg-[#0D1016] border-r border-[#1E2430] overflow-hidden select-none text-right font-mono-tabular text-[11px]"
        style={{ paddingTop: `${TOP_PADDING_PX}px`, paddingBottom: `${TOP_PADDING_PX}px` }}
      >
        {lineNumbers.map((num) => {
          const isHighlighted =
            highlightRange !== null &&
            num >= highlightRange.startLine &&
            num <= highlightRange.endLine;
          const isErr = errorLine !== null && num === errorLine;
          return (
            <button
              key={num}
              type="button"
              tabIndex={-1}
              onClick={() => handleGutterLineClick(num)}
              className={`block w-full pr-2.5 text-right transition-colors cursor-pointer ${
                isErr
                  ? 'bg-[#5B252C]/55 text-[#FCA5A5] font-semibold'
                  : isHighlighted
                    ? 'bg-[#E59A3C]/22 text-[#FBBF24] font-semibold'
                    : 'text-[#556074] hover:text-[#9AA6B8]'
              }`}
              style={{ height: `${LINE_HEIGHT_PX}px`, lineHeight: `${LINE_HEIGHT_PX}px` }}
            >
              {num}
            </button>
          );
        })}
      </div>

      {/* Synchronized Highlight Backdrop + Transparent Editable Textarea */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden">
        <div
          ref={backdropRef}
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden pointer-events-none"
        >
          <div className="relative w-full" style={{ height: `${contentTotalHeight}px` }}>
            {highlightRange !== null && (
              <div
                className="absolute left-0 right-0 bg-[#E59A3C]/14 border-y border-[#E59A3C]/35"
                style={{
                  top: `${highlightBandTop}px`,
                  height: `${highlightBandHeight}px`,
                }}
              />
            )}
            {errorLine !== null && (
              <div
                className="absolute left-0 right-0 bg-[#EF4444]/18 border-y border-[#EF4444]/45"
                style={{
                  top: `${errorBandTop}px`,
                  height: `${LINE_HEIGHT_PX}px`,
                }}
              />
            )}
          </div>
        </div>

        <textarea
          ref={textareaRef}
          spellCheck={false}
          wrap="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          onClick={reportCursorLine}
          onKeyUp={reportCursorLine}
          onKeyDown={handleKeyDown}
          className="relative z-10 w-full h-full bg-transparent px-3 font-mono-tabular text-[12px] text-[#DCE4F0] caret-[#FBBF24] selection:bg-[#E59A3C]/30 focus:outline-none resize-none overflow-auto whitespace-pre"
          style={{
            lineHeight: `${LINE_HEIGHT_PX}px`,
            paddingTop: `${TOP_PADDING_PX}px`,
            paddingBottom: `${TOP_PADDING_PX}px`,
          }}
        />
      </div>
    </div>
  );
}
