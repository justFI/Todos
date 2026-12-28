import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Bell,
  Briefcase,
  ClipboardPaste,
  CornerDownLeft,
  Eye,
  Flame,
  Home,
  Mic,
  MicOff,
  StickyNote,
  Target,
  UserRound,
  X,
} from 'lucide-react';
import type { ItemKind, ItemLane, ItemPriority, ItemSpace } from '../types';
import {
  buildPresetRemindAt,
  formatRemindLabel,
  parseQuickCapture,
} from '../utils/parser';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface CaptureSubmitPayload {
  title: string;
  note: string;
  lane: ItemLane;
  kind: ItemKind;
  space: ItemSpace;
  priority: ItemPriority;
  person: string;
  remindAt: string;
}

interface CaptureBarProps {
  defaultSpace: ItemSpace;
  defaultLane?: ItemLane;
  inputId?: string;
  autoFocus?: boolean;
  submitting?: boolean;
  externalFocusTrigger?: number;
  onSubmit: (payload: CaptureSubmitPayload) => Promise<boolean>;
}

export function CaptureBar({
  defaultSpace,
  defaultLane = 'todo',
  inputId = 'quick-capture-input',
  autoFocus = false,
  submitting = false,
  externalFocusTrigger = 0,
  onSubmit,
}: CaptureBarProps) {
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [lane, setLane] = useState<ItemLane>(defaultLane);
  const [kind, setKind] = useState<ItemKind>(defaultLane === 'watch' ? 'info' : 'action');
  const [space, setSpace] = useState<ItemSpace>(defaultSpace);
  const [priority, setPriority] = useState<ItemPriority>('normal');
  const [remindAt, setRemindAt] = useState('');
  const [remindPreset, setRemindPreset] = useState<'' | '2h' | 'tonight' | 'tomorrow9'>('');
  const [recording, setRecording] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  useEffect(() => {
    setSpace(defaultSpace);
  }, [defaultSpace]);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    if (externalFocusTrigger > 0) {
      inputRef.current?.focus();
    }
  }, [externalFocusTrigger]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const parsed = useMemo(
    () =>
      parseQuickCapture(text, {
        lane,
        kind,
        space,
        priority,
        remindAt,
      }),
    [text, lane, kind, space, priority, remindAt]
  );

  const hasAutoDetected =
    text.trim().length > 0 &&
    (parsed.person !== '' ||
      parsed.lane !== lane ||
      parsed.priority !== priority ||
      parsed.space !== space ||
      (parsed.remindAt !== '' && parsed.remindAt !== remindAt));

  function selectMode(nextLane: ItemLane, nextKind: ItemKind) {
    setLane(nextLane);
    setKind(nextKind);
  }

  function toggleRemind(preset: '2h' | 'tonight' | 'tomorrow9') {
    if (remindPreset === preset) {
      setRemindPreset('');
      setRemindAt('');
      return;
    }
    setRemindPreset(preset);
    setRemindAt(buildPresetRemindAt(preset));
  }

  async function handlePaste() {
    try {
      const clipText = (await navigator.clipboard.readText()).trim();
      if (!clipText) return;
      const lines = clipText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length <= 1 && clipText.length <= 120) {
        setText((prev) => (prev ? `${prev} ${clipText}` : clipText));
      } else {
        if (!text.trim()) {
          setText(lines[0].slice(0, 120));
          setNote(lines.slice(1).join('\n').slice(0, 2000));
        } else {
          setNote((prev) => (prev ? `${prev}\n${clipText}` : clipText).slice(0, 2000));
        }
        setShowNote(true);
      }
      inputRef.current?.focus();
    } catch {
      inputRef.current?.focus();
    }
  }

  function toggleVoice() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (recording && recognitionRef.current) {
      recognitionRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'zh-CN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setRecording(false);
      rec.onend = () => setRecording(false);
      recognitionRef.current = rec;
      setRecording(true);
      rec.start();
    } catch {
      setRecording(false);
    }
  }

  async function doSubmit() {
    if (!text.trim() || submitting) return;
    const ok = await onSubmit({
      title: parsed.title,
      note: note.trim(),
      lane: parsed.lane,
      kind: parsed.kind,
      space: parsed.space,
      priority: parsed.priority,
      person: parsed.person,
      remindAt: parsed.remindAt,
    });
    if (ok) {
      setText('');
      setNote('');
      setShowNote(false);
      setPriority('normal');
      setRemindAt('');
      setRemindPreset('');
      if (defaultLane !== 'watch') {
        setLane('todo');
        setKind('action');
      }
      inputRef.current?.focus();
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void doSubmit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void doSubmit();
    }
  }

  return (
    <form className="capture-box" onSubmit={handleFormSubmit} aria-label="随手记一笔">
      <div className="capture-top-row">
        <input
          id={inputId}
          ref={inputRef}
          className="capture-input"
          type="text"
          maxLength={200}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="随手记一笔…（支持 @人名 #工作 留意： 明天 !）"
          autoComplete="off"
        />
        {text.trim() && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setText('')}
            aria-label="清空输入"
            title="清空"
          >
            <X size={16} />
          </button>
        )}
        <button
          id={`${inputId}-submit`}
          type="submit"
          className="btn-primary"
          disabled={!text.trim() || submitting}
        >
          <span>{submitting ? '保存中…' : '记下来'}</span>
          <CornerDownLeft size={14} />
        </button>
      </div>

      {hasAutoDetected && (
        <div className="capture-preview-pills" aria-live="polite">
          <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>已自动识别：</span>
          {parsed.lane === 'now' && parsed.lane !== lane && (
            <span className="parsed-pill">放入此刻在做</span>
          )}
          {parsed.lane === 'watch' && parsed.lane !== lane && (
            <span className="parsed-pill">
              {parsed.kind === 'waiting' ? '放入等回复' : '放入留意'}
            </span>
          )}
          {parsed.priority === 'urgent' && parsed.priority !== priority && (
            <span className="parsed-pill">标记紧急</span>
          )}
          {parsed.person && (
            <span className="parsed-pill">
              <UserRound size={11} /> @{parsed.person}
            </span>
          )}
          {parsed.space !== space && (
            <span className="parsed-pill">
              {parsed.space === 'work' ? '工作' : '生活'}
            </span>
          )}
          {parsed.remindLabel && parsed.remindAt !== remindAt && (
            <span className="parsed-pill">
              <Bell size={11} /> {parsed.remindLabel}
            </span>
          )}
        </div>
      )}

      {showNote && (
        <textarea
          id={`${inputId}-note`}
          className="capture-note-area"
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="粘贴聊天记录、关键细节、链接或补充上下文（选填）"
        />
      )}

      <div className="capture-toolbar">
        <div className="capture-chips">
          <button
            type="button"
            className={`chip ${lane === 'todo' ? 'active-pine' : ''}`}
            onClick={() => selectMode('todo', 'action')}
          >
            待做
          </button>
          <button
            type="button"
            className={`chip ${lane === 'now' ? 'active-pine' : ''}`}
            onClick={() => selectMode('now', 'action')}
          >
            <Target size={12} /> 此刻做
          </button>
          <button
            type="button"
            className={`chip ${lane === 'watch' && kind === 'info' ? 'active-amber' : ''}`}
            onClick={() => selectMode('watch', 'info')}
          >
            <Eye size={12} /> 留意
          </button>
          <button
            type="button"
            className={`chip ${lane === 'watch' && kind === 'waiting' ? 'active-amber' : ''}`}
            onClick={() => selectMode('watch', 'waiting')}
          >
            <UserRound size={12} /> 等回复
          </button>

          <span className="chip-divider" aria-hidden="true" />

          <button
            type="button"
            className={`chip ${space === 'work' ? 'active-work' : ''}`}
            onClick={() => setSpace(space === 'work' ? 'general' : 'work')}
          >
            <Briefcase size={12} /> 工作
          </button>
          <button
            type="button"
            className={`chip ${space === 'life' ? 'active-life' : ''}`}
            onClick={() => setSpace(space === 'life' ? 'general' : 'life')}
          >
            <Home size={12} /> 生活
          </button>
          <button
            type="button"
            className={`chip ${priority === 'urgent' ? 'active-urgent' : ''}`}
            onClick={() => setPriority(priority === 'urgent' ? 'normal' : 'urgent')}
          >
            <Flame size={12} /> 急
          </button>

          <span className="chip-divider" aria-hidden="true" />

          <button
            type="button"
            className={`chip ${remindPreset === '2h' ? 'active-amber' : ''}`}
            onClick={() => toggleRemind('2h')}
            title="2小时后提醒"
          >
            <Bell size={12} /> 2h后
          </button>
          <button
            type="button"
            className={`chip ${remindPreset === 'tonight' ? 'active-amber' : ''}`}
            onClick={() => toggleRemind('tonight')}
            title="今天傍晚提醒"
          >
            今晚
          </button>
          <button
            type="button"
            className={`chip ${remindPreset === 'tomorrow9' ? 'active-amber' : ''}`}
            onClick={() => toggleRemind('tomorrow9')}
            title="明天上午9点提醒"
          >
            明早
          </button>
          {remindAt && !remindPreset && (
            <button
              type="button"
              className="chip active-amber"
              onClick={() => setRemindAt('')}
            >
              {formatRemindLabel(remindAt)} ×
            </button>
          )}
        </div>

        <div className="capture-right">
          <button
            type="button"
            className={`chip ${showNote || note ? 'active-pine' : ''}`}
            onClick={() => setShowNote((v) => !v)}
            title="添加备注或粘贴原文"
          >
            <StickyNote size={12} /> 备注
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => void handlePaste()}
            title="从剪贴板一键粘贴"
          >
            <ClipboardPaste size={12} /> 粘贴
          </button>
          {speechSupported && (
            <button
              type="button"
              className={`chip ${recording ? 'recording' : ''}`}
              onClick={toggleVoice}
              title={recording ? '停止语音输入' : '语音快记'}
            >
              {recording ? <MicOff size={12} /> : <Mic size={12} />}
              {recording ? '听写中…' : '语音'}
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
