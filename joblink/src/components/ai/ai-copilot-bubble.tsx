"use client";

import { useState, useRef, useEffect, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AiChat02Icon,
  Cancel01Icon,
  SendIcon,
  SparklesIcon,
  Copy01Icon,
  CheckIcon,
  Target02Icon,
  RefreshIcon,
  CompassIcon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/icon";
import { actionChatCoPilot } from "@/app/actions/ai";
import type { CoPilotMessage } from "@/lib/ai";
import { cn } from "@/lib/utils";

export type AICoPilotBubbleProps = {
  candidateName?: string;
  candidateTitle?: string;
  candidateBio?: string;
  candidateSkills?: string[];
  hasResume?: boolean;
  userRole?: "candidate" | "employer" | "admin" | "guest";
};

const STORAGE_KEY = "jomp_copilot_history_v1";
const POS_STORAGE_KEY = "jomp_copilot_position_v2";
const BUTTON_SIZE = 56;
const PANEL_WIDTH = 420;
const PANEL_HEIGHT = 580;
const PADDING = 16;
// Default offset from bottom to ensure floater stays safely above Netlify badge (~40px tall + margin)
const DEFAULT_BOTTOM_MARGIN = 96;

export function AICoPilotBubble({
  candidateName,
  candidateTitle,
  candidateBio,
  candidateSkills,
  hasResume,
  userRole = "candidate",
}: AICoPilotBubbleProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [useProfileContext, setUseProfileContext] = useState(true);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  // Position & Draggable state
  const [buttonPos, setButtonPos] = useState<{ x: number; y: number } | null>(null);
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingButton, setIsDraggingButton] = useState(false);
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);

  // Initialize position from localStorage or calculate safe default
  useEffect(() => {
    try {
      const stored = localStorage.getItem(POS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (typeof parsed?.x === "number" && typeof parsed?.y === "number") {
          const clampedX = Math.max(PADDING, Math.min(parsed.x, window.innerWidth - BUTTON_SIZE - PADDING));
          const clampedY = Math.max(PADDING, Math.min(parsed.y, window.innerHeight - BUTTON_SIZE - PADDING));
          setButtonPos({ x: clampedX, y: clampedY });
          return;
        }
      }
    } catch {}

    // Default: bottom-right, lifted 96px above screen bottom to stay clear of Netlify watermark
    const defaultX = Math.max(PADDING, window.innerWidth - BUTTON_SIZE - 24);
    const defaultY = Math.max(PADDING, window.innerHeight - BUTTON_SIZE - DEFAULT_BOTTOM_MARGIN);
    setButtonPos({ x: defaultX, y: defaultY });
  }, []);

  // Keep button and panel clamped to viewport on window resize
  useEffect(() => {
    function handleResize() {
      setButtonPos((prev) => {
        if (!prev) return null;
        return {
          x: Math.max(PADDING, Math.min(prev.x, window.innerWidth - BUTTON_SIZE - PADDING)),
          y: Math.max(PADDING, Math.min(prev.y, window.innerHeight - BUTTON_SIZE - PADDING)),
        };
      });
      setPanelPos((prev) => {
        if (!prev) return null;
        const currentPanelWidth = Math.min(PANEL_WIDTH, window.innerWidth - PADDING * 2);
        const currentPanelHeight = Math.min(PANEL_HEIGHT, window.innerHeight - PADDING * 2);
        return {
          x: Math.max(PADDING, Math.min(prev.x, window.innerWidth - currentPanelWidth - PADDING)),
          y: Math.max(PADDING, Math.min(prev.y, window.innerHeight - currentPanelHeight - PADDING)),
        };
      });
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Position panel intelligently near button when opened
  useEffect(() => {
    if (isOpen && !panelPos) {
      const currentPanelWidth = Math.min(PANEL_WIDTH, window.innerWidth - PADDING * 2);
      const currentPanelHeight = Math.min(PANEL_HEIGHT, window.innerHeight - PADDING * 2);

      if (buttonPos) {
        let x = buttonPos.x + BUTTON_SIZE - currentPanelWidth;
        let y = buttonPos.y - currentPanelHeight - 12;

        if (y < PADDING) {
          y = buttonPos.y + BUTTON_SIZE + 12;
        }

        x = Math.max(PADDING, Math.min(x, window.innerWidth - currentPanelWidth - PADDING));
        y = Math.max(PADDING, Math.min(y, window.innerHeight - currentPanelHeight - PADDING));
        setPanelPos({ x, y });
      } else {
        const x = Math.max(PADDING, window.innerWidth - currentPanelWidth - 24);
        const y = Math.max(PADDING, window.innerHeight - currentPanelHeight - DEFAULT_BOTTOM_MARGIN);
        setPanelPos({ x, y });
      }
    }
  }, [isOpen, buttonPos, panelPos]);

  // Pointer drag logic for floating button
  const dragButtonRef = useRef({
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    hasMoved: false,
  });

  const onButtonPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragButtonRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      hasMoved: false,
    };
    setIsDraggingButton(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onButtonPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDraggingButton) return;
    const dx = e.clientX - dragButtonRef.current.startX;
    const dy = e.clientY - dragButtonRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragButtonRef.current.hasMoved = true;
    }
    if (dragButtonRef.current.hasMoved) {
      const nextX = Math.max(PADDING, Math.min(dragButtonRef.current.originX + dx, window.innerWidth - BUTTON_SIZE - PADDING));
      const nextY = Math.max(PADDING, Math.min(dragButtonRef.current.originY + dy, window.innerHeight - BUTTON_SIZE - PADDING));
      setButtonPos({ x: nextX, y: nextY });
    }
  };

  const onButtonPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDraggingButton) return;
    setIsDraggingButton(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    if (dragButtonRef.current.hasMoved) {
      const rect = e.currentTarget.getBoundingClientRect();
      const finalPos = { x: rect.left, y: rect.top };
      try {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(finalPos));
      } catch {}
    } else {
      setIsOpen(true);
    }
  };

  // Pointer drag logic for chat panel header
  const dragPanelRef = useRef({
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const onPanelHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button") || target.closest("input")) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;

    const panelEl = (e.currentTarget as HTMLElement).parentElement;
    if (!panelEl) return;
    const rect = panelEl.getBoundingClientRect();

    dragPanelRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    setIsDraggingPanel(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPanelHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingPanel) return;
    const dx = e.clientX - dragPanelRef.current.startX;
    const dy = e.clientY - dragPanelRef.current.startY;
    const currentPanelWidth = Math.min(PANEL_WIDTH, window.innerWidth - PADDING * 2);
    const currentPanelHeight = Math.min(PANEL_HEIGHT, window.innerHeight - PADDING * 2);

    const nextX = Math.max(PADDING, Math.min(dragPanelRef.current.originX + dx, window.innerWidth - currentPanelWidth - PADDING));
    const nextY = Math.max(PADDING, Math.min(dragPanelRef.current.originY + dy, window.innerHeight - currentPanelHeight - PADDING));
    setPanelPos({ x: nextX, y: nextY });
  };

  const onPanelHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingPanel) return;
    setIsDraggingPanel(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  // Build profile- & site-tailored starter prompts
  const starterPrompts = useMemo(() => {
    const title = candidateTitle?.trim() || "my role";
    const skills = (candidateSkills || []).slice(0, 3).join(", ");
    
    if (userRole === "employer") {
      return [
        `✍️ How do I write an attractive remote job posting?`,
        `🔍 How do I screen and shortlist applicants with AI on JOMP?`,
        `🧭 Guide me around the employer portal and applicant tracking tools.`,
        `💬 Draft an interview invitation message for a strong candidate.`,
      ];
    }

    return [
      `🎯 What high-paying remote niches best match my background in ${title}?`,
      skills
        ? `📄 What ATS resume keywords should I highlight for ${skills}?`
        : `📄 How do I optimize my CV to pass modern ATS filters?`,
      `🧭 How do I navigate JOMP and use the AI CV Arranger?`,
      `💰 What is the competitive remote salary benchmark for a ${title}?`,
      `🎤 Give me 3 challenging interview questions for a remote ${title}.`,
    ];
  }, [candidateTitle, candidateSkills, userRole]);

  // Initial welcome message tailored to user
  const initialWelcome: CoPilotMessage = useMemo(() => {
    const greeting = candidateName ? `Hi ${candidateName.split(" ")[0]}! 👋` : "Hi there! 👋";
    const contextNote = candidateTitle
      ? `I'm automatically anchored to your profile as **${candidateTitle}**${
          candidateSkills?.length ? ` with expertise in **${candidateSkills.slice(0, 3).join(", ")}**` : ""
        }.`
      : userRole === "employer"
      ? "I'm your JOMP Hiring Concierge & Co-Pilot."
      : "I'm your JOMP Concierge & Career Co-Pilot.";

    return {
      role: "assistant",
      content: `${greeting} ${contextNote}\n\nI'm here as your personal guide and customer care assistant! I can help you **navigate anywhere on JOMP**, provide **personalized career guidance**, benchmark salaries, prep for interviews, or answer any question you have. Feel free to ask me anything or click a prompt below!`,
    };
  }, [candidateName, candidateTitle, candidateSkills, userRole]);

  const [messages, setMessages] = useState<CoPilotMessage[]>([initialWelcome]);
  const [suggestedActions, setSuggestedActions] = useState<string[]>(starterPrompts);

  // Restore previous session from sessionStorage if available
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Persist messages to sessionStorage
  useEffect(() => {
    try {
      if (messages.length > 1) {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
      }
    } catch {
      // Ignore storage errors
    }
  }, [messages]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen, loading]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  async function handleSend(textToSend?: string) {
    const userText = (textToSend || input).trim();
    if (!userText || loading) return;

    const newMessages: CoPilotMessage[] = [
      ...messages,
      { role: "user", content: userText },
    ];
    setMessages(newMessages);
    setInput("");
    setLoading(true);

    try {
      const res = await actionChatCoPilot({
        messages: newMessages,
        candidateName,
        candidateTitle,
        candidateBio,
        candidateSkills,
        hasResume,
        ignoreProfile: !useProfileContext,
        userRole,
        currentPage: pathname || "JOMP",
      });

      if (res.data) {
        setMessages([
          ...newMessages,
          { role: "assistant", content: res.data.reply },
        ]);
        if (res.data.suggestedActions?.length) {
          setSuggestedActions(res.data.suggestedActions);
        }
      } else {
        setMessages([
          ...newMessages,
          {
            role: "assistant",
            content:
              res.error ||
              "I apologize, but I had a slight hiccup retrieving that answer. Please give it another try, or let me know what page or topic you'd like help with!",
          },
        ]);
      }
    } catch {
      setMessages([
        ...newMessages,
        {
          role: "assistant",
          content: "Sorry about that! I couldn't connect right now. Please try again in just a moment. 🙏",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleResetChat() {
    sessionStorage.removeItem(STORAGE_KEY);
    setMessages([initialWelcome]);
    setSuggestedActions(starterPrompts);
  }

  function handleCopy(content: string, index: number) {
    navigator.clipboard.writeText(content);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  }

  return (
    <>
      {/* Floating Trigger Button */}
      {!isOpen && (
        <button
          type="button"
          onPointerDown={onButtonPointerDown}
          onPointerMove={onButtonPointerMove}
          onPointerUp={onButtonPointerUp}
          onPointerCancel={() => setIsDraggingButton(false)}
          aria-label="Open Career Co-Pilot (drag to move)"
          title="Career Co-Pilot (click to open, drag to move)"
          style={
            buttonPos
              ? { left: `${buttonPos.x}px`, top: `${buttonPos.y}px`, touchAction: "none" }
              : { bottom: `${DEFAULT_BOTTOM_MARGIN}px`, right: "24px", touchAction: "none" }
          }
          className={cn(
            "fixed z-40 flex h-14 w-14 select-none items-center justify-center rounded-full bg-brand text-brand-fg shadow-2xl transition-[transform,box-shadow] duration-150 focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2 group",
            isDraggingButton
              ? "cursor-grabbing scale-110 shadow-brand/40 shadow-2xl ring-2 ring-brand ring-offset-2"
              : "cursor-grab hover:scale-105 active:scale-95 hover:bg-brand-hover"
          )}
        >
          <div className="relative flex items-center justify-center pointer-events-none">
            <Icon icon={AiChat02Icon} size={26} className="text-brand-fg transition-transform group-hover:scale-110" />
            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-surface"></span>
            </span>
          </div>
        </button>
      )}

      {/* Floating Chat Panel */}
      {isOpen && (
        <div
          style={
            panelPos
              ? { left: `${panelPos.x}px`, top: `${panelPos.y}px` }
              : { bottom: `${DEFAULT_BOTTOM_MARGIN}px`, right: "24px" }
          }
          className="fixed z-50 flex h-[580px] w-[420px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-3rem)] flex-col rounded-2xl border border-neutral-200/80 bg-surface text-neutral-900 shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-5 duration-200"
        >
          {/* Header (Draggable) */}
          <div
            onPointerDown={onPanelHeaderPointerDown}
            onPointerMove={onPanelHeaderPointerMove}
            onPointerUp={onPanelHeaderPointerUp}
            onPointerCancel={() => setIsDraggingPanel(false)}
            style={{ touchAction: "none" }}
            title="Drag to move panel"
            className={cn(
              "border-b border-neutral-200/80 bg-neutral-100/70 px-4 pt-2 pb-3 text-neutral-900 select-none transition-colors",
              isDraggingPanel ? "cursor-grabbing bg-neutral-200/70" : "cursor-grab"
            )}
          >
            {/* Subtle drag handle bar */}
            <div className="mx-auto mb-1.5 h-1 w-8 rounded-full bg-neutral-300/80 dark:bg-neutral-600/80" />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 pointer-events-none">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/15 text-brand">
                  <Icon icon={SparklesIcon} size={16} />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-[13.5px] font-semibold text-neutral-900 leading-tight">
                      JOMP Concierge &amp; Co-Pilot
                    </h3>
                    <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Live Guide
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    {candidateTitle ? `Tuned for ${candidateTitle} · Site Concierge` : "Friendly Site & Career Concierge"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleResetChat}
                  title="Clear conversation"
                  className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-200/60 hover:text-neutral-900 transition"
                >
                  <Icon icon={RefreshIcon} size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  title="Close chat"
                  className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-200/60 hover:text-neutral-900 transition"
                >
                  <Icon icon={Cancel01Icon} size={16} />
                </button>
              </div>
            </div>

            {/* Profile Context Bar */}
            <div className="mt-2.5 flex items-center justify-between border-t border-neutral-200/80 pt-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-neutral-500">
                <Icon icon={Target02Icon} size={12} className={useProfileContext ? "text-emerald-500" : "text-neutral-400"} />
                <span className="truncate max-w-[210px]">
                  {useProfileContext
                    ? `${candidateTitle || "Profile"} · ${candidateSkills?.length || 0} skills`
                    : "Generic Mode"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setUseProfileContext(!useProfileContext)}
                className={`font-medium transition ${
                  useProfileContext ? "text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300" : "text-neutral-500 hover:text-neutral-700"
                }`}
              >
                {useProfileContext ? "Profile active ✓" : "Enable profile"}
              </button>
            </div>
          </div>

          {/* Messages Stream */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-4 bg-neutral-50/40"
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${
                  m.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`group relative max-w-[88%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed ${
                    m.role === "user"
                      ? "bg-brand text-brand-fg rounded-br-xs shadow-xs"
                      : "bg-neutral-100 text-neutral-900 border border-neutral-200/80 shadow-xs rounded-bl-xs"
                  }`}
                >
                  {m.role === "assistant" ? (
                    <FormattedMarkdown text={m.content} />
                  ) : (
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  )}

                  {/* Copy button on assistant messages */}
                  {m.role === "assistant" && (
                    <button
                      type="button"
                      onClick={() => handleCopy(m.content, idx)}
                      title="Copy response"
                      className="absolute -bottom-2.5 right-2 rounded-full border border-neutral-200/80 bg-surface px-2 py-0.5 text-[10px] font-medium text-neutral-500 shadow-2xs opacity-0 group-hover:opacity-100 transition hover:bg-neutral-100 hover:text-neutral-900 flex items-center gap-1"
                    >
                      <Icon icon={copiedIndex === idx ? CheckIcon : Copy01Icon} size={11} />
                      <span>{copiedIndex === idx ? "Copied" : "Copy"}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 rounded-2xl rounded-bl-xs bg-neutral-100 px-4 py-3 text-neutral-500 border border-neutral-200/80 shadow-xs w-fit">
                <div className="flex items-center gap-1.5">
                  <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand" />
                  <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand [animation-delay:0.2s]" />
                  <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand [animation-delay:0.4s]" />
                </div>
                <span className="text-[12px] text-neutral-500">Analyzing your profile &amp; market data...</span>
              </div>
            )}

            {/* Suggested Tasks / Action Chips */}
            {!loading && suggestedActions.length > 0 && (
              <div className="pt-2">
                <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider block mb-2">
                  {userRole === "employer" ? "Suggested Employer Inquiries:" : "Suggested Questions & Site Guides:"}
                </span>
                <div className="flex flex-col gap-1.5">
                  {suggestedActions.map((action, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSend(action)}
                      className="group flex items-start justify-between text-left text-[12.5px] text-neutral-700 bg-neutral-100/70 hover:bg-neutral-100 hover:text-neutral-900 border border-neutral-200/80 rounded-xl px-3 py-2 transition shadow-2xs hover:border-brand/40"
                    >
                      <span className="pr-2">{action}</span>
                      <span className="text-neutral-400 group-hover:text-brand text-[11px] transition">
                        ↵
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick Nav Shortcut Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto border-t border-neutral-200/60 bg-neutral-100/50 px-3 py-1.5 text-[11px] text-neutral-600 no-scrollbar">
            <span className="flex items-center gap-1 shrink-0 font-medium text-neutral-500">
              <Icon icon={CompassIcon} size={12} className="text-brand" />
              Quick:
            </span>
            {userRole === "employer" ? (
              <>
                <Link href="/employer/dashboard" onClick={() => setIsOpen(false)} className="rounded px-1.5 py-0.5 hover:bg-neutral-200/60 hover:text-neutral-900 shrink-0">Overview</Link>
                <span>·</span>
                <Link href="/employer/jobs/create" onClick={() => setIsOpen(false)} className="rounded px-1.5 py-0.5 hover:bg-neutral-200/60 hover:text-neutral-900 shrink-0">Post Job</Link>
                <span>·</span>
                <Link href="/employer/applicants" onClick={() => setIsOpen(false)} className="rounded px-1.5 py-0.5 hover:bg-neutral-200/60 hover:text-neutral-900 shrink-0">Applicants</Link>
                <span>·</span>
                <Link href="/employer/settings" onClick={() => setIsOpen(false)} className="rounded px-1.5 py-0.5 hover:bg-neutral-200/60 hover:text-neutral-900 shrink-0">Settings</Link>
              </>
            ) : (
              <>
                <Link href="/dashboard" onClick={() => setIsOpen(false)} className="rounded px-1.5 py-0.5 hover:bg-neutral-200/60 hover:text-neutral-900 shrink-0">Jobs</Link>
                <span>·</span>
                <Link href="/dashboard/applications" onClick={() => setIsOpen(false)} className="rounded px-1.5 py-0.5 hover:bg-neutral-200/60 hover:text-neutral-900 shrink-0">Applications</Link>
                <span>·</span>
                <Link href="/dashboard/settings" onClick={() => setIsOpen(false)} className="rounded px-1.5 py-0.5 hover:bg-neutral-200/60 hover:text-neutral-900 shrink-0">CV Studio</Link>
                <span>·</span>
                <button type="button" onClick={() => handleSend("How do I use the AI CV Arranger?")} className="rounded px-1.5 py-0.5 text-brand hover:bg-neutral-200/60 shrink-0 font-medium">How to use AI CV?</button>
              </>
            )}
          </div>

          {/* Input Form */}
          <div className="border-t border-neutral-200/80 bg-surface p-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  candidateTitle
                    ? `Ask about ${candidateTitle}, site features, CV, or interviews...`
                    : "Ask anything about JOMP, jobs, or career advice..."
                }
                disabled={loading}
                className="flex-1 rounded-full border border-neutral-200/80 bg-neutral-100 px-4 py-2 text-[13px] text-neutral-900 placeholder-neutral-400 focus:border-brand focus:bg-surface focus:outline-none transition shadow-2xs"
              />
              <button
                type="submit"
                disabled={!input.trim() || loading}
                aria-label="Send message"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-brand-fg disabled:opacity-30 hover:bg-brand-hover transition shrink-0 shadow-xs"
              >
                <Icon icon={SendIcon} size={15} />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Lightweight, beautiful markdown renderer for chat bubbles.
 * Safely parses headers, bold, code pills, and bulleted/numbered lists.
 */
function FormattedMarkdown({ text }: { text: string }) {
  const paragraphs = text.split(/\n{2,}/);

  return (
    <div className="space-y-2.5">
      {paragraphs.map((p, pIdx) => {
        const trimmed = p.trim();
        if (!trimmed) return null;

        // Header 3 (###)
        if (trimmed.startsWith("### ")) {
          return (
            <h4
              key={pIdx}
              className="text-[13.5px] font-bold text-neutral-900 mt-1 mb-0.5 border-b border-neutral-200/60 pb-1"
            >
              {renderInlineSpans(trimmed.replace(/^###\s+/, ""))}
            </h4>
          );
        }

        // Header 2 (##)
        if (trimmed.startsWith("## ")) {
          return (
            <h3
              key={pIdx}
              className="text-[14px] font-bold text-neutral-900 mt-1.5 mb-0.5"
            >
              {renderInlineSpans(trimmed.replace(/^##\s+/, ""))}
            </h3>
          );
        }

        // List block (lines starting with •, -, or \d+\.)
        const lines = trimmed.split("\n");
        const isList = lines.every((l) => /^\s*([•\-*]|\d+\.)\s+/.test(l));

        if (isList) {
          return (
            <ul key={pIdx} className="space-y-1.5 pl-0.5 my-1">
              {lines.map((line, lIdx) => {
                const match = line.match(/^\s*([•\-*]|\d+\.)\s+(.*)$/);
                const bullet = match?.[1] || "•";
                const content = match?.[2] || line;
                const isNumber = /^\d+\./.test(bullet);

                return (
                  <li key={lIdx} className="flex items-start gap-2 text-[12.8px]">
                    <span
                      className={`shrink-0 mt-0.5 ${
                        isNumber
                          ? "flex h-4 w-4 items-center justify-center rounded-full bg-brand/15 text-[10px] font-bold text-brand"
                          : "text-brand font-bold"
                      }`}
                    >
                      {bullet}
                    </span>
                    <span className="flex-1 text-neutral-800 leading-snug">
                      {renderInlineSpans(content)}
                    </span>
                  </li>
                );
              })}
            </ul>
          );
        }

        // Standard paragraph with soft breaks
        return (
          <p key={pIdx} className="text-[13px] leading-relaxed text-neutral-800">
            {lines.map((line, lIdx) => (
              <span key={lIdx}>
                {renderInlineSpans(line)}
                {lIdx < lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

/**
 * Parses bold (**word**), code (`code`), italics (*word*), and markdown links ([text](url)) into React spans
 */
function renderInlineSpans(text: string): ReactNode {
  // Regex to split on markdown links ([label](href)), bold (**...**), code (`...`), and italic (*...*)
  const tokens = text.split(/(\[.*?\]\(.*?\)|\*\*.*?\*\*|`.*?`|\*.*?\*)/g);

  return tokens.map((token, i) => {
    // Markdown link: [Label](url)
    const linkMatch = token.match(/^\[(.*?)\]\((.*?)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      const isInternal = href.startsWith("/");
      if (isInternal) {
        return (
          <Link
            key={i}
            href={href}
            className="inline-flex items-center font-semibold text-brand underline decoration-brand/30 hover:decoration-brand hover:text-brand-hover transition"
          >
            {label}
          </Link>
        );
      }
      return (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center font-semibold text-brand underline decoration-brand/30 hover:decoration-brand hover:text-brand-hover transition"
        >
          {label}
        </a>
      );
    }

    if (token.startsWith("**") && token.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-neutral-950">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-neutral-200/50 px-1 py-0.5 text-[11.5px] font-mono text-neutral-900 border border-neutral-300/60"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return (
        <em key={i} className="italic text-neutral-700">
          {token.slice(1, -1)}
        </em>
      );
    }
    return token;
  });
}
