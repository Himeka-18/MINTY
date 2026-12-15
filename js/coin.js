/**
 * js/coin.js
 * SVGによる金種ビジュアル表示 ＆ お釣り最適化計算エンジン
 */

const DENOMINATIONS = [10000, 5000, 1000, 500, 100, 50, 10, 5, 1];

// 各金種のマットなSVGイラストを生成する関数（small=trueでお釣り結果用のコンパクト版）
function getMoneySVG(denom, small = false) {
  const scale = small ? 0.72 : 1;

  // 紙幣（10000, 5000, 1000）
  if (denom >= 1000) {
    const colors = {
      10000: { bg: '#D6CEC2', stroke: '#8E8271', text: '#4A4238', label: '10,000' },
      5000:  { bg: '#D3C9D8', stroke: '#7D6E85', text: '#3F3545', label: '5,000' },
      1000:  { bg: '#C6D4DC', stroke: '#667E8C', text: '#2F3E47', label: '1,000' }
    };
    const c = colors[denom];
    const w = Math.round(96 * scale);
    const h = Math.round(50 * scale);
    return `
      <svg width="${w}" height="${h}" viewBox="0 0 96 50" fill="none">
        <rect x="2" y="2" width="92" height="46" rx="8" fill="${c.bg}" stroke="${c.stroke}" stroke-width="2"/>
        <rect x="8" y="8" width="80" height="34" rx="4" stroke="${c.stroke}" stroke-width="1" stroke-dasharray="3 2"/>
        <circle cx="24" cy="25" r="8" fill="${c.stroke}" fill-opacity="0.25"/>
        <text x="58" y="30" text-anchor="middle" fill="${c.text}" font-size="13" font-weight="700" font-family="sans-serif">¥${c.label}</text>
      </svg>
    `;
  }

  // 硬貨（500, 100, 50, 10, 5, 1）
  const coinStyles = {
    500: { size: 58, fill: '#DCD5C1', stroke: '#9E9377', text: '#4A4332', hole: false },
    100: { size: 52, fill: '#D5D8DC', stroke: '#8A9096', text: '#383C40', hole: false },
    50:  { size: 48, fill: '#D5D8DC', stroke: '#8A9096', text: '#383C40', hole: true },
    10:  { size: 50, fill: '#C99E82', stroke: '#8C6246', text: '#472E1E', hole: false },
    5:   { size: 46, fill: '#DEC68B', stroke: '#9E8547', text: '#4D3E19', hole: true },
    1:   { size: 42, fill: '#E3E6E8', stroke: '#9FA5AA', text: '#45494D', hole: false }
  };

  const s = coinStyles[denom];
  const r = s.size / 2;
  const boxSize = Math.round(60 * scale);

  if (s.hole) {
    return `
      <svg width="${boxSize}" height="${boxSize}" viewBox="0 0 60 60" fill="none">
        <circle cx="30" cy="30" r="${r - 2}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="2"/>
        <circle cx="30" cy="30" r="6" fill="var(--bg-surface)" stroke="${s.stroke}" stroke-width="1.5"/>
        <text x="30" y="16" text-anchor="middle" fill="${s.text}" font-size="10" font-weight="700" font-family="sans-serif">${denom}</text>
      </svg>
    `;
  } else {
    return `
      <svg width="${boxSize}" height="${boxSize}" viewBox="0 0 60 60" fill="none">
        <circle cx="30" cy="30" r="${r - 2}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="2"/>
        <circle cx="30" cy="30" r="${r - 6}" stroke="${s.stroke}" stroke-width="1" stroke-opacity="0.5"/>
        <text x="30" y="34" text-anchor="middle" fill="${s.text}" font-size="13" font-weight="700" font-family="sans-serif">${denom}</text>
      </svg>
    `;
  }
}

function breakdownAmount(amount) {
  const result = {};
  let rem = amount;
  for (const d of DENOMINATIONS) {
    const count = Math.floor(rem / d);
    if (count > 0) {
      result[d] = count;
      rem %= d;
    }
  }
  return result;
}

function countTotalPieces(coinMap) {
  return Object.values(coinMap).reduce((sum, n) => sum + n, 0);
}

function calcTotalMoney(coinMap) {
  return DENOMINATIONS.reduce((sum, d) => sum + d * (coinMap[d] || 0), 0);
}

function findOptimalPayment(wallet, payAmount) {
  const totalWalletMoney = calcTotalMoney(wallet);
  if (payAmount <= 0 || totalWalletMoney < payAmount) {
    return null;
  }

  let bestCombo = null;
  let minRemainingPieces = Infinity;
  let minChangeAmount = Infinity;

  function search(index, currentSum, currentCombo) {
    if (currentSum >= payAmount) {
      const changeAmount = currentSum - payAmount;
      const changeBreakdown = breakdownAmount(changeAmount);

      const paidPieces = countTotalPieces(currentCombo);
      const changePieces = countTotalPieces(changeBreakdown);
      const initialPieces = countTotalPieces(wallet);
      const afterPieces = initialPieces - paidPieces + changePieces;

      if (
        afterPieces < minRemainingPieces ||
        (afterPieces === minRemainingPieces && changeAmount < minChangeAmount)
      ) {
        minRemainingPieces = afterPieces;
        minChangeAmount = changeAmount;
        bestCombo = {
          payMap: { ...currentCombo },
          payTotal: currentSum,
          changeTotal: changeAmount,
          changeMap: changeBreakdown
        };
      }
      return;
    }

    if (index >= DENOMINATIONS.length) return;

    const denom = DENOMINATIONS[index];
    const maxCount = wallet[denom] || 0;

    for (let c = 0; c <= maxCount; c++) {
      if (c > 0) currentCombo[denom] = c;
      else delete currentCombo[denom];

      search(index + 1, currentSum + denom * c, currentCombo);

      if (currentSum + denom * c >= payAmount) break;
    }
    delete currentCombo[denom];
  }

  search(0, 0, {});
  return bestCombo;
}