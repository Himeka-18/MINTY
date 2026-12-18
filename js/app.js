/**
 * js/app.js
 * MINTY メインロジック（全機能連動・支払い方法管理・初回チュートリアル）
 */

const STORAGE_KEY = 'minty_app_data_v2';

// 初期データ構造
let appState = {
  hasCompletedTutorial: false,
  theme: 'light',
  features: {
    weeklyBudget: true,
    emoney: true,
    credit: true
  },
  wallet: {
    10000: 0, 5000: 0, 1000: 0,
    500: 0, 100: 0, 50: 0, 10: 0, 5: 0, 1: 0
  },
  paypayBalance: 0,
  icBalance: 0,
  creditLimit: 100000,
  weeklyBudgetLimit: 10000,
  weekStartDate: getTodayStr(),
  savingsTotal: 0,
  savingsGoal: 100000,
  transactions: [], // { id, type, method, date, category, amount, memo, archivedWeek }
  fixedCosts: []    // { id, name, amount }
};

let chartMode = 'monthly';
let lastCalculatedPayment = null;

// 支払い方法の表示ラベル＆SVGアイコン
const PAYMENT_METHODS = {
  cash: {
    label: '現金',
    svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M9 12h6"/></svg>'
  },
  credit: {
    label: 'クレカ',
    svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="3"/><line x1="2" y1="10" x2="22" y2="10"/></svg>'
  },
  paypay: {
    label: 'PayPay',
    svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="2" width="14" height="20" rx="3"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>'
  },
  ic: {
    label: '交通系IC',
    svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 15h10M7 9h4"/></svg>'
  }
};

function getTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentMonthStr() {
  return getTodayStr().slice(0, 7); // YYYY-MM
}

function formatYen(num) {
  return '¥' + Number(num || 0).toLocaleString('ja-JP');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ==================== データ保存・読み込み ====================
function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      appState = {
        ...appState,
        ...parsed,
        features: { ...appState.features, ...(parsed.features || {}) },
        wallet: { ...appState.wallet, ...(parsed.wallet || {}) }
      };
    } catch (e) {
      console.error('データ読み込みエラー:', e);
    }
  }
  applyTheme(appState.theme);
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
}

function applyTheme(theme) {
  appState.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  saveState();
}

