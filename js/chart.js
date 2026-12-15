/**
 * js/chart.js
 * 月間・年間の収支＆カテゴリ別グラフ描画
 */

let categoryChartInstance = null;
let trendChartInstance = null;

const MATTE_PALETTE = [
  '#3D7A74', // セージグリーン
  '#C87A57', // テラコッタ
  '#6B8CAE', // スレートブルー
  '#D4A359', // マスタードオーカー
  '#8C7AA9', // ダスティパープル
  '#7A9E7E', // モスグリーン
  '#B86B77', // オールドローズ
  '#8C939A'  // ウォームグレー
];

function renderAnalyticsCharts(transactions, mode, selectedMonth, selectedYear) {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const textColor = isDark ? '#A39E96' : '#6E6A65';
  const gridColor = isDark ? '#36332F' : '#E5E1D8';

  const filteredTx = transactions.filter(tx => {
    if (mode === 'monthly') {
      return tx.date.startsWith(selectedMonth);
    } else {
      return tx.date.startsWith(selectedYear);
    }
  });

  // 1. カテゴリ別支出の集計
  const categorySums = {};
  filteredTx
    .filter(tx => tx.type === 'expense')
    .forEach(tx => {
      categorySums[tx.category] = (categorySums[tx.category] || 0) + tx.amount;
    });

  const catLabels = Object.keys(categorySums);
  const catData = Object.values(categorySums);

  const catCtx = document.getElementById('categoryChart').getContext('2d');
  if (categoryChartInstance) categoryChartInstance.destroy();

  categoryChartInstance = new Chart(catCtx, {
    type: 'doughnut',
    data: {
      labels: catLabels.length ? catLabels : ['データなし'],
      datasets: [{
        data: catData.length ? catData : [1],
        backgroundColor: catData.length ? MATTE_PALETTE : [gridColor],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      cutout: '64%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: textColor, boxWidth: 12, padding: 14 }
        },
        tooltip: {
          enabled: catData.length > 0
        }
      }
    }
  });

  // 2. 収支推移の集計
  const trendCtx = document.getElementById('trendChart').getContext('2d');
  if (trendChartInstance) trendChartInstance.destroy();

  let labels = [];
  let incomeSeries = [];
  let expenseSeries = [];

  if (mode === 'monthly') {
    const [y, m] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const dayStr = `${selectedMonth}-${String(d).padStart(2, '0')}`;
      labels.push(`${d}日`);
      const dayTxs = filteredTx.filter(tx => tx.date === dayStr);
      incomeSeries.push(dayTxs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0));
      expenseSeries.push(dayTxs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0));
    }
  } else {
    for (let m = 1; m <= 12; m++) {
      const monthStr = `${selectedYear}-${String(m).padStart(2, '0')}`;
      labels.push(`${m}月`);
      const monthTxs = filteredTx.filter(tx => tx.date.startsWith(monthStr));
      incomeSeries.push(monthTxs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0));
      expenseSeries.push(monthTxs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0));
    }
  }

  trendChartInstance = new Chart(trendCtx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: '収入',
          data: incomeSeries,
          backgroundColor: isDark ? '#5BA39B' : '#3D7A74',
          borderRadius: 6
        },
        {
          label: '支出',
          data: expenseSeries,
          backgroundColor: isDark ? '#E0756E' : '#C85A53',
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      scales: {
        x: {
          ticks: { color: textColor, maxRotation: 0, autoSkip: true, maxTicksLimit: 12 },
          grid: { display: false }
        },
        y: {
          ticks: { color: textColor },
          grid: { color: gridColor }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: textColor, boxWidth: 12 }
        }
      }
    }
  });
}