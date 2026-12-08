import { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Send, Share2, X } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { svgToDataUrl } from '../../lib/svgUrl';
import { CATEGORY_LABELS } from '../../types/lexis';

export function CrossModelHandoffModal() {
  const {
    entries,
    projects,
    activeProject,
    imageAssets,
    externalServices,
    handoffEntryIds,
    closeHandoffModal,
    launchPromptInChat,
    attachEntry,
    showToast,
  } = useLexis();

  const [copied, setCopied] = useState(false);

  const targetEntries = useMemo(() => {
    if (!handoffEntryIds) return [];
    return handoffEntryIds
      .map((id) => entries.find((e) => e.id === id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
  }, [handoffEntryIds, entries]);

  const relatedProject = useMemo(() => {
    if (activeProject) return activeProject;
    const pid = targetEntries.find((e) => e.projectId)?.projectId;
    return pid ? projects.find((p) => p.id === pid) ?? null : null;
  }, [activeProject, projects, targetEntries]);

  const handoffBrief = useMemo(() => {
    const blocks: string[] = [
      '# クロスモデル引き継ぎブリーフ（LexisDesk 共有パック）',
      '以下の案件基準・プロット設定・参照成果物・添付メディアとの一貫性を保ったうえで、後続の制作・回答を行ってください。',
      '',
    ];

    if (relatedProject) {
      blocks.push(`## 案件: ${relatedProject.name}`);
      if (relatedProject.description) blocks.push(relatedProject.description);
      if (relatedProject.continuityBible.trim()) {
        blocks.push('', '### 案件共通プロット・トーン基準', relatedProject.continuityBible.trim());
      }
      blocks.push('');
    }

    blocks.push('## 共有アセット一覧');
    for (const entry of targetEntries) {
      const mediaNote = entry.fileName
        ? ` [添付ファイル: ${entry.fileName}]`
        : entry.svgMarkup
          ? ' [添付図解: SVG]'
          : '';
      blocks.push(
        `### @${entry.key} — ${entry.title} (${CATEGORY_LABELS[entry.category]} / 出典: ${entry.sourceService})${mediaNote}`
      );
      if (entry.continuityNotes?.trim()) {
        blocks.push('**プロット・画風・一貫性設定:**', entry.continuityNotes.trim(), '');
      }
      if (entry.transcript?.trim()) {
        blocks.push('**音声文字起こし:**', entry.transcript.trim(), '');
      }
      if (entry.content?.trim()) {
        blocks.push(entry.content.trim(), '');
      }
      if (entry.citations && entry.citations.length > 0) {
        blocks.push(
          '**参照出典URL:**',
          ...entry.citations.map((c) => `- ${c.title}: ${c.uri}`),
          ''
        );
      }
    }

    return blocks.join('\n');
  }, [relatedProject, targetEntries]);

  const downloadableMedia = useMemo(() => {
    return targetEntries
      .map((entry) => {
        const assetId = entry.mediaAssetId || entry.imageAssetId;
        const dataUrl = assetId ? imageAssets[assetId] : entry.svgMarkup ? svgToDataUrl(entry.svgMarkup) : undefined;
        if (!dataUrl) return null;
        const fileName =
          entry.fileName ||
          (entry.svgMarkup ? `${entry.key}.svg` : `${entry.key}.png`);
        return {
          id: entry.id,
          key: entry.key,
          title: entry.title,
          fileName,
          mimeType: entry.mediaMimeType || (entry.svgMarkup ? 'image/svg+xml' : 'image/png'),
          dataUrl,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [targetEntries, imageAssets]);

  if (!handoffEntryIds) return null;

  const triggerDownload = (dataUrl: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    a.click();
  };

  const handleDownloadAllMedia = () => {
    downloadableMedia.forEach((m, index) => {
      window.setTimeout(() => {
        triggerDownload(m.dataUrl, m.fileName);
      }, index * 180);
    });
    showToast(`${downloadableMedia.length}件の元ファイルをダウンロード開始しました`, 'success');
  };

  const handleDownloadBriefMarkdown = () => {
    const blob = new Blob([handoffBrief], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `lexisdesk-handoff-${new Date().toISOString().slice(0, 10)}.md`);
    URL.revokeObjectURL(url);
    showToast('引き継ぎブリーフをMarkdownファイルとして保存しました', 'success');
  };

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(handoffBrief);
      setCopied(true);
      showToast('クロスモデル共有ブリーフをコピーしました', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  const handleSendToBuiltinGemini = () => {
    targetEntries.forEach((e) => attachEntry(e.id));
    launchPromptInChat(
      `添付・引用したベース素材（${targetEntries.map((e) => `@${e.key}`).join(', ')}）とプロット・一貫性設定を踏まえて、続きの制作を進めてください。\n\n【今回の指示】\n`
    );
    closeHandoffModal();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="他AIサービスへ共有（クロスモデル引き継ぎパック）"
    >
      <div className="w-full max-w-3xl bg-[#111827] border border-[#33435E] rounded-lg flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#243045] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-semibold text-[#F8FAFC]">
              クロスモデル共有パック（別サービスへ引き継ぎ）
            </h2>
            <span className="font-mono tabular-nums text-xs text-[#94A3B8]">
              対象 {targetEntries.length}件
            </span>
          </div>
          <button
            type="button"
            onClick={closeHandoffModal}
            className="text-[#94A3B8] hover:text-[#F8FAFC]"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            ベース画像・音声・書類と、それに紐づくプロット・画風・会話ログを1つの共有パックにまとめました。内蔵Geminiへは実ファイルごとワンクリックで投入でき、外部AI（ChatGPT / Claude / Midjourney等）へはブリーフのコピー＋元メディアのダウンロードで即座に引き継げます。
          </p>

          {/* Attached Raw Media Files for Download */}
          {downloadableMedia.length > 0 && (
            <section className="border border-[#243045] rounded-lg bg-[#0E1525] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#F8FAFC]">
                  添付する元メディアファイル
                  <span className="font-mono tabular-nums text-[#38BDF8] ml-1.5">
                    ({downloadableMedia.length})
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={handleDownloadAllMedia}
                  className="flex items-center gap-1 text-xs text-[#38BDF8] hover:text-[#7DD3FC]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>すべてダウンロード</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {downloadableMedia.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-[#111827] border border-[#243045] text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {m.mimeType.startsWith('image/') && (
                        <img
                          src={m.dataUrl}
                          alt={m.title}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded object-cover border border-[#243045] shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-[#F8FAFC] font-medium truncate">{m.fileName}</div>
                        <div className="font-mono text-[11px] text-[#94A3B8] truncate">
                          @{m.key} · {m.mimeType}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerDownload(m.dataUrl, m.fileName)}
                      className="text-[#38BDF8] hover:text-[#7DD3FC] shrink-0 p-1"
                      title={`${m.fileName} をダウンロード`}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Structured Brief Text */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#F8FAFC]">一貫性引き継ぎブリーフ（コピー用）</span>
              <button
                type="button"
                onClick={handleDownloadBriefMarkdown}
                className="text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span>.md保存</span>
              </button>
            </div>
            <textarea
              readOnly
              rows={9}
              value={handoffBrief}
              className="w-full bg-[#0B111E] border border-[#243045] rounded p-3 text-xs font-mono text-[#CBD5E1] leading-relaxed"
            />
          </section>

          {/* Quick Open External AI Services */}
          <section className="space-y-2">
            <div className="text-xs text-[#94A3B8]">コピー・ダウンロード後に開く外部AIサービス</div>
            <div className="flex flex-wrap gap-2">
              {externalServices.map((svc) => (
                <a
                  key={svc.id}
                  href={svc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0E1525] border border-[#243045] hover:border-[#38BDF8] text-xs text-[#E6EDF7] transition-colors"
                >
                  <span>{svc.name}</span>
                  <ExternalLink className="w-3 h-3 text-[#38BDF8]" />
                </a>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#243045] bg-[#0E1525] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={closeHandoffModal}
            className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
          >
            閉じる
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSendToBuiltinGemini}
              className="px-3.5 py-2 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1.5 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>内蔵Geminiへ実画像ごと投入</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyBrief()}
              className="px-4 py-2 text-xs bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] font-semibold rounded flex items-center gap-1.5 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>引き継ぎブリーフをコピー</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