// ==================== 画面全体の再描画（全連動） ====================
function updateAllUI() {
  // 1. 機能表示のON/OFF反映
  const { weeklyBudget, emoney, credit } = appState.features;
  document.getElementById('card-weekly-budget').classList.toggle('hidden', !weeklyBudget);
  document.getElementById('card-emoney-status').classList.toggle('hidden', !emoney);
  document.getElementById('card-credit-status').classList.toggle('hidden', !credit);

  const accountsSection = document.getElementById('payment-accounts-section');
  accountsSection.classList.toggle('hidden', !emoney && !credit);

  // 管理タブのチェックボックス同期
  document.getElementById('toggle-feat-weekly').checked = weeklyBudget;
  document.getElementById('toggle-feat-emoney').checked = emoney;
  document.getElementById('toggle-feat-credit').checked = credit;

  // 2. 現金・電子マネー・手元合計・貯金の計算
  const walletTotal = calcTotalMoney(appState.wallet);
  const emoneyTotal = emoney ? (appState.paypayBalance + appState.icBalance) : 0;
  const liquidAssets = walletTotal + emoneyTotal;

  document.getElementById('liquid-assets').textContent = formatYen(liquidAssets);
  document.getElementById('wallet-total-display').textContent = formatYen(walletTotal);
  document.getElementById('wallet-tab-total').textContent = formatYen(walletTotal);
  document.getElementById('savings-total-display').textContent = formatYen(appState.savingsTotal);
  document.getElementById('tools-savings-total').textContent = formatYen(appState.savingsTotal);

  // 電子マネー表示
  document.getElementById('home-paypay-balance').textContent = formatYen(appState.paypayBalance);
  document.getElementById('home-ic-balance').textContent = formatYen(appState.icBalance);
  document.getElementById('input-paypay-balance').value = appState.paypayBalance;
  document.getElementById('input-ic-balance').value = appState.icBalance;

  // 3. クレジットカード今月の利用枠計算
  const currentMonth = getCurrentMonthStr();
  const creditSpent = appState.transactions
    .filter(tx => tx.type === 'expense' && tx.method === 'credit' && tx.date.startsWith(currentMonth))
    .reduce((sum, tx) => sum + tx.amount, 0);

  const creditRemaining = appState.creditLimit - creditSpent;
  const creditRatio = appState.creditLimit > 0
    ? Math.max(0, Math.min(100, (creditRemaining / appState.creditLimit) * 100))
    : 0;

  document.getElementById('credit-limit-display').textContent = formatYen(appState.creditLimit);
  document.getElementById('credit-spent').textContent = formatYen(creditSpent);
  document.getElementById('credit-remaining').textContent = formatYen(creditRemaining);
  document.getElementById('input-credit-limit').value = appState.creditLimit;

  const creditBar = document.getElementById('credit-progress-bar');
  creditBar.style.width = `${creditRatio}%`;
  creditBar.classList.toggle('danger', creditRemaining < 0);

  // 4. 目標貯金の計算
  const remainingGoal = Math.max(0, appState.savingsGoal - appState.savingsTotal);
  const goalPercent = appState.savingsGoal > 0
    ? Math.min(100, Math.round((appState.savingsTotal / appState.savingsGoal) * 100))
    : 0;

  document.getElementById('savings-remaining').textContent = formatYen(remainingGoal);
  document.getElementById('savings-goal-input').value = appState.savingsGoal;
  document.getElementById('savings-progress-bar').style.width = `${goalPercent}%`;
  document.getElementById('savings-percent').textContent = `${goalPercent}%`;

  // 5. 今週の予算（毎週リセット機能）
  const weeklySpent = appState.transactions
    .filter(tx => tx.type === 'expense' && !tx.archivedWeek && tx.date >= appState.weekStartDate)
    .reduce((sum, tx) => sum + tx.amount, 0);

  const weeklyRemaining = appState.weeklyBudgetLimit - weeklySpent;
  const budgetRatio = appState.weeklyBudgetLimit > 0
    ? Math.max(0, Math.min(100, (weeklyRemaining / appState.weeklyBudgetLimit) * 100))
    : 0;

  document.getElementById('weekly-budget-limit-display').textContent = formatYen(appState.weeklyBudgetLimit);
  document.getElementById('weekly-spent').textContent = formatYen(weeklySpent);
  document.getElementById('weekly-remaining').textContent = formatYen(weeklyRemaining);

  const progressBar = document.getElementById('weekly-progress-bar');
  progressBar.style.width = `${budgetRatio}%`;
  progressBar.classList.toggle('danger', weeklyRemaining < 0);

  // 6. リスト・SVGグリッド描画
  renderTransactionList(document.getElementById('transaction-list'), 5);
  renderWalletGrid();
  renderFixedCosts();

  if (document.getElementById('tab-analytics').classList.contains('active')) {
    refreshCharts();
  }
}

// ==================== 収支履歴リスト描画（件数制限対応） ====================
function renderTransactionList(targetUl, limit = null) {
  targetUl.innerHTML = '';
  const sorted = [...appState.transactions].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const items = limit ? sorted.slice(0, limit) : sorted;

  if (items.length === 0) {
    targetUl.innerHTML = '<li class="card-sub" style="padding: 12px 0;">まだ記録がありません。</li>';
    return;
  }

  items.forEach(tx => {
    const li = document.createElement('li');
    li.className = 'tx-item';
    const sign = tx.type === 'income' ? '+' : '-';
    const methodInfo = PAYMENT_METHODS[tx.method || 'cash'] || PAYMENT_METHODS.cash;

    li.innerHTML = `
      <div class="tx-info">
        <div class="tx-cat-row">
          <span class="tx-cat">${escapeHtml(tx.category)}</span>
          <span class="method-badge">${methodInfo.svg} ${methodInfo.label}</span>
        </div>
        <span class="tx-meta">${tx.date}${tx.memo ? ` ・ ${escapeHtml(tx.memo)}` : ''}</span>
      </div>
      <div class="tx-right">
        <span class="tx-amount ${tx.type}">${sign}${formatYen(tx.amount)}</span>
        <button class="delete-btn" data-id="${tx.id}" title="削除">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      </div>
    `;

    li.querySelector('.delete-btn').addEventListener('click', () => {
      deleteTransaction(tx.id);
    });

    targetUl.appendChild(li);
  });
}

