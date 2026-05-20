import { Send, Sparkles } from "lucide-react";
import { useState } from "react";

const starterMessages = [
  {
    role: "assistant",
    content:
      "Tell me the goal and your current situation. I can generate grouped requirement nodes for the graph.",
  },
];

export default function AgentChatPanel({ onGenerate }) {
  const [messages, setMessages] = useState(starterMessages);
  const [draft, setDraft] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || isGenerating) return;

    setDraft("");
    setIsGenerating(true);
    setMessages((current) => [
      ...current,
      { role: "user", content: message },
      { role: "assistant", content: "Generating nodes..." },
    ]);

    try {
      const result = await onGenerate(message);
      setMessages((current) => [
        ...current.slice(0, -1),
        {
          role: "assistant",
          content: `${result.reply} Added ${result.generatedCount} nodes to the graph.`,
        },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current.slice(0, -1),
        { role: "assistant", content: error.message || "The agent could not generate nodes." },
      ]);
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <section
      data-graph-ui
      className="absolute bottom-10 left-3 z-40 flex max-h-[390px] w-[360px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-lg border border-white/10 bg-[#232323]/95 shadow-2xl shadow-black/45 backdrop-blur"
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 text-sm text-[#ececf0]">
        <Sparkles className="h-4 w-4 text-[#7dd3fc]" />
        <span>Graph Agent</span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-3 text-xs">
        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={`max-w-[88%] rounded-md px-3 py-2 leading-relaxed ${
              message.role === "user"
                ? "ml-auto bg-[#3a3a3d] text-[#f4f4f5]"
                : "mr-auto bg-[#2c2c30] text-[#d7d7dc]"
            }`}
          >
            {message.content}
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-white/10 p-2">
        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="I want to immigrate to Australia. I am Lebanese..."
            className="min-h-16 flex-1 resize-none rounded-md border border-white/10 bg-[#1b1b1d] px-3 py-2 text-xs text-[#f0f0f2] outline-none transition placeholder:text-[#76767e] focus:border-[#7dd3fc]/50"
          />
          <button
            type="submit"
            disabled={isGenerating || !draft.trim()}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-[#7dd3fc] text-[#111114] transition hover:bg-[#a5e5ff] disabled:cursor-not-allowed disabled:opacity-45"
            aria-label="Generate graph nodes"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </section>
  );
}
