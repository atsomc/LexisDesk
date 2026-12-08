import { useEffect, useRef, useState } from 'react';
import { Archive, BookPlus, Check, Copy, Loader2, Send, Trash2 } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  callChatApi,
  entriesToContextPayload,
  extractMediaAttachments,
  toProjectBiblePayload,
} from '../../lib/api';
import { ContextBar } from '../ContextBar';
import { MarkdownView } from '../MarkdownView';

type ChatMode = 'general' | 'writing' | 'code';
type ThinkingDepth = 'fast' | 'deep';

const MODE_OPTIONS: Array<{ id: ChatMode; label: string }> = [
  { id: 'general', label: '汎用対話' },
  { id: 'writing', label: '文章・創作' },
  { id: 'code', label: 'コード支援' },
];

export function ChatWorkbench({ compact = false }: { compact?: boolean }) {
  const {
    activeProject,
    chatMessages,
    setChatMessages,
    attachedEntries,
    imageAssets,
    archiveChatThread,
    openSaveModal,
    pendingChatPrompt,
    consumePendingChatPrompt,
    showToast,
  } = useLexis();

  const [mode, setMode] = useState<ChatMode>('general');
  const [thinking, setThinking] = useState<ThinkingDepth>('fast');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (pendingChatPrompt) {
      const consumed = consumePendingChatPrompt();
      if (consumed) setInput(consumed);
    }
  }, [pendingChatPrompt, consumePendingChatPrompt]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatMessages, loading]);

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;

    const refKeys = attachedEntries.map((e) => e.key);
    const mediaAttachments = extractMediaAttachments(attachedEntries, imageAssets);
    const userMsg = {
      id: `msg-${Date.now().toString(36)}-u`,
      role: 'user' as const,
      content: text,
      mode,
      referencedKeys: refKeys,
      attachedMediaKeys: mediaAttachments.map((m) => m.key),
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const result = await callChatApi({
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        mode,
        thinking,
        dictionaryContext: entriesToContextPayload(attachedEntries),
        mediaAttachments,
        projectBible: toProjectBiblePayload(activeProject),
      });

      const assistantMsg = {
        id: `msg-${Date.now().toString(36)}-a`,
        role: 'assistant' as const,
        content: result.text || '応答が空でした。条件を変えて再試行してください。',
        mode,
        referencedKeys: refKeys,
        attachedMediaKeys: mediaAttachments.map((m) => m.key),
        createdAt: new Date().toISOString(),
      };
      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '応答の取得に失敗しました。');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('回答をクリップボードにコピーしました', 'info');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  const starterPrompts = [
    attachedEntries[0]
      ? `@${attachedEntries[0].key} のベースイメージとプロット設定を引き継ぎ、次のシーンの情景描写とセリフを書いてください。`
      : '取り込んだベースイラストとプロット設定を踏まえ、世界観に矛盾のない続編シーン案を3つ提案してください。',
    '引用中の素材と案件設定をもとに、別の画像生成AIで統一感のある別カットを作るための英語プロンプトを設計してください。',
    'これまでの調査メモとレビューを踏まえて、優先度の高い実装タスクリストを作成してください。',
  ];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0B111E]">
      {/* Workbench Toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#243045] bg-[#111827] shrink-0">
        <div className="flex items-center gap-1 bg-[#0B111E] border border-[#243045] rounded-md p-0.5">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === opt.id
                  ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                  : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 bg-[#0B111E] border border-[#243045] rounded-md p-0.5">
            <button
              type="button"
              onClick={() => setThinking('fast')}
              className={`px-2 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                thinking === 'fast' ? 'bg-[#182234] text-[#38BDF8]' : 'text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              高速
            </button>
            <button
              type="button"
              onClick={() => setThinking('deep')}
              className={`px-2 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                thinking === 'deep' ? 'bg-[#182234] text-[#38BDF8]' : 'text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              熟考
            </button>
          </div>

          {chatMessages.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => void archiveChatThread()}
                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] rounded text-[#38BDF8] whitespace-nowrap shrink-0"
                title="このスレッド全体の会話ログを共通ディクショナリーへ一括保存"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{compact ? 'ログ保存' : '会話ログをスレッド保存'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setChatMessages([]);
                  setError(null);
                }}
                className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap shrink-0"
                title="会話履歴をクリア"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {!compact && <span>クリア</span>}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
        {chatMessages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-8 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-[#F8FAFC]">対話・文章創作・コード支援（マルチモーダル対応）</h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                他AIで作ったベース画像やPDF・プロット設定（<span className="font-mono text-[#38BDF8]">@key</span>）を引用すると、画像実体と設定テキストの両方をGeminiへ送信して一貫した創作・作業を継続できます。スレッド全体は上部の「会話ログをスレッド保存」でワンクリック保管できます。
              </p>
            </div>
            <div className="divide-y divide-[#243045] border border-[#243045] rounded-lg bg-[#111827]">
              {starterPrompts.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="w-full text-left px-4 py-3 text-sm text-[#E6EDF7] hover:bg-[#182234] transition-colors flex items-center justify-between gap-3"
                >
                  <span className="truncate">{prompt}</span>
                  <span className="text-xs text-[#38BDF8] whitespace-nowrap shrink-0">実行</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          chatMessages.map((msg, index) => {
            const isAssistant = msg.role === 'assistant';
            const prevUser = index > 0 && chatMessages[index - 1].role === 'user' ? chatMessages[index - 1].content : undefined;
            const timeLabel = new Date(msg.createdAt).toLocaleTimeString('ja-JP', {
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <article
                key={msg.id}
                className={`border rounded-lg ${
                  isAssistant
                    ? 'bg-[#111827] border-[#243045]'
                    : 'bg-[#141E30] border-[#2B3B55]'
                }`}
              >
                <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-[#243045]/80 text-xs text-[#94A3B8]">
                  <div className="flex items-center gap-2 min-w-0 truncate">
                    <span className={isAssistant ? 'text-[#38BDF8] font-medium' : 'text-[#E6EDF7] font-medium'}>
                      {isAssistant ? 'Gemini 応答' : 'プロンプト'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{timeLabel}</span>
                    {msg.referencedKeys && msg.referencedKeys.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#94A3B8] truncate">
                          参照: {msg.referencedKeys.map((k) => `@${k}`).join(', ')}
                        </span>
                      </>
                    )}
                    {msg.attachedMediaKeys && msg.attachedMediaKeys.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#38BDF8] whitespace-nowrap">
                          メディア実体送信 ({msg.attachedMediaKeys.length})
                        </span>
                      </>
                    )}
                  </div>

                  {isAssistant && (
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap"
                      >
                        {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>コピー</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openSaveModal({
                            content: msg.content,
                            category: msg.mode === 'code' ? 'code' : 'text',
                            sourceService:
                              msg.mode === 'code'
                                ? 'LexisDesk コード支援'
                                : msg.mode === 'writing'
                                  ? 'LexisDesk 文章・創作'
                                  : 'LexisDesk 対話AI',
                            promptUsed: prevUser,
                            autoSuggest: true,
                          })
                        }
                        className="flex items-center gap-1 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap"
                      >
                        <BookPlus className="w-3.5 h-3.5" />
                        <span>辞書へ登録</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="px-4 py-3">
                  {isAssistant ? (
                    <MarkdownView content={msg.content} />
                  ) : (
                    <p className="text-sm text-[#E6EDF7] whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  )}
                </div>
              </article>
            );
          })
        )}

        {loading && (
          <div className="flex items-center gap-2.5 px-4 py-3 border border-[#243045] rounded-lg bg-[#111827] text-sm text-[#94A3B8]">
            <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" />
            <span>引用コンテキスト・添付メディアを参照しながら回答を生成しています…</span>
          </div>
        )}

        {error && (
          <div className="px-4 py-3 border border-[#DC2626]/50 rounded-lg bg-[#DC2626]/10 text-xs text-[#FCA5A5] flex items-center justify-between gap-3">
            <span>エラー: {error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-[#F8FAFC] underline whitespace-nowrap shrink-0"
            >
              閉じる
            </button>
          </div>
        )}
      </div>

      <ContextBar compact={compact} />

      {/* Composer */}
      <div className="p-3 border-t border-[#243045] bg-[#111827] shrink-0">
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSend();
              }
            }}
            rows={2}
            placeholder="ベース画像・プロットを踏まえた指示や質問を入力（Cmd/Ctrl + Enter で送信）"
            className="flex-1 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded-md px-3 py-2 text-sm text-[#E6EDF7] placeholder-[#64748B] resize-none leading-relaxed"
          />
          <button
            type="button"
            disabled={loading || !input.trim()}
            onClick={() => void handleSend()}
            className="px-4 py-2.5 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 disabled:cursor-not-allowed text-[#0B111E] font-semibold text-xs rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>送信</span>
          </button>
        </div>
      </div>
    </div>
  );
}