// 履歴削除時の残高復元連動
function deleteTransaction(id) {
  const tx = appState.transactions.find(t => t.id === id);
  if (!tx) return;

  // PayPayや交通系ICの残高を元に戻す
  const delta = tx.type === 'expense' ? tx.amount : -tx.amount;
  if (tx.method === 'paypay') {
    appState.paypayBalance = Math.max(0, appState.paypayBalance + delta);
  } else if (tx.method === 'ic') {
    appState.icBalance = Math.max(0, appState.icBalance + delta);
  }

  appState.transactions = appState.transactions.filter(t => t.id !== id);
  saveState();
  updateAllUI();

  if (!document.getElementById('modal-all-tx').classList.contains('hidden')) {
    renderTransactionList(document.getElementById('all-transaction-list'), null);
  }
}

// ==================== 財布：SVG金種グリッド描画 ====================
function renderWalletGrid() {
  const billsGrid = document.getElementById('bills-grid');
  const coinsGrid = document.getElementById('coins-grid');
  billsGrid.innerHTML = '';
  coinsGrid.innerHTML = '';

  DENOMINATIONS.forEach(denom => {
    const count = appState.wallet[denom] || 0;
    const item = document.createElement('div');
    item.className = 'money-item';
    item.innerHTML = `
      <button type="button" class="money-svg-btn" title="タップで＋1枚">
        ${getMoneySVG(denom)}
      </button>
      <div class="money-controls">
        <button type="button" class="minus-btn" title="1枚減らす">−</button>
        <span class="count-badge">${count}枚</span>
      </div>
    `;

    item.querySelector('.money-svg-btn').addEventListener('click', () => {
      appState.wallet[denom] = (appState.wallet[denom] || 0) + 1;
      saveState();
      updateAllUI();
    });

    item.querySelector('.minus-btn').addEventListener('click', () => {
      if ((appState.wallet[denom] || 0) > 0) {
        appState.wallet[denom] -= 1;
        saveState();
        updateAllUI();
      }
    });

    if (denom >= 1000) {
      billsGrid.appendChild(item);
    } else {
      coinsGrid.appendChild(item);
    }
  });
}

// ==================== 固定費・サブスク描画 ====================
function renderFixedCosts() {
  const listEl = document.getElementById('fixed-cost-list');
  const totalEl = document.getElementById('fixed-cost-total');
  listEl.innerHTML = '';

  const total = appState.fixedCosts.reduce((s, item) => s + item.amount, 0);
  totalEl.textContent = formatYen(total);

  if (appState.fixedCosts.length === 0) {
    listEl.innerHTML = '<li class="card-sub" style="padding: 8px 0;">登録された固定費はありません。</li>';
    return;
  }

  appState.fixedCosts.forEach(item => {
    const li = document.createElement('li');
    li.className = 'tx-item';
    li.innerHTML = `
      <span class="tx-cat">${escapeHtml(item.name)}</span>
      <div class="tx-right">
        <span class="tx-amount">${formatYen(item.amount)} / 月</span>
        <button class="delete-btn" title="削除">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    `;
    li.querySelector('.delete-btn').addEventListener('click', () => {
      appState.fixedCosts = appState.fixedCosts.filter(f => f.id !== item.id);
      saveState();
      updateAllUI();
    });
    listEl.appendChild(li);
  });
}

