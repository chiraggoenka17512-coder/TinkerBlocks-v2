import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, RotateCcw, Send, AlertCircle } from 'lucide-react';

interface AiCodingBuddyProps {
  cppCode: string;
  boardLabel: string;
  projectTitle: string;
}

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  isRateLimit?: boolean;
}

const QUICK_STARTERS = [
  'Explain my blocks',
  "Why isn't my circuit working?",
  'Show wiring steps',
] as const;

export function AiCodingBuddy({
  cppCode,
  boardLabel,
  projectTitle,
}: AiCodingBuddyProps) {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [rateLimitMsg, setRateLimitMsg] = useState<string | null>(null);
  const nextIdRef = useRef(2);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 1,
      role: 'assistant',
      content:
        'Hi maker! I can see your blocks and Arduino code—tap a quick starter below or ask me a question!',
    },
  ]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isLoading) return;

    setRateLimitMsg(null);
    const userMsg: ChatMessage = {
      id: nextIdRef.current++,
      role: 'user',
      content: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/coding-buddy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory
            .filter((m) => m.id !== 1 && !m.isRateLimit)
            .map((m) => ({ role: m.role, content: m.content })),
          cppCode,
          boardLabel,
          projectTitle,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
        message?: string;
      };

      if (response.status === 429 || data.error === 'rate_limited') {
        const friendlyBusy =
          data.message ||
          'Whoa, lots of students are asking questions right now! Wait about 10 seconds and try again.';
        setRateLimitMsg(friendlyBusy);
        setMessages((prev) => [
          ...prev,
          {
            id: nextIdRef.current++,
            role: 'assistant',
            content: friendlyBusy,
            isRateLimit: true,
          },
        ]);
        return;
      }

      if (!response.ok || !data.reply) {
        const errText =
          data.message ||
          'Oops, I had trouble thinking of an answer just now. Let’s try asking again!';
        setMessages((prev) => [
          ...prev,
          {
            id: nextIdRef.current++,
            role: 'assistant',
            content: errText,
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: nextIdRef.current++,
          role: 'assistant',
          content: data.reply!,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: nextIdRef.current++,
          role: 'assistant',
          content:
            'Looks like our connection blinked for a moment! Check your internet and try again.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const handleResetChat = () => {
    setRateLimitMsg(null);
    setMessages([
      {
        id: nextIdRef.current++,
        role: 'assistant',
        content: `Fresh start! Ready to help with your ${boardLabel} sketch.`,
      },
    ]);
  };

  return (
    <div className="h-full flex flex-col bg-[#F8FAFC]">
      {/* Sub-header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-white border-b border-[#CBD5E1]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-[6px] bg-[#005F6B] text-white flex items-center justify-center shrink-0">
            <Bot className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#0F172A] truncate">AI Coding Buddy</div>
            <div className="text-[11px] text-[#64748B] truncate">{boardLabel}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetChat}
          title="Clear conversation"
          aria-label="Clear conversation"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[11px] font-semibold text-[#475569] hover:bg-[#F1F5F9] border border-[#CBD5E1] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Quick-Action Starter Buttons */}
      <div className="shrink-0 p-2.5 bg-white border-b border-[#CBD5E1] space-y-1.5">
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
          Quick Starters
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              disabled={isLoading}
              onClick={() => void sendPrompt(starter)}
              className="px-2.5 py-1.5 rounded-[6px] bg-[#F8FAFC] hover:bg-[#E0F2FE] border border-[#CBD5E1] hover:border-[#0284C7] text-[11.5px] font-semibold text-[#1E293B] hover:text-[#0369A1] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {starter}
            </button>
          ))}
        </div>
      </div>

      {/* Friendly Rate-Limit Notice */}
      {rateLimitMsg && (
        <div className="shrink-0 mx-3 mt-2.5 px-2.5 py-2 rounded-[6px] bg-[#FFFBEB] border border-[#FDE68A] text-[11.5px] text-[#92400E] flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
          <span>{rateLimitMsg}</span>
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-[6px] px-3 py-2 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-[#005F6B] text-white'
                  : msg.isRateLimit
                    ? 'bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]'
                    : 'bg-white border border-[#CBD5E1] text-[#1E293B]'
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-white border border-[#CBD5E1] rounded-[6px] px-3 py-2 text-xs text-[#64748B]">
              Thinking about your blocks...
            </div>
          </div>
        )}
        <div ref={scrollRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 p-2.5 bg-white border-t border-[#CBD5E1] flex items-center gap-1.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about blocks, pins, or wiring..."
          aria-label="Ask AI Coding Buddy"
          maxLength={300}
          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-[6px] bg-[#F8FAFC] border border-[#CBD5E1] text-xs font-medium text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/30 focus:border-[#005F6B] focus:bg-white transition-colors"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          aria-label="Send message"
          className="px-2.5 py-1.5 rounded-[6px] bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-45 text-white transition-colors shrink-0 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
