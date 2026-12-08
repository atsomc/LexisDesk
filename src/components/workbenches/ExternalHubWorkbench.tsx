import { useMemo, useState } from 'react';
import { BookPlus, Check, ClipboardPaste, Copy, ExternalLink, Plus, Send, Trash2 } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { ContextBar } from '../ContextBar';

type SubTab = 'launcher' | 'prompts' | 'clip';

export function ExternalHubWorkbench({ compact = false }: { compact?: boolean }) {
  const {
    externalServices,
    addExternalService,
    removeExternalService,
    promptTemplates,
    addPromptTemplate,
    removePromptTemplate,
    attachedEntries,
    launchPromptInChat,
    openSaveModal,
    showToast,
  } = useLexis();

  const [subTab, setSubTab] = useState<SubTab>('launcher');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(promptTemplates[0]?.id ?? '');
  const [customCompose, setCustomCompose] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Add External Service form
  const [showAddService, setShowAddService] = useState(false);
  const [svcName, setSvcName] = useState('');
  const [svcUrl, setSvcUrl] = useState('');
  const [svcSpecialty, setSvcSpecialty] = useState('');
  const [svcNotes, setSvcNotes] = useState('');

  // Add Prompt Template form
  const [showAddPrompt, setShowAddPrompt] = useState(false);
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState('企画・文章');
  const [tplTarget, setTplTarget] = useState('汎用');
  const [tplBody, setTplBody] = useState('以下の参照情報をもとに回答を作成してください。\n\n{{context}}');

  // External AI Clip form
  const [clipService, setClipService] = useState('Claude');
  const [clipTitle, setClipTitle] = useState('');
  const [clipPrompt, setClipPrompt] = useState('');
  const [clipContent, setClipContent] = useState('');

  const formattedContextBlock = useMemo(() => {
    if (attachedEntries.length === 0) return '（共通ディクショナリーからの引用は未選択です）';
    return attachedEntries
      .map(
        (e) =>
          `### @${e.key} — ${e.title} [出典: ${e.sourceService}]\n${e.content}`
      )
      .join('\n\n---\n\n');
  }, [attachedEntries]);

  const activeTemplate = promptTemplates.find((t) => t.id === selectedTemplateId);

  const composedPrompt = useMemo(() => {
    const base = customCompose.trim() || activeTemplate?.body || '{{context}}';
    if (base.includes('{{context}}')) {
      return base.replace(/\{\{context\}\}/g, formattedContextBlock);
    }
    return attachedEntries.length > 0 ? `${base}\n\n---\n${formattedContextBlock}` : base;
  }, [customCompose, activeTemplate, formattedContextBlock, attachedEntries.length]);

  const copyText = async (id: string, text: string, label = 'コピーしました') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      showToast(label, 'success');
      window.setTimeout(() => setCopiedKey((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('クリップボードへのコピーに失敗しました', 'error');
    }
  };

  const handleAddService = () => {
    if (!svcName.trim() || !svcUrl.trim()) return;
    let validUrl = svcUrl.trim();
    if (!/^https?:\/\//i.test(validUrl)) {
      validUrl = `https://${validUrl}`;
    }
    addExternalService({
      name: svcName.trim(),
      url: validUrl,
      specialty: svcSpecialty.trim() || 'カスタムAIサービス',
      notes: svcNotes.trim() || 'ユーザー追加の外部AIサービス',
    });
    setSvcName('');
    setSvcUrl('');
    setSvcSpecialty('');
    setSvcNotes('');
    setShowAddService(false);
  };

  const handleAddTemplate = () => {
    if (!tplTitle.trim() || !tplBody.trim()) return;
    addPromptTemplate({
      title: tplTitle.trim(),
      category: tplCategory.trim() || '汎用',
      targetService: tplTarget.trim() || '汎用',
      body: tplBody.trim(),
    });
    setTplTitle('');
    setShowAddPrompt(false);
  };

  const handleClipToDictionary = (autoSuggest: boolean) => {
    if (!clipContent.trim()) return;
    openSaveModal({
      title: clipTitle.trim() || undefined,
      content: clipContent.trim(),
      category: 'external',
      sourceService: `${clipService}（外部クリップ）`,
      promptUsed: clipPrompt.trim() || undefined,
      autoSuggest,
    });
    setClipTitle('');
    setClipPrompt('');
    setClipContent('');
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0B111E]">
      {/* Sub-navigation Toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#243045] bg-[#111827] shrink-0">
        <div className="flex items-center gap-1 bg-[#0B111E] border border-[#243045] rounded-md p-0.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab('launcher')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'launcher'
                ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
            }`}
          >
            外部AIランチャー
          </button>
          <button
            type="button"
            onClick={() => setSubTab('prompts')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'prompts'
                ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
            }`}
          >
            プロンプト集 ({promptTemplates.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('clip')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'clip'
                ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
            }`}
          >
            外部AI回答の取り込み
          </button>
        </div>

        {subTab === 'launcher' && (
          <button
            type="button"
            onClick={() => setShowAddService((v) => !v)}
            className="flex items-center gap-1 text-xs text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>サービス追加</span>
          </button>
        )}
        {subTab === 'prompts' && (
          <button
            type="button"
            onClick={() => setShowAddPrompt((v) => !v)}
            className="flex items-center gap-1 text-xs text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>テンプレート追加</span>
          </button>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
        {subTab === 'launcher' && (
          <>
            {/* Context Prompt Composer Bridge */}
            <section className="border border-[#243045] rounded-lg bg-[#111827] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">辞書コンテキスト合成ブリッジ</h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    引用中の共通ディクショナリーを自動展開し、外部AIへ貼り付けるプロンプトをワンクリックで準備します。
                  </p>
                </div>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => {
                    setSelectedTemplateId(e.target.value);
                    setCustomCompose('');
                  }}
                  aria-label="プロンプトテンプレート選択"
                  className="bg-[#0B111E] border border-[#243045] rounded px-2.5 py-1.5 text-xs text-[#E6EDF7] focus:border-[#38BDF8] focus:outline-none max-w-[240px]"
                >
                  {promptTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={4}
                value={composedPrompt}
                onChange={(e) => setCustomCompose(e.target.value)}
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded p-3 text-xs font-mono text-[#CBD5E1] leading-relaxed resize-y"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
                  文字数: {composedPrompt.length} · 引用辞書: {attachedEntries.length}件
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => launchPromptInChat(composedPrompt)}
                    className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>内蔵対話AIで実行</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        'bridge',
                        composedPrompt,
                        'コンテキスト付きプロンプトをコピーしました。下の外部AIを開いて貼り付けてください'
                      )
                    }
                    className="px-3.5 py-1.5 text-xs bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] font-semibold rounded flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {copiedKey === 'bridge' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>コピーして外部AIへ</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Add Custom External Service Form */}
            {showAddService && (
              <section className="border border-[#33435E] rounded-lg bg-[#111827] p-4 space-y-3">
                <h3 className="text-xs font-semibold text-[#F8FAFC]">外部AIサービスを追加</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={svcName}
                    onChange={(e) => setSvcName(e.target.value)}
                    placeholder="サービス名（例: DeepL / Cursor / v0）"
                    className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#E6EDF7]"
                  />
                  <input
                    type="url"
                    value={svcUrl}
                    onChange={(e) => setSvcUrl(e.target.value)}
                    placeholder="URL（例: https://www.deepl.com/）"
                    className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#E6EDF7]"
                  />
                  <input
                    type="text"
                    value={svcSpecialty}
                    onChange={(e) => setSvcSpecialty(e.target.value)}
                    placeholder="得意領域（例: 高精度翻訳）"
                    className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#E6EDF7]"
                  />
                  <input
                    type="text"
                    value={svcNotes}
                    onChange={(e) => setSvcNotes(e.target.value)}
                    placeholder="使い分けメモ（任意）"
                    className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#E6EDF7]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddService(false)}
                    className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#E6EDF7]"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={!svcName.trim() || !svcUrl.trim()}
                    onClick={handleAddService}
                    className="px-3.5 py-1.5 text-xs bg-[#38BDF8] text-[#0B111E] font-semibold rounded disabled:opacity-40"
                  >
                    ランチャーに追加
                  </button>
                </div>
              </section>
            )}

            {/* External Services Grid */}
            <section className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>クイック起動リスト（安全な別タブで開きます）</span>
                <button
                  type="button"
                  onClick={() => setSubTab('clip')}
                  className="text-[#38BDF8] hover:underline"
                >
                  得られた回答を取り込む →
                </button>
              </div>
              <div className={`grid gap-2.5 ${compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`}>
                {externalServices.map((svc) => (
                  <div
                    key={svc.id}
                    className="border border-[#243045] hover:border-[#33435E] rounded-lg bg-[#111827] p-3.5 flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#F8FAFC] truncate">{svc.name}</h3>
                        {!svc.isDefault && (
                          <button
                            type="button"
                            onClick={() => removeExternalService(svc.id)}
                            className="text-[#64748B] hover:text-[#FCA5A5]"
                            aria-label={`${svc.name} を削除`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="text-xs text-[#38BDF8]">{svc.specialty}</div>
                      <p className="text-xs text-[#94A3B8] leading-relaxed">{svc.notes}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#243045]/80">
                      <button
                        type="button"
                        onClick={() => {
                          setClipService(svc.name);
                          setSubTab('clip');
                        }}
                        className="text-xs text-[#94A3B8] hover:text-[#E6EDF7] whitespace-nowrap"
                      >
                        回答をクリップ
                      </button>
                      <a
                        href={svc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap"
                      >
                        <span>開く</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {subTab === 'prompts' && (
          <div className="space-y-3">
            {showAddPrompt && (
              <section className="border border-[#33435E] rounded-lg bg-[#111827] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold text-[#F8FAFC]">新規プロンプトテンプレート</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                    placeholder="テンプレート名"
                    className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                  />
                  <input
                    type="text"
                    value={tplCategory}
                    onChange={(e) => setTplCategory(e.target.value)}
                    placeholder="カテゴリ（例: 調査・分析）"
                    className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                  />
                  <input
                    type="text"
                    value={tplTarget}
                    onChange={(e) => setTplTarget(e.target.value)}
                    placeholder="想定AI（例: Claude / 汎用）"
                    className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                  />
                </div>
                <textarea
                  rows={4}
                  value={tplBody}
                  onChange={(e) => setTplBody(e.target.value)}
                  placeholder="{{context}} と記述した位置に引用中の辞書内容が展開されます"
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#E6EDF7]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddPrompt(false)}
                    className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#E6EDF7]"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={!tplTitle.trim() || !tplBody.trim()}
                    onClick={handleAddTemplate}
                    className="px-3.5 py-1.5 text-xs bg-[#38BDF8] text-[#0B111E] font-semibold rounded disabled:opacity-40"
                  >
                    保存
                  </button>
                </div>
              </section>
            )}

            <div className="divide-y divide-[#243045] border border-[#243045] rounded-lg bg-[#111827]">
              {promptTemplates.map((tpl) => {
                const expanded = tpl.body.includes('{{context}}')
                  ? tpl.body.replace(/\{\{context\}\}/g, formattedContextBlock)
                  : tpl.body;
                return (
                  <div key={tpl.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#F8FAFC]">{tpl.title}</h3>
                        <div className="text-xs text-[#94A3B8] flex items-center gap-2 mt-0.5">
                          <span>{tpl.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>推奨: {tpl.targetService}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => launchPromptInChat(expanded)}
                          className="text-xs text-[#E6EDF7] hover:text-[#38BDF8] whitespace-nowrap"
                        >
                          対話へ展開
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyText(tpl.id, expanded, '辞書を展開してコピーしました')}
                          className="flex items-center gap-1 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap"
                        >
                          {copiedKey === tpl.id ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>辞書込みコピー</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removePromptTemplate(tpl.id)}
                          className="text-[#64748B] hover:text-[#FCA5A5]"
                          aria-label={`${tpl.title} を削除`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <pre className="text-xs font-mono text-[#94A3B8] bg-[#0B111E] border border-[#243045] rounded p-2.5 whitespace-pre-wrap">
                      {tpl.body}
                    </pre>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {subTab === 'clip' && (
          <section className="max-w-2xl mx-auto border border-[#243045] rounded-lg bg-[#111827] p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <ClipboardPaste className="w-4 h-4 text-[#38BDF8] mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">外部AIサービスの成果物を共通ディクショナリーへ統合</h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  ChatGPT・Claude・Perplexity等で得た回答を貼り付けるだけで、内蔵AIの成果物と同じ `@key` 形式で管理・比較・再引用できるようになります。
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">出力元AIサービス</label>
                <select
                  value={clipService}
                  onChange={(e) => setClipService(e.target.value)}
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                >
                  {externalServices.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  <option value="その他外部AI">その他外部AI</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">見出し語（空欄ならAI自動提案）</label>
                <input
                  type="text"
                  value={clipTitle}
                  onChange={(e) => setClipTitle(e.target.value)}
                  placeholder="例: 競合サービス価格調査メモ"
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">外部AIからの回答本文（Markdown対応）</label>
              <textarea
                rows={7}
                value={clipContent}
                onChange={(e) => setClipContent(e.target.value)}
                placeholder="外部AIサービスで生成されたテキストやコードを貼り付けてください"
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-sm text-[#E6EDF7] leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">使用したプロンプト（任意）</label>
              <input
                type="text"
                value={clipPrompt}
                onChange={(e) => setClipPrompt(e.target.value)}
                placeholder="再現用メモとして残せます"
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={!clipContent.trim()}
                onClick={() => handleClipToDictionary(false)}
                className="px-3.5 py-2 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded disabled:opacity-40"
              >
                手動入力で登録
              </button>
              <button
                type="button"
                disabled={!clipContent.trim()}
                onClick={() => handleClipToDictionary(true)}
                className="px-4 py-2 text-xs bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] font-semibold rounded disabled:opacity-40 flex items-center gap-1.5"
              >
                <BookPlus className="w-3.5 h-3.5" />
                <span>AIタグ自動提案して登録</span>
              </button>
            </div>
          </section>
        )}
      </div>

      <ContextBar compact={compact} />
    </div>
  );
}