// ==================== グラフ初期化・更新 ====================
function initChartFilters() {
  const monthPicker = document.getElementById('chart-month-picker');
  const yearPicker = document.getElementById('chart-year-picker');
  const now = new Date();
  const currentYear = now.getFullYear();
  monthPicker.value = getCurrentMonthStr();

  yearPicker.innerHTML = '';
  for (let y = currentYear - 3; y <= currentYear + 1; y++) {
    const opt = document.createElement('option');
    opt.value = String(y);
    opt.textContent = `${y}年`;
    if (y === currentYear) opt.selected = true;
    yearPicker.appendChild(opt);
  }
}

function refreshCharts() {
  const monthVal = document.getElementById('chart-month-picker').value;
  const yearVal = document.getElementById('chart-year-picker').value;
  renderAnalyticsCharts(appState.transactions, chartMode, monthVal, yearVal);
}

// ==================== 初回チュートリアル制御 ====================
function openTutorial(startStep = 1) {
  const modal = document.getElementById('modal-tutorial');
  modal.classList.remove('hidden');

  // 現在の機能設定をチュートリアルのチェックボックスに反映
  document.getElementById('tut-feat-weekly').checked = appState.features.weeklyBudget;
  document.getElementById('tut-feat-emoney').checked = appState.features.emoney;
  document.getElementById('tut-feat-credit').checked = appState.features.credit;

  renderTutorialWalletGrid();
  goTutorialStep(startStep);
}

function goTutorialStep(stepNum) {
  document.querySelectorAll('.step-dot').forEach(dot => {
    dot.classList.toggle('active', Number(dot.dataset.step) === stepNum);
  });
  document.querySelectorAll('.tutorial-pane').forEach(pane => {
    pane.classList.remove('active');
  });
  document.getElementById(`tutorial-step-${stepNum}`).classList.add('active');
}

function renderTutorialWalletGrid() {
  const grid = document.getElementById('tut-money-grid');
  grid.innerHTML = '';
  document.getElementById('tut-wallet-total').textContent = formatYen(calcTotalMoney(appState.wallet));

  DENOMINATIONS.forEach(denom => {
    const count = appState.wallet[denom] || 0;
    const item = document.createElement('div');
    item.className = 'money-item';
    item.innerHTML = `
      <button type="button" class="money-svg-btn">${getMoneySVG(denom, true)}</button>
      <div class="money-controls">
        <button type="button" class="minus-btn">−</button>
        <span class="count-badge">${count}枚</span>
      </div>
    `;
    item.querySelector('.money-svg-btn').addEventListener('click', () => {
      appState.wallet[denom] = (appState.wallet[denom] || 0) + 1;
      renderTutorialWalletGrid();
    });
    item.querySelector('.minus-btn').addEventListener('click', () => {
      if ((appState.wallet[denom] || 0) > 0) {
        appState.wallet[denom] -= 1;
        renderTutorialWalletGrid();
      }
    });
    grid.appendChild(item);
  });
}

function finishTutorial(saveWalletChanges) {
  appState.features.weeklyBudget = document.getElementById('tut-feat-weekly').checked;
  appState.features.emoney = document.getElementById('tut-feat-emoney').checked;
  appState.features.credit = document.getElementById('tut-feat-credit').checked;
  appState.hasCompletedTutorial = true;

  saveState();
  document.getElementById('modal-tutorial').classList.add('hidden');
  updateAllUI();
}

