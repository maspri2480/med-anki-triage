(() => {
  'use strict';

  const STORAGE_KEY = 'med_triage_anki_mvp_v1';

  const GEMINI_PROMPT = `以下の医師国家試験の解説・誤答メモから、学習すべき要点を抽出し、指定フォーマットに変換してください。

# 仕分け基準
1. Type: Anki（反射で即答すべき知識）
   - 診断基準、カットオフ値、第一選択薬、禁忌、特徴的な検査所見・症候など
   - 1カード＝1論点に絞り、Qは短く明確に、Aは端的にする
2. Type: Note（構造的に理解したい知識＝考え方ストック）
   - 病態生理の流れ、鑑別診断のフローチャート、複数疾患の比較など

# 出力フォーマット（厳守・前置きや挨拶は不要）
各項目は必ず「---」のみの行で区切ってください。

Type: Anki または Note
Q: 質問文（Noteの場合はテーマ見出し）
A: 端的な答え（Noteの場合はコアとなる結論）
Note: 補足解説・判断基準・比較・病態フロー（複数行可）
Tag: 科目名 疾患名 回数（半角スペース区切り）
---

# 元の解説・メモ
（ここにQBの解説や誤答メモを貼り付けてください）`;

  const SAMPLE_INPUT = `Type: Anki
Q: 高K血症で最初に出現する心電図変化は？
A: テント状T波
Note: K > 5.5 mEq/L 程度で出現しやすい。
進行すると PR延長 → P波消失 → QRS幅拡大 → サイン波（心室細動・心静止リスク）へ移行する。
Tag: 循環器 電解質 心電図
---
Type: Anki
Q: 心電図変化を伴う重症高K血症で「最優先」に投与する薬剤は？
A: グルコン酸カルシウム静注
Note: 血清K値自体は下げないが、心筋細胞膜の興奮性を即座に安定化（膜安定化作用）させる。
Tag: 救急 電解質 循環器
---
Type: Note
Q: 高K血症の救急対応3ステップ（膜安定化→細胞内シフト→体外排泄）
A: まず心停止を防ぎ、次に血中から一時避難させ、最後に体外へ出す順序で考える。
Note: 1. 膜安定化（即効・K低下なし）：グルコン酸Ca静注
2. 細胞内シフト（数十分・一時的）：GI療法（インスリン＋ブドウ糖）、β2刺激薬吸入、NaHCO3（代謝性アシドーシス合併時）
3. 体外排泄（根本治療）：ループ利尿薬、陽イオン交換樹脂（ジルコニウム等）、血液透析
Tag: 腎臓 救急 電解質`;

  // アプリ状態
  const state = {
    items: [],
    filter: 'all'
  };

  // DOM参照
  const dom = {
    countAnki: document.getElementById('countAnki'),
    countNote: document.getElementById('countNote'),
    countDiscard: document.getElementById('countDiscard'),
    saveIndicator: document.getElementById('saveIndicator'),
    btnCopyPrompt: document.getElementById('btnCopyPrompt'),
    btnTogglePrompt: document.getElementById('btnTogglePrompt'),
    btnInsertSample: document.getElementById('btnInsertSample'),
    promptPreviewBox: document.getElementById('promptPreviewBox'),
    promptPreviewText: document.getElementById('promptPreviewText'),
    rawInput: document.getElementById('rawInput'),
    btnParseAdd: document.getElementById('btnParseAdd'),
    btnAddManual: document.getElementById('btnAddManual'),
    btnClearInput: document.getElementById('btnClearInput'),
    filterTabs: document.querySelectorAll('.filter-tab'),
    tabAll: document.getElementById('tabAll'),
    tabAnki: document.getElementById('tabAnki'),
    tabNote: document.getElementById('tabNote'),
    tabDiscard: document.getElementById('tabDiscard'),
    itemList: document.getElementById('itemList'),
    emptyState: document.getElementById('emptyState'),
    exportAnkiCount: document.getElementById('exportAnkiCount'),
    exportNoteCount: document.getElementById('exportNoteCount'),
    btnDownloadCsv: document.getElementById('btnDownloadCsv'),
    mdPreview: document.getElementById('mdPreview'),
    btnCopyMd: document.getElementById('btnCopyMd'),
    btnDownloadMd: document.getElementById('btnDownloadMd'),
    btnResetAll: document.getElementById('btnResetAll'),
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

  function formatTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  async function copyToClipboard(text) {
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

  // localStorage 読み書き
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      dom.saveIndicator.textContent = `自動保存済 (${timeStr})`;
    } catch (err) {
      console.error('localStorage save error:', err);
      dom.saveIndicator.textContent = '保存エラー';
    }
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          state.items = parsed;
          dom.saveIndicator.textContent = '前回データを復元済';
        }
      }
    } catch (err) {
      console.error('localStorage load error:', err);
    }
  }

  // テキストパーサー
  function normalizeStatus(rawType) {
    const t = (rawType || '').trim().toLowerCase();
    if (t.includes('note') || t.includes('考え') || t.includes('思考') || t.includes('構造')) {
      return 'note';
    }
    if (t.includes('discard') || t.includes('破棄') || t.includes('不要')) {
      return 'discard';
    }
    return 'anki';
  }

  function stripCodeFences(text) {
    let cleaned = text.replace(/\r\n/g, '\n').trim();
    const fenceMatch = cleaned.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
    if (fenceMatch) {
      cleaned = fenceMatch[1].trim();
    }
    return cleaned;
  }

  function parseBulkText(rawText) {
    const cleaned = stripCodeFences(rawText);
    if (!cleaned) return [];

    // 「---」のみの行がある場合はそれで分割。なければ空行2つ以上または単一空行でフォールバック分割
    const hasDelimiter = /^\s*-{3,}\s*$/m.test(cleaned);
    let blocks = [];

    if (hasDelimiter) {
      blocks = cleaned.split(/^\s*-{3,}\s*$/m);
    } else if (/^(?:Type|種別|区分|【Anki】|【考え方】|Q|質問|表)\s*[:：]/im.test(cleaned)) {
      // 区切り線なしでも「Type:」や「Q:」の開始でブロック分割を試みる
      blocks = cleaned.split(/\n{2,}/);
    } else {
      blocks = cleaned.split(/\n{2,}/);
    }

    const parsedItems = [];

    for (const rawBlock of blocks) {
      const block = rawBlock.trim();
      if (!block) continue;

      const lines = block.split('\n');
      let status = 'anki';
      let q = [];
      let a = [];
      let note = [];
      let tag = [];
      let currentField = null;
      let hasStructuredKey = false;

      for (const line of lines) {
        const trimmed = line.trim();

        // 【Anki】 / 【考え方】 の単独行・行頭タグ対応
        const bracketMatch = trimmed.match(/^【\s*(Anki|考え方|Note|破棄)\s*】\s*(.*)$/i);
        if (bracketMatch) {
          status = normalizeStatus(bracketMatch[1]);
          hasStructuredKey = true;
          if (bracketMatch[2]) {
            q.push(bracketMatch[2]);
            currentField = 'q';
          }
          continue;
        }

        const keyMatch = line.match(/^\s*(Type|種別|区分|Q|質問|表|テーマ|A|答え|裏|結論|Note|補足|解説|詳細|メモ|Tag|タグ)\s*[:：]\s*(.*)$/i);
        if (keyMatch) {
          hasStructuredKey = true;
          const key = keyMatch[1].toLowerCase();
          const val = keyMatch[2];

          if (key === 'type' || key === '種別' || key === '区分') {
            status = normalizeStatus(val);
            currentField = null;
          } else if (key === 'q' || key === '質問' || key === '表' || key === 'テーマ') {
            q.push(val);
            currentField = 'q';
          } else if (key === 'a' || key === '答え' || key === '裏' || key === '結論') {
            a.push(val);
            currentField = 'a';
          } else if (key === 'note' || key === '補足' || key === '解説' || key === '詳細' || key === 'メモ') {
            note.push(val);
            currentField = 'note';
          } else if (key === 'tag' || key === 'タグ') {
            tag.push(val);
            currentField = 'tag';
          }
          continue;
        }

        // 複数行の継続処理
        if (currentField === 'q') q.push(line);
        else if (currentField === 'a') a.push(line);
        else if (currentField === 'note') note.push(line);
        else if (currentField === 'tag') tag.push(line);
        else if (!hasStructuredKey) {
          // 自由メモのフォールバック
          if (q.length === 0) q.push(line);
          else note.push(line);
        }
      }

      const item = {
        id: generateId(),
        status,
        q: q.join('\n').trim(),
        a: a.join('\n').trim(),
        note: note.join('\n').trim(),
        tag: normalizeTags(tag.join(' '))
      };

      if (item.q || item.a || item.note) {
        parsedItems.push(item);
      }
    }

    return parsedItems;
  }

  function normalizeTags(tagStr) {
    return (tagStr || '')
      .replace(/[ ,、]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  // Anki CSV 生成（HTML安全エスケープ＋改行<br>＋BOM付きUTF-8）
  function escapeHtml(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function textToAnkiHtml(str) {
    return escapeHtml(str.trim()).replace(/\r?\n/g, '<br>');
  }

  function escapeCsvCell(value) {
    const str = String(value ?? '');
    return `"${str.replace(/"/g, '""')}"`;
  }

  function buildAnkiCsv() {
    const ankiItems = state.items.filter((item) => item.status === 'anki');
    const rows = ankiItems.map((item) => {
      const frontHtml = textToAnkiHtml(item.q);
      const answerHtml = textToAnkiHtml(item.a);
      const noteHtml = textToAnkiHtml(item.note);

      let backHtml = answerHtml ? `<b>${answerHtml}</b>` : '';
      if (noteHtml) {
        backHtml += backHtml
          ? `<br><br>【補足】<br>${noteHtml}`
          : noteHtml;
      }

      const tags = normalizeTags(item.tag);

      return [
        escapeCsvCell(frontHtml),
        escapeCsvCell(backHtml),
        escapeCsvCell(tags)
      ].join(',');
    });

    // UTF-8 BOM付き + CRLF
    return '\uFEFF' + rows.join('\r\n');
  }

  // 考え方ストック Markdown 生成
  function buildNotesMarkdown() {
    const noteItems = state.items.filter((item) => item.status === 'note');
    if (noteItems.length === 0) return '';

    return noteItems.map((item) => {
      const title = item.q.trim() || '無題のテーマ';
      const tags = normalizeTags(item.tag);
      const lines = [`## ${title}`];

      if (tags) {
        const hashTags = tags.split(' ').map((t) => `#${t}`).join(' ');
        lines.push(`**タグ:** ${hashTags}`);
      }
      if (item.a.trim()) {
        lines.push('', `> **要点・結論:** ${item.a.trim().replace(/\n/g, '\n> ')}`);
      }
      if (item.note.trim()) {
        lines.push('', item.note.trim());
      }
      return lines.join('\n');
    }).join('\n\n---\n\n');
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

  // 統計・プレビューのみ更新（入力中のフォーカスを維持するため）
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

    dom.mdPreview.value = buildNotesMarkdown();
  }

  // リスト描画
  function createFieldElement(labelText, value, type, rows, fullWidth, onInput) {
    const wrapper = document.createElement('div');
    wrapper.className = fullWidth ? 'field-box field-full' : 'field-box';

    const label = document.createElement('label');
    label.textContent = labelText;

    let input;
    if (type === 'input') {
      input = document.createElement('input');
      input.type = 'text';
      input.value = value;
    } else {
      input = document.createElement('textarea');
      input.rows = rows;
      input.value = value;
    }

    input.addEventListener('input', (e) => onInput(e.target.value));
    wrapper.append(label, input);
    return wrapper;
  }

  function renderList() {
    updateSummaryAndOutputs();
    dom.itemList.innerHTML = '';

    const visibleItems = state.filter === 'all'
      ? state.items
      : state.items.filter((item) => item.status === state.filter);

    if (visibleItems.length === 0) {
      dom.emptyState.classList.remove('hidden');
      dom.emptyState.textContent = state.items.length === 0
        ? 'まだ項目がありません。STEP 1 からテキストを分解するか、「手動で1件追加」してください。'
        : 'このステータスに該当する項目はありません。';
      return;
    }

    dom.emptyState.classList.add('hidden');

    const fragment = document.createDocumentFragment();

    for (const item of visibleItems) {
      const card = document.createElement('article');
      card.className = `triage-card status-${item.status}`;
      card.dataset.id = item.id;

      // 上部操作バー
      const topbar = document.createElement('div');
      topbar.className = 'card-topbar';

      const triageGroup = document.createElement('div');
      triageGroup.className = 'triage-group';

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
          saveState();
          renderList();
        });
        triageGroup.appendChild(btn);
      }

      const btnDelete = document.createElement('button');
      btnDelete.type = 'button';
      btnDelete.className = 'btn-delete-card';
      btnDelete.textContent = '削除 ×';
      btnDelete.addEventListener('click', () => {
        state.items = state.items.filter((i) => i.id !== item.id);
        saveState();
        renderList();
      });

      topbar.append(triageGroup, btnDelete);
      card.appendChild(topbar);

      // ステータス別コンテンツ
      if (item.status === 'discard') {
        const preview = document.createElement('div');
        preview.className = 'discard-preview';
        preview.textContent = item.q || item.a || item.note || '（空の項目）';
        card.appendChild(preview);
      } else {
        const fields = document.createElement('div');
        fields.className = 'card-fields';

        const isAnki = item.status === 'anki';

        fields.appendChild(createFieldElement(
          isAnki ? '表面（質問）' : 'テーマ・見出し',
          item.q,
          'textarea',
          2,
          false,
          (val) => {
            item.q = val;
            saveState();
            updateSummaryAndOutputs();
          }
        ));

        fields.appendChild(createFieldElement(
          isAnki ? '裏面（端的な答え）' : '要点・結論',
          item.a,
          'textarea',
          2,
          false,
          (val) => {
            item.a = val;
            saveState();
            updateSummaryAndOutputs();
          }
        ));

        fields.appendChild(createFieldElement(
          isAnki ? '補足解説（裏面に結合されます）' : '病態生理・鑑別フロー・比較メモ（Markdown可）',
          item.note,
          'textarea',
          isAnki ? 2 : 4,
          true,
          (val) => {
            item.note = val;
            saveState();
            updateSummaryAndOutputs();
          }
        ));

        fields.appendChild(createFieldElement(
          'タグ（半角スペース区切り）',
          item.tag,
          'input',
          1,
          true,
          (val) => {
            item.tag = val;
            saveState();
            updateSummaryAndOutputs();
          }
        ));

        card.appendChild(fields);
      }

      fragment.appendChild(card);
    }

    dom.itemList.appendChild(fragment);
  }

  // イベント登録
  function bindEvents() {
    dom.promptPreviewText.textContent = GEMINI_PROMPT;

    dom.btnCopyPrompt.addEventListener('click', async () => {
      try {
        await copyToClipboard(GEMINI_PROMPT);
        showToast('Gemini用変換プロンプトをコピーしました');
      } catch {
        showToast('コピーに失敗しました。プロンプトを表示して手動コピーしてください');
      }
    });

    dom.btnTogglePrompt.addEventListener('click', () => {
      const isHidden = dom.promptPreviewBox.classList.toggle('hidden');
      dom.btnTogglePrompt.textContent = isHidden ? 'プロンプト内容を表示' : 'プロンプト内容を閉じる';
    });

    dom.btnInsertSample.addEventListener('click', () => {
      dom.rawInput.value = SAMPLE_INPUT;
      dom.rawInput.focus();
      showToast('サンプルを投入欄に入力しました。「リストに分解して追加」を押してください');
    });

    dom.btnParseAdd.addEventListener('click', () => {
      const text = dom.rawInput.value;
      if (!text.trim()) {
        showToast('投入するテキストを貼り付けてください');
        return;
      }
      const newItems = parseBulkText(text);
      if (newItems.length === 0) {
        showToast('取り込める項目が見つかりませんでした');
        return;
      }
      state.items.push(...newItems);
      dom.rawInput.value = '';
      saveState();
      renderList();
      showToast(`${newItems.length} 件をリストに追加しました`);
    });

    dom.btnAddManual.addEventListener('click', () => {
      const defaultStatus = state.filter === 'note' ? 'note' : 'anki';
      state.items.unshift({
        id: generateId(),
        status: defaultStatus,
        q: '',
        a: '',
        note: '',
        tag: ''
      });
      saveState();
      renderList();
      showToast('新しいカードを先頭に追加しました');
    });

    dom.btnClearInput.addEventListener('click', () => {
      dom.rawInput.value = '';
      dom.rawInput.focus();
    });

    dom.filterTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        state.filter = tab.dataset.filter;
        dom.filterTabs.forEach((t) => t.classList.toggle('active', t === tab));
        renderList();
      });
    });

    dom.btnDownloadCsv.addEventListener('click', () => {
      const ankiCount = state.items.filter((i) => i.status === 'anki').length;
      if (ankiCount === 0) {
        showToast('「Anki行き」に仕分けられた項目がありません');
        return;
      }
      const csvContent = buildAnkiCsv();
      downloadBlob(csvContent, `anki_cards_${formatTimestamp()}.csv`, 'text/csv;charset=utf-8;');
      showToast(`Anki用CSV（${ankiCount}件）をダウンロードしました`);
    });

    dom.btnCopyMd.addEventListener('click', async () => {
      const md = buildNotesMarkdown();
      if (!md) {
        showToast('「考え方行き」に仕分けられた項目がありません');
        return;
      }
      try {
        await copyToClipboard(md);
        showToast('考え方ストック（Markdown）をコピーしました');
      } catch {
        showToast('コピーに失敗しました');
      }
    });

    dom.btnDownloadMd.addEventListener('click', () => {
      const md = buildNotesMarkdown();
      if (!md) {
        showToast('「考え方行き」に仕分けられた項目がありません');
        return;
      }
      downloadBlob(md, `study_notes_${formatTimestamp()}.md`, 'text/markdown;charset=utf-8;');
      showToast('Markdownファイルをダウンロードしました');
    });

    dom.btnResetAll.addEventListener('click', () => {
      if (state.items.length === 0) {
        showToast('すでにリストは空です');
        return;
      }
      if (!window.confirm(`作業中の ${state.items.length} 件をすべて削除してリセットしますか？`)) {
        return;
      }
      state.items = [];
      state.filter = 'all';
      dom.filterTabs.forEach((t) => t.classList.toggle('active', t.dataset.filter === 'all'));
      saveState();
      renderList();
      showToast('作業リストをリセットしました');
    });
  }

  // 初期化
  loadState();
  bindEvents();
  renderList();
})();
