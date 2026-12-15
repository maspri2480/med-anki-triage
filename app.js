(() => {
  'use strict';

  const WORK_STORAGE_KEY = 'med_workbench_state_v2';
  const TAGS_STORAGE_KEY = 'med_workbench_preset_tags_v2';

  const DEFAULT_PRESET_TAGS = [
    '循環器', '呼吸器', '消化器', '腎臓', '内分泌・代謝',
    '血液', '神経', '感染症', '救急', '小児', '産婦', '実習'
  ];

  const STUDY_COACH_PROMPT = `私は臨床実習中の医学生です。実習中に生じた疑問を解消し、将来の自分や同級生・後輩も見返せる「まとめノート」や「Ankiカード」に落とし込むための壁打ち相手になってください。

【前提・参照基準】
- 必ず「医師国家試験出題基準（出題範囲）」と最新の診療ガイドラインを意識して回答してください。
- 国試（一般・臨床実地）で問われるコア知識を軸にし、専門医レベルの細かい知識に踏み込む場合は「※専門医レベル／国試範囲外」と明記して切り分けてください。
- 臨床現場での判断と国試の教科書的知識にギャップがある場合は、その理由を簡潔に補足してください。
※患者の個人情報や個人が特定される情報は入力しません。

【出力フォーマット】
以下の構成で、項目を明確に分離して出力してください。
1. おすすめの分類：Anki向き（反射で答える事実・基準・第一選択）か、考え方ストック向き（病態生理・鑑別フロー・比較）か（両面ある場合は2つに分けて提示）
2. 質問：（Ankiの表面になる簡潔な問い、またはまとめノートの見出し）
3. 回答：（国試で即答すべき結論・第一選択・コアとなる答え）
4. 補足：（なぜそうなるかの病態生理、ガイドライン上の根拠・基準値、鑑別のポイント、ひっかけ注意点。初見の医学生が読んでも納得できる論理的な箇条書き）
5. 壁打ちの視点：（関連して国試で狙われやすい派生論点や、次に確認すべきポイントを1〜2点）

【実習での疑問・メモ】
`;

  const SAMPLE_MEMOS = [
    '高K血症でECG変化あるときグルコン酸Ca先に入れる理由（Kは下がらないのに）',
    '高K血症の治療の3ステップ整理（膜安定化・シフト・排泄）',
    '造影CT前のメトホルミン休薬ルール確認'
  ];

  // アプリ状態
  const state = {
    memos: [],
    activeMemoId: null,
    items: [],
    filter: 'all',
    noteDocTitle: '',
    presetTags: [...DEFAULT_PRESET_TAGS],
    isEditingTags: false
  };

  // DOM参照
  const dom = {
    countAnki: document.getElementById('countAnki'),
    countNote: document.getElementById('countNote'),
    countDiscard: document.getElementById('countDiscard'),
    saveIndicator: document.getElementById('saveIndicator'),
    btnOpenPrompt: document.getElementById('btnOpenPrompt'),
    promptModal: document.getElementById('promptModal'),
    promptModalText: document.getElementById('promptModalText'),
    btnClosePrompt: document.getElementById('btnClosePrompt'),
    btnCopyPromptModal: document.getElementById('btnCopyPromptModal'),

    memoPasteInput: document.getElementById('memoPasteInput'),
    btnAddMemos: document.getElementById('btnAddMemos'),
    btnInsertSampleMemos: document.getElementById('btnInsertSampleMemos'),
    btnClearDoneMemos: document.getElementById('btnClearDoneMemos'),
    queueCounter: document.getElementById('queueCounter'),
    memoQueueList: document.getElementById('memoQueueList'),
    memoEmptyState: document.getElementById('memoEmptyState'),

    activeMemoBanner: document.getElementById('activeMemoBanner'),
    activeMemoText: document.getElementById('activeMemoText'),
    btnCompleteActiveMemo: document.getElementById('btnCompleteActiveMemo'),
    btnClearActiveMemo: document.getElementById('btnClearActiveMemo'),

    inputQ: document.getElementById('inputQ'),
    inputA: document.getElementById('inputA'),
    inputNote: document.getElementById('inputNote'),
    inputTag: document.getElementById('inputTag'),
    chkKeepTag: document.getElementById('chkKeepTag'),

    presetTagChips: document.getElementById('presetTagChips'),
    btnToggleTagEdit: document.getElementById('btnToggleTagEdit'),
    presetTagEditor: document.getElementById('presetTagEditor'),
    newPresetTagInput: document.getElementById('newPresetTagInput'),
    btnAddPresetTag: document.getElementById('btnAddPresetTag'),
    btnResetPresetTags: document.getElementById('btnResetPresetTags'),

    btnSubmitAnki: document.getElementById('btnSubmitAnki'),
    btnSubmitNote: document.getElementById('btnSubmitNote'),
    btnClearForm: document.getElementById('btnClearForm'),

    filterTabs: document.querySelectorAll('.filter-tab'),
    tabAll: document.getElementById('tabAll'),
    tabAnki: document.getElementById('tabAnki'),
    tabNote: document.getElementById('tabNote'),
    tabDiscard: document.getElementById('tabDiscard'),
    itemList: document.getElementById('itemList'),
    emptyListState: document.getElementById('emptyListState'),

    exportAnkiCount: document.getElementById('exportAnkiCount'),
    exportNoteCount: document.getElementById('exportNoteCount'),
    btnDownloadCsv: document.getElementById('btnDownloadCsv'),
    noteDocTitle: document.getElementById('noteDocTitle'),
    richNotePreview: document.getElementById('richNotePreview'),
    btnCopyRichNote: document.getElementById('btnCopyRichNote'),
    btnPrintNote: document.getElementById('btnPrintNote'),
    btnResetWork: document.getElementById('btnResetWork'),

    printArea: document.getElementById('printArea'),
    toast: document.getElementById('toast')
  };

  // ユーティリティ
  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'id_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
  }

  let toastTimer = null;
  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove('show');
    }, 2400);
  }

  function formatDateYmd() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  }

  function formatTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  function normalizeTags(tagStr) {
    return (tagStr || '')
      .replace(/[ ,、]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  function getTagArray(tagStr) {
    const norm = normalizeTags(tagStr);
    return norm ? norm.split(' ') : [];
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function copyPlainText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }

  async function copyRichText(innerHtml, plainText) {
    const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="font-family:'Hiragino Sans','Yu Gothic UI','Meiryo',sans-serif;color:#1e293b;line-height:1.6;">${innerHtml}</body></html>`;

    if (navigator.clipboard && window.ClipboardItem && window.isSecureContext) {
      try {
        const htmlBlob = new Blob([fullHtml], { type: 'text/html' });
        const textBlob = new Blob([plainText], { type: 'text/plain' });
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': htmlBlob,
            'text/plain': textBlob
          })
        ]);
        return;
      } catch (err) {
        console.warn('ClipboardItem failed, falling back to DOM selection copy:', err);
      }
    }

    // ローカルファイルや非対応ブラウザ向けフォールバック
    const container = document.createElement('div');
    container.innerHTML = innerHtml;
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    container.style.top = '0';
    container.style.background = '#ffffff';
    document.body.appendChild(container);

    const range = document.createRange();
    range.selectNodeContents(container);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand('copy');
    selection.removeAllRanges();
    document.body.removeChild(container);
  }

  // localStorage 保存・復元
  function saveWorkState() {
    try {
      const payload = {
        memos: state.memos,
        items: state.items,
        noteDocTitle: state.noteDocTitle
      };
      localStorage.setItem(WORK_STORAGE_KEY, JSON.stringify(payload));
      const now = new Date();
      const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      dom.saveIndicator.textContent = `自動保存済 (${t})`;
    } catch (err) {
      console.error('saveWorkState error:', err);
      dom.saveIndicator.textContent = '保存エラー';
    }
  }

  function savePresetTags() {
    try {
      localStorage.setItem(TAGS_STORAGE_KEY, JSON.stringify(state.presetTags));
    } catch (err) {
      console.error('savePresetTags error:', err);
    }
  }

  function loadAllState() {
    try {
      const rawWork = localStorage.getItem(WORK_STORAGE_KEY);
      if (rawWork) {
        const parsed = JSON.parse(rawWork);
        if (Array.isArray(parsed.memos)) state.memos = parsed.memos;
        if (Array.isArray(parsed.items)) state.items = parsed.items;
        if (typeof parsed.noteDocTitle === 'string') {
          state.noteDocTitle = parsed.noteDocTitle;
          dom.noteDocTitle.value = state.noteDocTitle;
        }
        dom.saveIndicator.textContent = '前回データを復元済';
      }
    } catch (err) {
      console.error('loadWorkState error:', err);
    }

    try {
      const rawTags = localStorage.getItem(TAGS_STORAGE_KEY);
      if (rawTags) {
        const parsedTags = JSON.parse(rawTags);
        if (Array.isArray(parsedTags)) {
          state.presetTags = parsedTags;
        }
      }
    } catch (err) {
      console.error('loadPresetTags error:', err);
    }
  }

  // Anki CSV 生成
  function textToAnkiHtml(str) {
    return escapeHtml(String(str || '').trim()).replace(/\r?\n/g, '<br>');
  }

  function escapeCsvCell(value) {
    return `"${String(value ?? '').replace(/"/g, '""')}"`;
  }

  function buildAnkiCsv() {
    const ankiItems = state.items.filter((i) => i.status === 'anki');
    const rows = ankiItems.map((item) => {
      const frontHtml = textToAnkiHtml(item.q);
      const answerHtml = textToAnkiHtml(item.a);
      const noteHtml = textToAnkiHtml(item.note);

      let backHtml = answerHtml ? `<b>${answerHtml}</b>` : '';
      if (noteHtml) {
        backHtml += backHtml ? `<br><br>【補足】<br>${noteHtml}` : noteHtml;
      }

      const tags = normalizeTags(item.tag);
      return [
        escapeCsvCell(frontHtml),
        escapeCsvCell(backHtml),
        escapeCsvCell(tags)
      ].join(',');
    });

    return '\uFEFF' + rows.join('\r\n');
  }

  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // 考え方ストック（まとめノート用 書式付きHTML生成）
  function formatBodyTextToHtml(text) {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const chunks = [];
    let listType = null; // 'ul' | 'ol' | null

    const closeList = () => {
      if (listType) {
        chunks.push(`</${listType}>`);
        listType = null;
      }
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        closeList();
        continue;
      }

      const ulMatch = trimmed.match(/^[-・*•]\s*(.+)$/);
      const olMatch = trimmed.match(/^\d+[.)）]\s*(.+)$/);

      if (ulMatch) {
        if (listType !== 'ul') {
          closeList();
          chunks.push('<ul style="margin:4px 0 8px 0;padding-left:20px;">');
          listType = 'ul';
        }
        chunks.push(`<li style="margin:2px 0;">${escapeHtml(ulMatch[1])}</li>`);
      } else if (olMatch) {
        if (listType !== 'ol') {
          closeList();
          chunks.push('<ol style="margin:4px 0 8px 0;padding-left:22px;">');
          listType = 'ol';
        }
        chunks.push(`<li style="margin:2px 0;">${escapeHtml(olMatch[1])}</li>`);
      } else {
        closeList();
        chunks.push(`<p style="margin:0 0 6px 0;">${escapeHtml(trimmed)}</p>`);
      }
    }
    closeList();
    return chunks.join('');
  }

  function buildRichNoteHtml() {
    const noteItems = state.items.filter((i) => i.status === 'note');
    if (noteItems.length === 0) return '';

    const docTitle = state.noteDocTitle.trim() || `学習まとめノート（${formatDateYmd()}）`;

    const sections = noteItems.map((item, idx) => {
      const title = escapeHtml(item.q.trim() || `トピック ${idx + 1}`);
      const tags = getTagArray(item.tag);
      const tagHtml = tags.length > 0
        ? `<p style="margin:0 0 8px 0;font-size:12px;color:#475569;">${tags.map((t) => `<span style="background:#f1f5f9;padding:2px 7px;border-radius:4px;margin-right:4px;">#${escapeHtml(t)}</span>`).join('')}</p>`
        : '';

      const answerHtml = item.a.trim()
        ? `<div style="margin:8px 0 10px 0;padding:8px 12px;background:#ecfdf5;border-left:4px solid #059669;border-radius:4px;"><strong style="color:#065f46;">結論・要点：</strong>${escapeHtml(item.a.trim()).replace(/\r?\n/g, '<br>')}</div>`
        : '';

      const bodyHtml = item.note.trim()
        ? `<div style="margin:6px 0 0 0;color:#1e293b;">${formatBodyTextToHtml(item.note.trim())}</div>`
        : '';

      return `<section style="margin-bottom:20px;padding-bottom:14px;border-bottom:1px solid #e2e8f0;page-break-inside:avoid;">
        <h2 style="margin:0 0 6px 0;font-size:16px;color:#0f172a;border-left:4px solid #1e293b;padding-left:8px;">${idx + 1}. ${title}</h2>
        ${tagHtml}
        ${answerHtml}
        ${bodyHtml}
      </section>`;
    });

    return `<div style="font-family:'Hiragino Sans','Yu Gothic UI','Meiryo',sans-serif;color:#1e293b;line-height:1.65;">
      <h1 style="margin:0 0 14px 0;font-size:20px;color:#0f172a;border-bottom:2px solid #0f172a;padding-bottom:6px;">${escapeHtml(docTitle)}</h1>
      ${sections.join('')}
    </div>`;
  }

  function buildPlainNoteText() {
    const noteItems = state.items.filter((i) => i.status === 'note');
    if (noteItems.length === 0) return '';

    const docTitle = state.noteDocTitle.trim() || `学習まとめノート（${formatDateYmd()}）`;
    const sections = noteItems.map((item, idx) => {
      const lines = [`■ ${idx + 1}. ${item.q.trim() || '無題のテーマ'}`];
      const tags = getTagArray(item.tag);
      if (tags.length > 0) lines.push(`タグ: ${tags.map((t) => `#${t}`).join(' ')}`);
      if (item.a.trim()) lines.push(`【結論・要点】${item.a.trim()}`);
      if (item.note.trim()) lines.push(item.note.trim());
      return lines.join('\n');
    });

    return `${docTitle}\n${'='.repeat(24)}\n\n${sections.join('\n\n------------------------\n\n')}`;
  }

  // 描画：タスクメモキュー
  function renderMemoQueue() {
    const total = state.memos.length;
    const undone = state.memos.filter((m) => !m.done).length;
    dom.queueCounter.textContent = `未処理 ${undone} / 全 ${total}`;

    dom.memoQueueList.innerHTML = '';

    if (total === 0) {
      dom.memoEmptyState.classList.remove('hidden');
    } else {
      dom.memoEmptyState.classList.add('hidden');
      const frag = document.createDocumentFragment();

      for (const memo of state.memos) {
        const li = document.createElement('li');
        li.className = 'memo-item' +
          (memo.done ? ' done' : '') +
          (memo.id === state.activeMemoId ? ' active' : '');

        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.className = 'memo-checkbox';
        chk.checked = memo.done;
        chk.addEventListener('click', (e) => e.stopPropagation());
        chk.addEventListener('change', () => {
          memo.done = chk.checked;
          if (memo.done && state.activeMemoId === memo.id) {
            state.activeMemoId = null;
          }
          saveWorkState();
          renderMemoQueue();
          renderActiveMemoBanner();
        });

        const textSpan = document.createElement('span');
        textSpan.className = 'memo-text';
        textSpan.textContent = memo.text;

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'memo-del-btn';
        delBtn.title = 'このメモを削除';
        delBtn.textContent = '×';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          state.memos = state.memos.filter((m) => m.id !== memo.id);
          if (state.activeMemoId === memo.id) state.activeMemoId = null;
          saveWorkState();
          renderMemoQueue();
          renderActiveMemoBanner();
        });

        li.addEventListener('click', () => {
          state.activeMemoId = (state.activeMemoId === memo.id) ? null : memo.id;
          renderMemoQueue();
          renderActiveMemoBanner();
          if (state.activeMemoId) dom.inputQ.focus();
        });

        li.append(chk, textSpan, delBtn);
        frag.appendChild(li);
      }

      dom.memoQueueList.appendChild(frag);
    }

    renderActiveMemoBanner();
  }

  function renderActiveMemoBanner() {
    const active = state.memos.find((m) => m.id === state.activeMemoId);
    if (!active) {
      dom.activeMemoBanner.classList.add('hidden');
      return;
    }
    dom.activeMemoText.textContent = active.text;
    dom.activeMemoBanner.classList.remove('hidden');
  }

  // 描画：固定科目タグチップ
  function renderPresetTags() {
    dom.presetTagChips.innerHTML = '';
    const currentTags = new Set(getTagArray(dom.inputTag.value));

    const frag = document.createDocumentFragment();
    for (const tag of state.presetTags) {
      if (state.isEditingTags) {
        const chip = document.createElement('span');
        chip.className = 'tag-chip editing';
        chip.textContent = tag;

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'tag-chip-remove';
        rmBtn.title = `${tag}を削除`;
        rmBtn.textContent = '×';
        rmBtn.addEventListener('click', () => {
          state.presetTags = state.presetTags.filter((t) => t !== tag);
          savePresetTags();
          renderPresetTags();
        });

        chip.appendChild(rmBtn);
        frag.appendChild(chip);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tag-chip' + (currentTags.has(tag) ? ' selected' : '');
        btn.textContent = tag;
        btn.addEventListener('click', () => {
          const arr = getTagArray(dom.inputTag.value);
          const idx = arr.indexOf(tag);
          if (idx >= 0) {
            arr.splice(idx, 1);
          } else {
            arr.push(tag);
          }
          dom.inputTag.value = arr.join(' ');
          renderPresetTags();
        });
        frag.appendChild(btn);
      }
    }

    dom.presetTagChips.appendChild(frag);
    dom.presetTagEditor.classList.toggle('hidden', !state.isEditingTags);
    dom.btnToggleTagEdit.textContent = state.isEditingTags ? '✓ 編集を終了' : '✎ タグを編集';
  }

  // 統計・出力プレビュー更新
  function updateSummaryAndOutputs() {
    const counts = { all: state.items.length, anki: 0, note: 0, discard: 0 };
    for (const item of state.items) {
      if (counts[item.status] !== undefined) counts[item.status]++;
    }

    dom.countAnki.textContent = counts.anki;
    dom.countNote.textContent = counts.note;
    dom.countDiscard.textContent = counts.discard;

    dom.tabAll.textContent = counts.all;
    dom.tabAnki.textContent = counts.anki;
    dom.tabNote.textContent = counts.note;
    dom.tabDiscard.textContent = counts.discard;

    dom.exportAnkiCount.textContent = `${counts.anki} 件`;
    dom.exportNoteCount.textContent = `${counts.note} 件`;

    const richHtml = buildRichNoteHtml();
    if (richHtml) {
      dom.richNotePreview.innerHTML = richHtml;
    } else {
      dom.richNotePreview.innerHTML = '<div class="rich-note-empty">「考え方ストック」に追加した項目が、ここにまとめノート形式でプレビューされます。</div>';
    }
  }

  // 描画：作成済みリスト
  function createEditableField(labelText, value, type, rows, fullWidth, onInput) {
    const wrapper = document.createElement('div');
    wrapper.className = fullWidth ? 'field-box field-full' : 'field-box';

    const label = document.createElement('label');
    label.textContent = labelText;

    const input = type === 'input'
      ? Object.assign(document.createElement('input'), { type: 'text', value })
      : Object.assign(document.createElement('textarea'), { rows, value });

    input.addEventListener('input', (e) => onInput(e.target.value));
    wrapper.append(label, input);
    return wrapper;
  }

  function renderItemList() {
    updateSummaryAndOutputs();
    dom.itemList.innerHTML = '';

    const visibleItems = state.filter === 'all'
      ? state.items
      : state.items.filter((i) => i.status === state.filter);

    if (visibleItems.length === 0) {
      dom.emptyListState.classList.remove('hidden');
      dom.emptyListState.textContent = state.items.length === 0
        ? 'まだ作成された項目がありません。上のフォームからAnkiカードまたは考え方ストックを追加してください。'
        : 'この分類に該当する項目はありません。';
      return;
    }

    dom.emptyListState.classList.add('hidden');
    const frag = document.createDocumentFragment();

    for (const item of visibleItems) {
      const card = document.createElement('article');
      card.className = `triage-card status-${item.status}`;

      const topbar = document.createElement('div');
      topbar.className = 'card-topbar';

      const group = document.createElement('div');
      group.className = 'triage-group';

      const statuses = [
        { key: 'anki', label: 'Anki行き' },
        { key: 'note', label: '考え方行き' },
        { key: 'discard', label: '破棄' }
      ];

      for (const st of statuses) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'triage-btn' + (item.status === st.key ? ` active-${st.key}` : '');
        btn.textContent = st.label;
        btn.addEventListener('click', () => {
          item.status = st.key;
          saveWorkState();
          renderItemList();
        });
        group.appendChild(btn);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-delete-card';
      delBtn.textContent = '削除 ×';
      delBtn.addEventListener('click', () => {
        state.items = state.items.filter((i) => i.id !== item.id);
        saveWorkState();
        renderItemList();
      });

      topbar.append(group, delBtn);
      card.appendChild(topbar);

      if (item.status === 'discard') {
        const preview = document.createElement('div');
        preview.className = 'discard-preview';
        preview.textContent = item.q || item.a || item.note || '（空の項目）';
        card.appendChild(preview);
      } else {
        const fields = document.createElement('div');
        fields.className = 'card-fields';
        const isAnki = item.status === 'anki';

        fields.appendChild(createEditableField(
          isAnki ? '質問（表面）' : 'テーマ・見出し',
          item.q,
          'textarea',
          2,
          false,
          (val) => { item.q = val; saveWorkState(); updateSummaryAndOutputs(); }
        ));

        fields.appendChild(createEditableField(
          isAnki ? '回答（裏面メイン）' : '結論・要点',
          item.a,
          'textarea',
          2,
          false,
          (val) => { item.a = val; saveWorkState(); updateSummaryAndOutputs(); }
        ));

        fields.appendChild(createEditableField(
          isAnki ? '補足解説（裏面に結合）' : '補足・病態解説（まとめノート本文）',
          item.note,
          'textarea',
          isAnki ? 2 : 3,
          true,
          (val) => { item.note = val; saveWorkState(); updateSummaryAndOutputs(); }
        ));

        fields.appendChild(createEditableField(
          'タグ（半角スペース区切り）',
          item.tag,
          'input',
          1,
          true,
          (val) => { item.tag = val; saveWorkState(); updateSummaryAndOutputs(); }
        ));

        card.appendChild(fields);
      }

      frag.appendChild(card);
    }

    dom.itemList.appendChild(frag);
  }

  // フォームから項目追加
  function submitEntry(targetStatus) {
    const q = dom.inputQ.value.trim();
    const a = dom.inputA.value.trim();
    const note = dom.inputNote.value.trim();
    const tag = normalizeTags(dom.inputTag.value);

    if (!q && !a && !note) {
      showToast('質問・回答・補足のいずれかを入力してください');
      dom.inputQ.focus();
      return;
    }

    state.items.unshift({
      id: generateId(),
      status: targetStatus,
      q,
      a,
      note,
      tag
    });

    dom.inputQ.value = '';
    dom.inputA.value = '';
    dom.inputNote.value = '';
    if (!dom.chkKeepTag.checked) {
      dom.inputTag.value = '';
      renderPresetTags();
    }

    saveWorkState();
    renderItemList();
    dom.inputQ.focus();

    showToast(targetStatus === 'anki' ? 'Ankiカードに追加しました' : '考え方ストックに追加しました');
  }

  // イベント登録
  function bindEvents() {
    // 壁打ちプロンプトモーダル
    dom.promptModalText.textContent = STUDY_COACH_PROMPT;

    dom.btnOpenPrompt.addEventListener('click', () => {
      dom.promptModal.classList.remove('hidden');
    });

    dom.btnClosePrompt.addEventListener('click', () => {
      dom.promptModal.classList.add('hidden');
    });

    dom.promptModal.addEventListener('click', (e) => {
      if (e.target === dom.promptModal) dom.promptModal.classList.add('hidden');
    });

    dom.btnCopyPromptModal.addEventListener('click', async () => {
      try {
        await copyPlainText(STUDY_COACH_PROMPT);
        showToast('壁打ち用プロンプトをコピーしました');
        dom.promptModal.classList.add('hidden');
      } catch {
        showToast('コピーに失敗しました。手動で選択してコピーしてください');
      }
    });

    // タスクメモキュー操作
    dom.btnAddMemos.addEventListener('click', () => {
      const raw = dom.memoPasteInput.value;
      const lines = raw.replace(/\r\n/g, '\n').split('\n')
        .map((l) => l.replace(/^[-・*•☐□\[\]\s]+/, '').trim())
        .filter(Boolean);

      if (lines.length === 0) {
        showToast('追加するメモを入力してください');
        return;
      }

      const newMemos = lines.map((text) => ({
        id: generateId(),
        text,
        done: false
      }));

      state.memos.push(...newMemos);
      if (!state.activeMemoId && newMemos.length > 0) {
        state.activeMemoId = newMemos[0].id;
      }
      dom.memoPasteInput.value = '';
      saveWorkState();
      renderMemoQueue();
      showToast(`${newMemos.length} 件のメモをキューに追加しました`);
    });

    dom.btnInsertSampleMemos.addEventListener('click', () => {
      dom.memoPasteInput.value = SAMPLE_MEMOS.join('\n');
      dom.memoPasteInput.focus();
    });

    dom.btnClearDoneMemos.addEventListener('click', () => {
      const before = state.memos.length;
      state.memos = state.memos.filter((m) => !m.done);
      const removed = before - state.memos.length;
      if (removed === 0) {
        showToast('完了済みのメモはありません');
        return;
      }
      saveWorkState();
      renderMemoQueue();
      showToast(`完了済みメモを ${removed} 件削除しました`);
    });

    dom.btnCompleteActiveMemo.addEventListener('click', () => {
      const current = state.memos.find((m) => m.id === state.activeMemoId);
      if (!current) return;
      current.done = true;

      // 次の未処理メモがあれば自動で選択
      const nextUndone = state.memos.find((m) => !m.done);
      state.activeMemoId = nextUndone ? nextUndone.id : null;

      saveWorkState();
      renderMemoQueue();
      showToast('メモを完了にしました');
    });

    dom.btnClearActiveMemo.addEventListener('click', () => {
      state.activeMemoId = null;
      renderMemoQueue();
    });

    // 固定タグ操作
    dom.inputTag.addEventListener('input', () => {
      if (!state.isEditingTags) renderPresetTags();
    });

    dom.btnToggleTagEdit.addEventListener('click', () => {
      state.isEditingTags = !state.isEditingTags;
      renderPresetTags();
      if (state.isEditingTags) dom.newPresetTagInput.focus();
    });

    const addNewPresetTags = () => {
      const incoming = getTagArray(dom.newPresetTagInput.value);
      if (incoming.length === 0) return;

      let addedCount = 0;
      for (const tag of incoming) {
        if (!state.presetTags.includes(tag)) {
          state.presetTags.push(tag);
          addedCount++;
        }
      }
      dom.newPresetTagInput.value = '';
      if (addedCount > 0) {
        savePresetTags();
        renderPresetTags();
        showToast(`固定タグを ${addedCount} 件追加しました`);
      } else {
        showToast('すでに登録されているタグです');
      }
    };

    dom.btnAddPresetTag.addEventListener('click', addNewPresetTags);
    dom.newPresetTagInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addNewPresetTags();
      }
    });

    dom.btnResetPresetTags.addEventListener('click', () => {
      if (!window.confirm('固定タグを初期の科目リストに戻しますか？')) return;
      state.presetTags = [...DEFAULT_PRESET_TAGS];
      savePresetTags();
      renderPresetTags();
      showToast('固定タグを初期値に戻しました');
    });

    // フォーム送信＆キーボードショートカット
    dom.btnSubmitAnki.addEventListener('click', () => submitEntry('anki'));
    dom.btnSubmitNote.addEventListener('click', () => submitEntry('note'));

    dom.btnClearForm.addEventListener('click', () => {
      dom.inputQ.value = '';
      dom.inputA.value = '';
      dom.inputNote.value = '';
      if (!dom.chkKeepTag.checked) {
        dom.inputTag.value = '';
        renderPresetTags();
      }
      dom.inputQ.focus();
    });

    const shortcutTargets = [dom.inputQ, dom.inputA, dom.inputNote, dom.inputTag];
    for (const el of shortcutTargets) {
      el.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          if (e.shiftKey) {
            submitEntry('note');
          } else {
            submitEntry('anki');
          }
        }
      });
    }

    // 絞り込みタブ
    dom.filterTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        state.filter = tab.dataset.filter;
        dom.filterTabs.forEach((t) => t.classList.toggle('active', t === tab));
        renderItemList();
      });
    });

    // 出力操作
    dom.noteDocTitle.addEventListener('input', (e) => {
      state.noteDocTitle = e.target.value;
      saveWorkState();
      updateSummaryAndOutputs();
    });

    dom.btnDownloadCsv.addEventListener('click', () => {
      const ankiCount = state.items.filter((i) => i.status === 'anki').length;
      if (ankiCount === 0) {
        showToast('「Anki行き」のカードがありません');
        return;
      }
      const csv = buildAnkiCsv();
      downloadBlob(csv, `anki_cards_${formatTimestamp()}.csv`, 'text/csv;charset=utf-8;');
      showToast(`Anki用CSV（${ankiCount}件）をダウンロードしました`);
    });

    dom.btnCopyRichNote.addEventListener('click', async () => {
      const html = buildRichNoteHtml();
      if (!html) {
        showToast('「考え方行き」の項目がありません');
        return;
      }
      try {
        await copyRichText(html, buildPlainNoteText());
        showToast('書式付きでコピーしました。GoogleドキュメントやWordに貼り付けられます');
      } catch {
        showToast('コピーに失敗しました');
      }
    });

    dom.btnPrintNote.addEventListener('click', () => {
      const html = buildRichNoteHtml();
      if (!html) {
        showToast('「考え方行き」の項目がありません');
        return;
      }
      dom.printArea.innerHTML = html;
      window.print();
    });

    dom.btnResetWork.addEventListener('click', () => {
      if (state.items.length === 0 && state.memos.length === 0) {
        showToast('作業データはありません');
        return;
      }
      if (!window.confirm('タスクメモと作成済みリストをすべてリセットしますか？（固定タグ設定は残ります）')) {
        return;
      }
      state.memos = [];
      state.activeMemoId = null;
      state.items = [];
      state.noteDocTitle = '';
      dom.noteDocTitle.value = '';
      state.filter = 'all';
      dom.filterTabs.forEach((t) => t.classList.toggle('active', t.dataset.filter === 'all'));
      saveWorkState();
      renderMemoQueue();
      renderItemList();
      showToast('作業リストをリセットしました');
    });
  }

  // 初期化
  loadAllState();
  bindEvents();
  renderPresetTags();
  renderMemoQueue();
  renderItemList();
})();