// ==================== イベント登録 ====================
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  initChartFilters();
  document.getElementById('tx-date').value = getTodayStr();

  // 初回起動判定
  if (!appState.hasCompletedTutorial) {
    openTutorial(1);
  }

  // ヘッダーボタン
  document.getElementById('btn-open-tutorial').addEventListener('click', () => openTutorial(1));
  document.getElementById('theme-toggle').addEventListener('click', () => {
    applyTheme(appState.theme === 'light' ? 'dark' : 'light');
    if (document.getElementById('tab-analytics').classList.contains('active')) {
      refreshCharts();
    }
  });

  // タブ切り替え＆ショートカットボタン
  function switchTab(targetId) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.target === targetId));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === targetId));
    if (targetId === 'tab-analytics') refreshCharts();
  }

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.target));
  });

  document.querySelectorAll('[data-goto]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.goto));
  });

  // チュートリアル内のステップ移動・完了
  document.querySelectorAll('[data-next-step]').forEach(btn => {
    btn.addEventListener('click', () => goTutorialStep(Number(btn.dataset.nextStep)));
  });
  document.getElementById('btn-tut-skip').addEventListener('click', () => finishTutorial(false));
  document.getElementById('btn-tut-finish').addEventListener('click', () => finishTutorial(true));

  // 収支記録フォーム（支払い方法と自動連動）
  document.getElementById('transaction-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const type = document.querySelector('input[name="tx-type"]:checked').value;
    const date = document.getElementById('tx-date').value;
    const method = document.getElementById('tx-method').value;
    const category = document.getElementById('tx-category').value;
    const amount = Number(document.getElementById('tx-amount').value);
    const memo = document.getElementById('tx-memo').value.trim();

    if (!amount || amount <= 0) return;

    // 電子マネー残高の自動増減
    if (method === 'paypay') {
      appState.paypayBalance = type === 'expense'
        ? Math.max(0, appState.paypayBalance - amount)
        : appState.paypayBalance + amount;
    } else if (method === 'ic') {
      appState.icBalance = type === 'expense'
        ? Math.max(0, appState.icBalance - amount)
        : appState.icBalance + amount;
    }

    appState.transactions.push({
      id: Date.now(),
      type,
      date,
      method,
      category,
      amount,
      memo,
      archivedWeek: false
    });

    document.getElementById('tx-amount').value = '';
    document.getElementById('tx-memo').value = '';
    saveState();
    updateAllUI();
  });

  // 「もっと見る」全履歴モーダル
  document.getElementById('btn-show-all-tx').addEventListener('click', () => {
    renderTransactionList(document.getElementById('all-transaction-list'), null);
    document.getElementById('modal-all-tx').classList.remove('hidden');
  });
  document.getElementById('btn-close-all-tx').addEventListener('click', () => {
    document.getElementById('modal-all-tx').classList.add('hidden');
  });

  // 週間予算設定＆毎週リセット
  document.getElementById('btn-set-weekly-budget').addEventListener('click', () => {
    const input = prompt('1週間の上限予算（円）を入力してください:', appState.weeklyBudgetLimit);
    if (input !== null && !isNaN(Number(input)) && Number(input) >= 0) {
      appState.weeklyBudgetLimit = Number(input);
      saveState();
      updateAllUI();
    }
  });

  document.getElementById('btn-weekly-reset').addEventListener('click', () => {
    const weeklySpent = appState.transactions
      .filter(tx => tx.type === 'expense' && !tx.archivedWeek && tx.date >= appState.weekStartDate)
      .reduce((sum, tx) => sum + tx.amount, 0);
    const remaining = appState.weeklyBudgetLimit - weeklySpent;

    const msg = remaining > 0
      ? `今週の残り予算 ${formatYen(remaining)} を貯金に回して、新しい週をスタートしますか？`
      : '今週の残り予算はありません。新しい週の予算をリセットしますか？';

    if (confirm(msg)) {
      if (remaining > 0) appState.savingsTotal += remaining;
      appState.transactions.forEach(tx => {
        if (tx.date >= appState.weekStartDate) tx.archivedWeek = true;
      });
      appState.weekStartDate = getTodayStr();
      saveState();
      updateAllUI();
    }
  });

  // お釣りスマート計算（SVGビジュアル出力）
  document.getElementById('btn-calc-change').addEventListener('click', () => {
    const payAmount = Number(document.getElementById('pay-amount-input').value);
    const resultBox = document.getElementById('change-result-box');

    if (!payAmount || payAmount <= 0) {
      alert('支払う金額を入力してください。');
      return;
    }

    const res = findOptimalPayment(appState.wallet, payAmount);
    resultBox.classList.remove('hidden');

    if (!res) {
      lastCalculatedPayment = null;
      resultBox.innerHTML = `<div class="result-title">財布の現金が足りません</div><p class="card-sub">現在の財布合計は ${formatYen(calcTotalMoney(appState.wallet))} です。</p>`;
      return;
    }

    lastCalculatedPayment = { payAmount, ...res };

    const payCards = DENOMINATIONS
      .filter(d => res.payMap[d])
      .map(d => `
        <div class="svg-chip-card">
          ${getMoneySVG(d, true)}
          <span class="svg-chip-count">× ${res.payMap[d]}枚</span>
        </div>
      `).join('');

    const changeCards = res.changeTotal === 0
      ? '<span class="method-badge">お釣りなし（ぴったり！）</span>'
      : DENOMINATIONS
          .filter(d => res.changeMap[d])
          .map(d => `
            <div class="svg-chip-card">
              ${getMoneySVG(d, true)}
              <span class="svg-chip-count">× ${res.changeMap[d]}枚</span>
            </div>
          `).join('');

    resultBox.innerHTML = `
      <div class="result-title">おすすめの出し方（合計 ${formatYen(res.payTotal)}）</div>
      <div class="svg-breakdown-grid">${payCards}</div>
      <div class="card-sub">戻ってくるお釣り: <strong>${formatYen(res.changeTotal)}</strong></div>
      <div class="svg-breakdown-grid">${changeCards}</div>
      <button type="button" id="btn-apply-smart-pay" class="btn btn-primary btn-sm">この内容で支払う（財布と支出に自動反映）</button>
    `;

    document.getElementById('btn-apply-smart-pay').addEventListener('click', () => {
      if (!lastCalculatedPayment) return;
      const { payAmount, payMap, changeMap } = lastCalculatedPayment;

      DENOMINATIONS.forEach(d => {
        if (payMap[d]) appState.wallet[d] -= payMap[d];
        if (changeMap[d]) appState.wallet[d] = (appState.wallet[d] || 0) + changeMap[d];
      });

      appState.transactions.push({
        id: Date.now(),
        type: 'expense',
        date: getTodayStr(),
        method: 'cash',
        category: '食費',
        amount: payAmount,
        memo: 'スマート支払い',
        archivedWeek: false
      });

      document.getElementById('pay-amount-input').value = '';
      resultBox.classList.add('hidden');
      lastCalculatedPayment = null;
      saveState();
      updateAllUI();
    });
  });

  // 財布リセット
  document.getElementById('btn-reset-coins').addEventListener('click', () => {
    if (confirm('財布の紙幣・硬貨をすべて0枚にしますか？')) {
      DENOMINATIONS.forEach(d => { appState.wallet[d] = 0; });
      saveState();
      updateAllUI();
    }
  });

  // グラフ切り替え
  document.getElementById('btn-chart-monthly').addEventListener('click', (e) => {
    chartMode = 'monthly';
    e.target.className = 'btn btn-primary btn-sm';
    document.getElementById('btn-chart-yearly').className = 'btn btn-soft btn-sm';
    document.getElementById('chart-month-picker').classList.remove('hidden');
    document.getElementById('chart-year-picker').classList.add('hidden');
    refreshCharts();
  });

  document.getElementById('btn-chart-yearly').addEventListener('click', (e) => {
    chartMode = 'yearly';
    e.target.className = 'btn btn-primary btn-sm';
    document.getElementById('btn-chart-monthly').className = 'btn btn-soft btn-sm';
    document.getElementById('chart-month-picker').classList.add('hidden');
    document.getElementById('chart-year-picker').classList.remove('hidden');
    refreshCharts();
  });

  document.getElementById('chart-month-picker').addEventListener('change', refreshCharts);
  document.getElementById('chart-year-picker').addEventListener('change', refreshCharts);

  // 電子マネー残高・クレカ上限の更新
  document.getElementById('btn-save-paypay').addEventListener('click', () => {
    appState.paypayBalance = Math.max(0, Number(document.getElementById('input-paypay-balance').value) || 0);
    saveState();
    updateAllUI();
  });

  document.getElementById('btn-save-ic').addEventListener('click', () => {
    appState.icBalance = Math.max(0, Number(document.getElementById('input-ic-balance').value) || 0);
    saveState();
    updateAllUI();
  });

  document.getElementById('btn-save-credit').addEventListener('click', () => {
    appState.creditLimit = Math.max(0, Number(document.getElementById('input-credit-limit').value) || 0);
    saveState();
    updateAllUI();
  });

  // 貯金設定＆増減
  document.getElementById('btn-save-goal').addEventListener('click', () => {
    appState.savingsGoal = Math.max(0, Number(document.getElementById('savings-goal-input').value) || 0);
    saveState();
    updateAllUI();
  });

  document.getElementById('btn-add-savings').addEventListener('click', () => {
    const val = Number(document.getElementById('manual-savings-input').value);
    if (val > 0) {
      appState.savingsTotal += val;
      document.getElementById('manual-savings-input').value = '';
      saveState();
      updateAllUI();
    }
  });

  document.getElementById('btn-sub-savings').addEventListener('click', () => {
    const val = Number(document.getElementById('manual-savings-input').value);
    if (val > 0) {
      appState.savingsTotal = Math.max(0, appState.savingsTotal - val);
      document.getElementById('manual-savings-input').value = '';
      saveState();
      updateAllUI();
    }
  });

  // 固定費の追加＆今月の支出へ一括記録
  document.getElementById('fixed-cost-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('fixed-name').value.trim();
    const amount = Number(document.getElementById('fixed-amount').value);
    if (!name || amount <= 0) return;

    appState.fixedCosts.push({ id: Date.now(), name, amount });
    document.getElementById('fixed-name').value = '';
    document.getElementById('fixed-amount').value = '';
    saveState();
    updateAllUI();
  });

  document.getElementById('btn-record-fixed-all').addEventListener('click', () => {
    if (appState.fixedCosts.length === 0) {
      alert('先に固定費を登録してください。');
      return;
    }
    const total = appState.fixedCosts.reduce((s, f) => s + f.amount, 0);
    if (confirm(`登録されている固定費（合計 ${formatYen(total)}）を、今日の支出として記録しますか？`)) {
      const today = getTodayStr();
      appState.fixedCosts.forEach((f, idx) => {
        appState.transactions.push({
          id: Date.now() + idx,
          type: 'expense',
          date: today,
          method: 'credit',
          category: '固定費',
          amount: f.amount,
          memo: f.name,
          archivedWeek: true
        });
      });
      saveState();
      updateAllUI();
      alert('固定費を今月の支出に記録しました！');
    }
  });

  // 管理タブの機能ON/OFFトグル
  document.getElementById('toggle-feat-weekly').addEventListener('change', (e) => {
    appState.features.weeklyBudget = e.target.checked;
    saveState();
    updateAllUI();
  });
  document.getElementById('toggle-feat-emoney').addEventListener('change', (e) => {
    appState.features.emoney = e.target.checked;
    saveState();
    updateAllUI();
  });
  document.getElementById('toggle-feat-credit').addEventListener('change', (e) => {
    appState.features.credit = e.target.checked;
    saveState();
    updateAllUI();
  });

  // データ書き出し・読み込み
  document.getElementById('btn-export-data').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `minty_backup_${getTodayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('import-data-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const imported = JSON.parse(ev.target.result);
        appState = {
          ...appState,
          ...imported,
          features: { ...appState.features, ...(imported.features || {}) },
          wallet: { ...appState.wallet, ...(imported.wallet || {}) }
        };
        saveState();
        applyTheme(appState.theme);
        updateAllUI();
        alert('バックアップデータを読み込みました！');
      } catch (err) {
        alert('ファイルの形式が正しくありません。');
      }
    };
    reader.readAsText(file);
  });

  updateAllUI();
});