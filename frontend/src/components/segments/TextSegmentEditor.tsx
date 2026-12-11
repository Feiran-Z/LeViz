import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { emptyRichTextDoc } from '../../domain/lesson';
import { isSafeLinkHref } from '../../domain/links';
import {
  RICH_TEXT_HEADING_LEVELS,
  plainTextToHtml,
  richTextStats,
} from '../../domain/richText';
import type { RichTextDoc, TextSegment } from '../../domain/types';
import { registerFlush } from '../../lib/flushRegistry';
import { redoLesson, undoLesson } from '../../hooks/useUndoRedo';
import { useLessonStore } from '../../stores/lessonStore';
import { useUiStore } from '../../stores/uiStore';
import { Icon } from '../ui/Icons';
import { EngagementBar } from '../engagement/EngagementBar';
import { SegmentHeader } from './SegmentHeader';

const COMMIT_DELAY_MS = 350;

/**
 * Rich-text segment editor. StarterKit is narrowed to the allowed set:
 * bold, italic, headings, lists, and links — nothing else.
 */
export function TextSegmentEditor({ segment }: { segment: TextSegment }) {
  const updateSegment = useLessonStore((state) => state.updateSegment);
  const notify = useUiStore((state) => state.notify);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkHref, setLinkHref] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const linkRootRef = useRef<HTMLDivElement | null>(null);

  const pending = useRef<RichTextDoc | null>(null);
  const lastCommitted = useRef<RichTextDoc | null | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);

  const flush = () => {
    if (!pending.current) return;
    window.clearTimeout(timer.current);
    lastCommitted.current = pending.current;
    updateSegment(segment.id, { content: pending.current });
    pending.current = null;
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const cancelPending = () => {
    if (timer.current) window.clearTimeout(timer.current);
    pending.current = null;
  };

  const editor = useEditor({
    immediatelyRender: true,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        undoRedo: false,
        heading: { levels: [...RICH_TEXT_HEADING_LEVELS] as Array<1 | 2 | 3> },
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          isAllowedUri: (url: string) => isSafeLinkHref(url),
        },
      }),
      Placeholder.configure({
        placeholder: 'Write the lesson text…',
        emptyEditorClass: 'is-editor-empty',
      }),
    ],
    content: (segment.content ?? emptyRichTextDoc()) as unknown as JSONContent,
    editorProps: {
      attributes: {
        class: 'lesson-editor',
        'aria-label': 'Lesson text',
      },
    },
    onUpdate: ({ editor: instance }) => {
      pending.current = instance.getJSON() as unknown as RichTextDoc;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => flushRef.current(), COMMIT_DELAY_MS);
    },
  });

  // Let a route change or page hide flush this editor before it unmounts.
  useEffect(() => registerFlush(() => flushRef.current()), []);

  // Flush debounced edits when the segment closes.
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
      flushRef.current();
    },
    [],
  );

  const applyContent = (content: RichTextDoc | null) => {
    if (!editor) return;
    const target = content ?? emptyRichTextDoc();
    if (JSON.stringify(editor.getJSON()) === JSON.stringify(target)) {
      lastCommitted.current = content;
      return;
    }
    // An external change supersedes any debounced local commit.
    cancelPending();
    const { from, to } = editor.state.selection;
    editor.commands.setContent(target as unknown as JSONContent, { emitUpdate: false });
    // The editor now shows this content; remember it so a later undo/redo that
    // returns to it is not mistaken for an already-applied self-commit.
    lastCommitted.current = content;
    const size = editor.state.doc.content.size;
    if (size >= 2) {
      const clamp = (position: number) => Math.min(Math.max(1, position), size - 1);
      editor.commands.setTextSelection({ from: clamp(from), to: clamp(to) });
    }
  };

  // Reflect document changes (undo/redo) into the editor without clobbering
  // typing. Subscribe to the store rather than the content prop: React can
  // batch a flush and its undo back to the same prop reference, which would
  // leave the editor showing the discarded text.
  useEffect(() => {
    if (!editor) return;
    const syncFromStore = () => {
      const lesson = useLessonStore.getState().lesson;
      const current = lesson?.segments.find((candidate) => candidate.id === segment.id);
      const content = current?.kind === 'text' ? current.content : null;
      if (lastCommitted.current === content) return;
      applyContent(content);
    };
    syncFromStore();
    return useLessonStore.subscribe(syncFromStore);
  }, [editor, segment.id]);

  const openLinkEditor = () => {
    if (!editor) return;
    setLinkHref((editor.getAttributes('link')['href'] as string | undefined) ?? '');
    setLinkError(null);
    setLinkOpen(true);
  };

  const applyLink = () => {
    if (!editor) return;
    const raw = linkHref.trim();
    if (!raw) {
      setLinkError('Enter a URL, or use Remove.');
      return;
    }
    if (editor.state.selection.empty && !editor.isActive('link')) {
      setLinkError('Select text first.');
      return;
    }
    const href = /^[a-zA-Z][\w+.-]*:/.test(raw) ? raw : `https://${raw}`;
    if (!isSafeLinkHref(href)) {
      setLinkError('Use an http, https, or mailto link.');
      return;
    }
    setLinkError(null);
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    setLinkOpen(false);
  };

  const removeLink = () => {
    if (!editor) return;
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkError(null);
    setLinkOpen(false);
  };

  const openLink = () => {
    if (!editor) return;
    const href = editor.getAttributes('link')['href'];
    if (!isSafeLinkHref(href)) return;
    window.open(href, '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    if (!linkOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (linkRootRef.current?.contains(event.target as Node)) return;
      setLinkOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [linkOpen]);

  const onEditorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (!(event.metaKey || event.ctrlKey)) return;
    if (event.target instanceof HTMLInputElement) return;
    const key = event.key.toLowerCase();
    if (key === 'k' && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      openLinkEditor();
      return;
    }
    if (key === 'v' && event.shiftKey) {
      event.preventDefault();
      const fail = () => notify("Couldn't read the clipboard; use normal paste.", 'error');
      let read: Promise<string> | undefined;
      try {
        read = navigator.clipboard?.readText();
      } catch {
        read = undefined;
      }
      if (!read) {
        fail();
        return;
      }
      read
        .then((value) => {
          editor.chain().focus().insertContent(plainTextToHtml(value)).run();
        })
        .catch(fail);
      return;
    }
    if (key === 'z') {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) {
        if (!pending.current) redoLesson();
      } else {
        flush();
        undoLesson();
      }
      return;
    }
    if (key === 'y') {
      event.preventDefault();
      event.stopPropagation();
      if (!pending.current) redoLesson();
    }
  };

  const ToolButton = ({
    active,
    label,
    shortcut,
    description,
    onClick,
    children,
  }: {
    active?: boolean;
    label: string;
    shortcut?: string;
    description?: string;
    onClick: () => void;
    children: ReactNode;
  }) => (
    <button
      type="button"
      className={`icon-btn h-8 w-8 ${active ? 'btn-active text-primary' : ''}`}
      title={description ?? (shortcut ? `${label} (${shortcut})` : label)}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );

  const activeLinkHref = editor.getAttributes('link')['href'];
  const linkActive = editor.isActive('link');
  const hasSelection = !editor.state.selection.empty;
  const trimmedLink = linkHref.trim();
  const canApplyLink = trimmedLink.length > 0 && (hasSelection || linkActive);
  const canOpenLink = linkActive && isSafeLinkHref(activeLinkHref);

  const stats = richTextStats(segment.content);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SegmentHeader segment={segment} />
      <EngagementBar segment={segment} />
      <div className="border-b border-default bg-surface">
        <div
          className="mx-auto flex w-full max-w-3xl items-center gap-0.5 px-6 py-1.5"
          role="group"
          aria-label="Text formatting"
        >
          <ToolButton
            label="Bold"
            shortcut="⌘B"
            active={editor.isActive('bold')}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Icon name="bold" size={15} />
          </ToolButton>
          <ToolButton
            label="Italic"
            shortcut="⌘I"
            active={editor.isActive('italic')}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Icon name="italic" size={15} />
          </ToolButton>
          <span className="mx-1 h-4 w-px bg-default" aria-hidden="true" />
          <ToolButton
            label="Heading 1"
            shortcut="⌘⌥1"
            active={editor.isActive('heading', { level: 1 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          >
            <span className="text-xs font-semibold">H1</span>
          </ToolButton>
          <ToolButton
            label="Heading 2"
            shortcut="⌘⌥2"
            active={editor.isActive('heading', { level: 2 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            <span className="text-xs font-semibold">H2</span>
          </ToolButton>
          <ToolButton
            label="Heading 3"
            shortcut="⌘⌥3"
            active={editor.isActive('heading', { level: 3 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            <span className="text-xs font-semibold">H3</span>
          </ToolButton>
          <span className="mx-1 h-4 w-px bg-default" aria-hidden="true" />
          <ToolButton
            label="Bullet list"
            active={editor.isActive('bulletList')}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <Icon name="list" size={15} />
          </ToolButton>
          <ToolButton
            label="Numbered list"
            active={editor.isActive('orderedList')}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <Icon name="list-ordered" size={15} />
          </ToolButton>
          <span className="mx-1 h-4 w-px bg-default" aria-hidden="true" />
          <div className="relative" ref={linkRootRef}>
            <ToolButton
              label="Link"
              shortcut="⌘K"
              active={linkActive}
              onClick={openLinkEditor}
            >
              <Icon name="link" size={15} />
            </ToolButton>

            {linkOpen && (
              <div
                className="absolute left-0 top-9 z-20 w-72 max-w-[calc(100vw-2rem)] rounded-md border border-default bg-elevated p-2 shadow-lg"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setLinkOpen(false);
                  }
                }}
              >
                <label className="label" htmlFor="link-url">
                  Link URL
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="link-url"
                    className="input h-8"
                    value={linkHref}
                    placeholder="https://…"
                    autoFocus
                    onChange={(event) => {
                      setLinkHref(event.target.value);
                      setLinkError(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        applyLink();
                      }
                      if (event.key === 'Escape') setLinkOpen(false);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={applyLink}
                    disabled={!canApplyLink}
                  >
                    Apply
                  </button>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={openLink}
                    disabled={!canOpenLink}
                  >
                    Open
                  </button>
                  {linkActive ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={removeLink}>
                      Remove
                    </button>
                  ) : null}
                </div>
                {linkError ? (
                  <p className="mt-1.5 text-[11px] text-danger" role="alert">
                    {linkError}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[11px] text-secondary">
                    {trimmedLink.length === 0
                      ? 'Enter a URL, or use Remove.'
                      : !hasSelection && !linkActive
                        ? 'Select text first.'
                        : 'Only http, https, and mailto links are allowed.'}
                  </p>
                )}
              </div>
            )}
          </div>
          <span className="mx-1 h-4 w-px bg-default" aria-hidden="true" />
          <ToolButton
            label="Clear formatting"
            description="Clear formatting (removes bold, italic, links, headings, and lists)"
            onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
          >
            <span className="text-[11px] font-semibold">Clear</span>
          </ToolButton>
          <span
            className="ml-auto pr-1 text-[11px] tabular text-secondary"
            title="Estimated at 200 words per minute"
          >
            {stats.words === 0 ? 'Empty' : `${stats.words} words · ~${stats.minutes} min read`}
          </span>
        </div>
      </div>

      <div
        className="min-h-0 flex-1 overflow-y-auto bg-page"
        onKeyDown={onEditorKeyDown}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) flush();
        }}
      >
        <div className="mx-auto w-full max-w-3xl px-6 py-8">
          <div className="card overflow-hidden bg-page">
            <EditorContent editor={editor} />
          </div>

          <p className="mt-3 text-xs text-secondary">
            Formatting is limited to bold, italic, headings, lists, and links. This prose is part of the lesson flow.
          </p>
        </div>
      </div>
    </div>
  );
}
