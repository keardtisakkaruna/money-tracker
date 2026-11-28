const GAS_API_URL = "https://script.google.com/macros/s/AKfycbwFfGfF-diWc8gEZ9Z_suegjq0ajOqpKcZs-H0Nc5jBhTEXoKxXOUb5eHoPrtXtxR08/exec";
  let currentAccount = 'main';

  const FALLBACK_CATEGORIES = {
    income: ["เงินเดือน", "รายได้เสริม", "โบนัส", "ปรับยอดบัญชี", "อื่นๆ"],
    expense: [
      {
        group: "ค่าใช้จ่ายหลัก (รายเดือน)",
        items: ["ค่าไฟบ้าน", "ค่าไฟห้อง", "ค่าบัตร KTC", "ค่าผ่อน I phone", "ค่าโทรศัพท์เรา", "ค่าโทรศัพท์พ่อ", "ค่าโทรศัพท์เเม่", "ค่าประกันเรา", "ค่าเน็ต 3BB", "shopee pay", "ค่าข้าวกลางวัน", "ค่า google Ultra", "ค่าเก็บออม Kept"]
      },
      {
        group: "ค่าใช้จ่ายเพิ่มเติม (จิปาถะ)",
        items: ["กิน", "ซื้อของเข้าบ้าน", "คนยืม", "เที่ยว", "เติมน้ำมัน", "เติมเกม", "ปรับยอดบัญชี", "อื่นๆ"]
      }
    ]
  };

  let appData = {
    summary: { income: 0, expense: 0, balance: 0, cycleText: "ยอดคงเหลือ", startDate: "", endDate: "2099-12-31", salaryDates: [] },
    categories: FALLBACK_CATEGORIES,
    recentTransactions: [],
    allTransactions: [],
    billStatus: []
  };

  function getTodayLocalStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, '0') + "-" + String(d.getDate()).padStart(2, '0');
  }

  function formatThaiDateShort(ymdStr) {
    if (!ymdStr) return "";
    const parts = ymdStr.split("-");
    const thMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    return `${parseInt(parts[2], 10)} ${thMonths[parseInt(parts[1], 10) - 1]}`;
  }

  function isGasEnvironment() {
    return typeof google !== 'undefined' && google.script && google.script.run;
  }

  const PIN_STORAGE_KEY = 'money_tracker_access_pin';

  function getSavedPin() {
    try {
      return localStorage.getItem(PIN_STORAGE_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  function showPinLock(errMsg = '') {
    const overlay = document.getElementById('pin-lock-overlay');
    if (!overlay) return;
    overlay.style.display = 'flex';
    document.getElementById('pin-error-msg').innerText = errMsg;
    const inp = document.getElementById('pin-unlock-input');
    inp.value = '';
    setTimeout(() => inp.focus(), 100);
  }

  function hidePinLock() {
    const overlay = document.getElementById('pin-lock-overlay');
    if (overlay) overlay.style.display = 'none';
  }

  function submitPinUnlock(event) {
    if (event) event.preventDefault();
    const inp = document.getElementById('pin-unlock-input');
    const pinVal = String(inp.value || '').trim();
    if (pinVal.length < 4) return;

    const btn = document.getElementById('pin-submit-btn');
    const errEl = document.getElementById('pin-error-msg');
    errEl.innerText = 'กำลังตรวจสอบรหัส...';
    btn.disabled = true;

    fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'verifyPin', pin: pinVal })
    })
      .then(r => r.json())
      .then(res => {
        btn.disabled = false;
        if (res && res.success) {
          try { localStorage.setItem(PIN_STORAGE_KEY, pinVal); } catch (e) {}
          hidePinLock();
          showToast("ปลดล็อกสำเร็จ! ระบบจำรหัสไว้ในเครื่องนี้แล้ว");
          loadInitialDataWithCache('main');
          setTimeout(() => {
            loadInitialDataWithCache('kept');
            loadInitialDataWithCache('kplus');
          }, 800);
        } else {
          errEl.innerText = 'รหัส PIN ไม่ถูกต้อง กรุณาลองอีกครั้ง';
          inp.value = '';
          inp.focus();
        }
      })
      .catch(() => {
        btn.disabled = false;
        errEl.innerText = 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่';
      });
  }

  // Unified API Caller (Works on both GitHub Pages via fetch and inside GAS via google.script.run)
  function callBackend(action, payload, onSuccess, onFailure) {
    const errHandler = onFailure || onError;
    if (isGasEnvironment()) {
      const runner = google.script.run.withSuccessHandler(onSuccess).withFailureHandler(errHandler);
      if (action === 'getInitialData') return runner.getInitialData(payload.account);
      if (action === 'getDashboardData') return runner.getDashboardData(payload.start, payload.end, payload.account);
      if (action === 'addTransaction') return runner.addTransaction(payload.formData, payload.account);
      if (action === 'deleteTransaction') return runner.deleteTransaction(payload.id, payload.account);
      if (action === 'saveSettings') return runner.saveSettings(payload.startDate, payload.endDate);
      if (action === 'analyzeSlipWithGemini') return runner.analyzeSlipWithGemini(payload.base64Data, payload.mimeType);
    } else {
      const savedPin = getSavedPin();
      if (!savedPin) {
        showPinLock();
        return;
      }
      fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, pin: savedPin, ...payload })
      })
        .then(res => res.json())
        .then(data => {
          if (data && data.unauthorized) {
            try { localStorage.removeItem(PIN_STORAGE_KEY); } catch (e) {}
            showPinLock('กรุณาใส่รหัส PIN 6 หลัก');
            return;
          }
          onSuccess(data);
        })
        .catch(err => errHandler(err));
    }
  }

  function getCacheKey(acc) {
    return 'money_tracker_v3_' + acc;
  }

  let lastRenderedFingerprint = {};
  function getDataFingerprint(d) {
    if (!d || !d.summary) return '';
    const txIds = (d.recentTransactions || []).slice(0, 10).map(t => t.id + ':' + t.amount).join('|');
    return `${d.summary.balance}_${d.summary.income}_${d.summary.expense}_${(d.allTransactions || []).length}_${txIds}`;
  }

  function syncModalBodyLock() {
    const anyActive = Boolean(document.querySelector('.modal-overlay.active'));
    document.body.classList.toggle('modal-open', anyActive);
  }

  // Recomputes summary, recentTransactions, and billStatus locally in 0ms from allTransactions
  function recomputeLocalAppData() {
    const allTx = appData.allTransactions || appData.recentTransactions || [];
    const salaryDatesSet = new Set();
    allTx.forEach(tx => {
      if (String(tx.category || "").trim() === "เงินเดือน" && tx.date) {
        salaryDatesSet.add(tx.date);
      }
    });
    const salaryDates = [...salaryDatesSet].sort((a, b) => b.localeCompare(a));

    let startDateStr, endDateStr, cycleText;
    if (currentAccount === 'kept') {
      startDateStr = "1970-01-01";
      endDateStr = "2099-12-31";
      cycleText = "ยอดเงินรวมทั้งหมด (Kept)";
    } else if (currentAccount === 'kplus') {
      startDateStr = "1970-01-01";
      endDateStr = "2099-12-31";
      cycleText = "ยอดเงินรวมรายได้เสริม (K PLUS)";
    } else if (salaryDates.length > 0) {
      startDateStr = salaryDates[0];
      endDateStr = "2099-12-31";
      cycleText = `รอบเริ่ม ${formatThaiDateShort(startDateStr)} - ปัจจุบัน`;
    } else {
      const today = new Date();
      const s = new Date(today.getFullYear(), today.getMonth(), 1);
      const e = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      startDateStr = s.getFullYear() + "-" + String(s.getMonth() + 1).padStart(2, '0') + "-01";
      endDateStr = e.getFullYear() + "-" + String(e.getMonth() + 1).padStart(2, '0') + "-" + String(e.getDate()).padStart(2, '0');
      cycleText = `รอบ ${formatThaiDateShort(startDateStr)} - ${formatThaiDateShort(endDateStr)}`;
    }

    let totalIncome = 0;
    let totalExpense = 0;
    let categorySummary = {};
    let recentTx = [];

    allTx.forEach(tx => {
      if (tx.date >= startDateStr && tx.date <= endDateStr) {
        const amt = parseFloat(tx.amount) || 0;
        if (tx.type === 'รายรับ') {
          totalIncome += amt;
        } else if (tx.type === 'รายจ่าย') {
          totalExpense += amt;
          categorySummary[tx.category] = (categorySummary[tx.category] || 0) + amt;
        }
        if (recentTx.length < 50) {
          recentTx.push(tx);
        }
      }
    });

    const monthlyItems = (appData.categories && appData.categories.expense && appData.categories.expense[0])
      ? appData.categories.expense[0].items
      : FALLBACK_CATEGORIES.expense[0].items;
    const billStatus = monthlyItems.map(billName => ({
      name: billName,
      paid: Boolean(categorySummary[billName]),
      amount: categorySummary[billName] || 0
    }));

    appData.summary = {
      income: totalIncome,
      expense: totalExpense,
      balance: totalIncome - totalExpense,
      categorySummary: categorySummary,
      cycleText: cycleText,
      startDate: startDateStr,
      endDate: endDateStr,
      salaryDates: salaryDates
    };
    appData.recentTransactions = recentTx;
    appData.billStatus = billStatus;

    try {
      localStorage.setItem(getCacheKey(currentAccount), JSON.stringify(appData));
    } catch (e) {}
  }

  function loadInitialDataWithCache(acc) {
    let hadCache = false;
    try {
      const cached = localStorage.getItem(getCacheKey(acc)) || localStorage.getItem('money_tracker_v2_' + acc);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.summary) {
          hadCache = true;
          if (!parsed.allTransactions) parsed.allTransactions = parsed.recentTransactions || [];
          const fp = getDataFingerprint(parsed);
          if (acc === currentAccount && lastRenderedFingerprint[acc] !== fp) {
            lastRenderedFingerprint[acc] = fp;
            onDataLoaded(parsed);
          }
        }
      }
    } catch (e) {}

    if (!hadCache && acc === currentAccount) {
      hideFullLoader();
    }

    callBackend('getInitialData', { account: acc }, (freshData) => {
      if (freshData && freshData.summary) {
        if (!freshData.allTransactions) {
          freshData.allTransactions = freshData.recentTransactions || [];
        }
        try {
          localStorage.setItem(getCacheKey(acc), JSON.stringify(freshData));
        } catch (e) {}
        const freshFp = getDataFingerprint(freshData);
        if (acc === currentAccount) {
          // ถ้ายอดและรายการตรงกับที่แสดงบนหน้าจออยู่แล้ว ไม่ต้องสร้าง DOM ใหม่ เพื่อป้องกันหน้าจอกระตุกตอนกำลังเลื่อนดูในมือถือ
          if (lastRenderedFingerprint[acc] !== freshFp) {
            lastRenderedFingerprint[acc] = freshFp;
            onDataLoaded(freshData);
          } else {
            appData = freshData;
          }
        }
      } else if (acc === currentAccount) {
        hideFullLoader();
      }
    }, () => {
      if (acc === currentAccount) hideFullLoader();
    });
  }

  // On Load
  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById('date').value = getTodayLocalStr();
    hideFullLoader();
    if (!isGasEnvironment() && !getSavedPin()) {
      showPinLock();
      return;
    }
    loadInitialDataWithCache('main');
    // Preload Kept and K PLUS silently in the background so switching accounts is 0ms instant
    setTimeout(() => {
      loadInitialDataWithCache('kept');
      loadInitialDataWithCache('kplus');
    }, 800);
  });

  function switchAccount(acc) {
    if (currentAccount === acc) return;
    currentAccount = acc;
    
    const accounts = ['main', 'kept', 'kplus'];
    accounts.forEach(a => {
      const btn = document.getElementById('btn-acc-' + a);
      if (!btn) return;
      const isActive = (a === acc);
      btn.classList.toggle('active', isActive);
      btn.classList.toggle('kplus-active', isActive && acc === 'kplus');
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    const subtitleEl = document.getElementById('account-subtitle');
    if (acc === 'main') {
      subtitleEl.innerText = "จัดการการเงินบัญชีหลักของคุณ";
    } else if (acc === 'kept') {
      subtitleEl.innerText = "กระปุกออมเงินสะสม (Kept)";
    } else if (acc === 'kplus') {
      subtitleEl.innerText = "กระเป๋ารายได้เสริม (K PLUS)";
    }

    // Set default empty state immediately for instant response before cache/network resolves
    appData = {
      summary: {
        income: 0,
        expense: 0,
        balance: 0,
        cycleText: acc === 'kept' ? "ยอดเงินรวมทั้งหมด (Kept)" : acc === 'kplus' ? "ยอดเงินรวมรายได้เสริม (K PLUS)" : "ยอดคงเหลือ",
        startDate: "1970-01-01",
        endDate: "2099-12-31",
        salaryDates: []
      },
      categories: FALLBACK_CATEGORIES,
      recentTransactions: [],
      allTransactions: [],
      billStatus: []
    };
    updateDashboard();
    renderTransactions();

    switchTab('home');
    loadInitialDataWithCache(currentAccount);
  }

  function onDataLoaded(data) {
    appData = data;
    if (!appData.categories) appData.categories = FALLBACK_CATEGORIES;
    if (!appData.allTransactions) appData.allTransactions = appData.recentTransactions || [];
    updateDashboard();
    renderTransactions();
    
    if (appData.summary.startDate) document.getElementById('dash-start').value = appData.summary.startDate;
    if (appData.summary.endDate) document.getElementById('dash-end').value = appData.summary.endDate;
    
    initDashboardCycles();
    if (document.getElementById('dashboard-view').classList.contains('active')) {
      loadDashboard();
    }
    hideFullLoader();
  }

  function onError(err) {
    showToast("เกิดข้อผิดพลาด: " + err);
    hideFullLoader();
  }

  function formatMoneyValue(amount) {
    return '฿' + (parseFloat(amount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function updateDashboard() {
    const summary = appData.summary;

    document.getElementById('balance-title').innerText = summary.cycleText || "ยอดคงเหลือ";
    document.getElementById('balance-amount').innerText = formatMoneyValue(summary.balance);
    document.getElementById('income-amount').innerText = formatMoneyValue(summary.income);
    document.getElementById('expense-amount').innerText = formatMoneyValue(summary.expense);
    
    const useBalBtn = document.getElementById('btn-calc-use-bal');
    if (useBalBtn) {
      const balNum = (parseFloat(summary.balance) || 0).toFixed(2).replace(/\.00$/, '');
      useBalBtn.innerText = `ตั้งลบจากยอดในระบบ (${balNum}-)`;
    }

    // Hide/Show UI based on account
    document.querySelector('.settings-btn').style.display = 'none';
    if (currentAccount === 'kept' || currentAccount === 'kplus') {
      document.getElementById('bill-tracker-container').style.display = 'none';
      if (document.getElementById('dash-cycle-card')) document.getElementById('dash-cycle-card').style.display = 'none';
    } else {
      document.getElementById('bill-tracker-container').style.display = 'block';
      if (document.getElementById('dash-cycle-card')) document.getElementById('dash-cycle-card').style.display = 'block';
    }
    
    // Render Bill Tracker
    const billListEl = document.getElementById('bill-tracker-list');
    billListEl.innerHTML = '';
    
    if (appData.billStatus && appData.billStatus.length > 0) {
      const sortedBills = appData.billStatus
        .filter(b => b.name !== 'ค่าบัตร T1')
        .sort((a, b) => (a.paid === b.paid) ? 0 : a.paid ? 1 : -1);
      
      sortedBills.forEach(bill => {
        const chip = document.createElement('div');
        chip.className = `bill-chip ${bill.paid ? 'paid' : 'unpaid'}`;
        
        const icon = bill.paid ? '<i class="fa-solid fa-circle-check" aria-hidden="true"></i>' : '<i class="fa-regular fa-circle" aria-hidden="true"></i>';
        const compactAmt = '฿' + (parseFloat(bill.amount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
        const amountText = bill.paid ? ` (${compactAmt})` : '';
        
        chip.innerHTML = `${icon} <span>${bill.name}${amountText}</span>`;
        billListEl.appendChild(chip);
      });
    } else {
      billListEl.innerHTML = '<div style="font-size: 13px; color: var(--text-muted);">ไม่มีรายการบิล</div>';
    }

    renderChart(appData.summary.categorySummary);
  }

  let expenseChart = null;
  function renderChart(categoryData) {
    const chartCard = document.getElementById('chart-card');
    const labels = Object.keys(categoryData || {});
    const data = Object.values(categoryData || {});
    
    if (data.length === 0 || data.reduce((a, b) => a + b, 0) === 0) {
      chartCard.style.display = 'none';
      return;
    }
    
    chartCard.style.display = 'block';
    const bgColors = ['#ffb3c6', '#60a5fa', '#fbcfe8', '#bae6fd', '#fb7185', '#38bdf8', '#f472b6'];
    const cardBgColor = getComputedStyle(document.documentElement).getPropertyValue('--card-bg').trim();

    if (expenseChart) {
      expenseChart.data.labels = labels;
      expenseChart.data.datasets[0].data = data;
      expenseChart.data.datasets[0].borderColor = cardBgColor;
      expenseChart.update('none');
      return;
    }
    
    const ctx = document.getElementById('expenseChart').getContext('2d');
    expenseChart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          data: data,
          backgroundColor: bgColors,
          borderWidth: 2,
          borderColor: cardBgColor
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false }
        }
      }
    });
  }

  function renderTransactions() {
    const list = document.getElementById('transaction-list');
    
    if (!appData.recentTransactions || appData.recentTransactions.length === 0) {
      list.innerHTML = '<div class="empty-state">ไม่มีรายการในรอบนี้</div>';
      return;
    }

    list.innerHTML = '';
    
    appData.recentTransactions.forEach(tx => {
      const isIncome = tx.type === 'รายรับ';
      const icon = isIncome
        ? '<i class="fa-solid fa-arrow-down" aria-hidden="true" style="color:var(--success)"></i>'
        : '<i class="fa-solid fa-arrow-up" aria-hidden="true" style="color:var(--danger)"></i>';
      const amountClass = isIncome ? 'income' : 'expense';
      const amountPrefix = isIncome ? '+' : '-';
      
      const formatMoney = (parseFloat(tx.amount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      const div = document.createElement('div');
      div.className = 'transaction-item';
      div.innerHTML = `
        <div class="tx-left">
          <div class="tx-icon">${icon}</div>
          <div class="tx-details">
            <h4>${tx.category}</h4>
            <p>${tx.note || tx.type}</p>
          </div>
        </div>
        <div class="tx-right">
          <div>
            <div class="tx-amount ${amountClass}">${amountPrefix} ฿${formatMoney}</div>
            <div class="tx-date">${tx.date}</div>
          </div>
          <button type="button" class="delete-icon-btn" onclick="deleteTx('${tx.id}')" aria-label="ลบรายการ ${tx.category}">
            <i class="fa-solid fa-trash" aria-hidden="true"></i>
          </button>
        </div>
      `;
      list.appendChild(div);
    });
  }

  function deleteTx(id) {
    if (!confirm("ต้องการลบรายการนี้ใช่หรือไม่?")) return;
    
    // Optimistic delete in 0ms
    appData.allTransactions = (appData.allTransactions || []).filter(tx => tx.id !== id);
    appData.recentTransactions = (appData.recentTransactions || []).filter(tx => tx.id !== id);
    recomputeLocalAppData();
    onDataLoaded(appData);
    showToast("ลบรายการเรียบร้อยแล้ว");

    callBackend('deleteTransaction', { id: id, account: currentAccount }, (res) => {
      if (!res || !res.success) {
        loadInitialDataWithCache(currentAccount);
      }
    }, () => loadInitialDataWithCache(currentAccount));
  }

  // ==========================================
  // Inline Calculator & Smart Balance Adjuster
  // ==========================================
  function safeEvaluateMath(exprStr) {
    if (!exprStr) return NaN;
    const normalized = String(exprStr)
      .replace(/,/g, '')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/\s+/g, '');
    if (!/^[0-9+\-*/.()]+$/.test(normalized)) return NaN;
    try {
      const result = Function('"use strict"; return (' + normalized + ')')();
      return (typeof result === 'number' && isFinite(result)) ? Math.round(result * 100) / 100 : NaN;
    } catch (e) {
      return NaN;
    }
  }

  function useBalanceMinusInCalc() {
    const bal = parseFloat(appData.summary.balance) || 0;
    const balClean = bal.toFixed(2).replace(/\.00$/, '');
    const calcInput = document.getElementById('inline-calc-input');
    calcInput.value = balClean + '-';
    calcInput.focus();
  }

  function appendCalcOp(op) {
    const calcInput = document.getElementById('inline-calc-input');
    if (!calcInput.value && document.getElementById('amount').value) {
      calcInput.value = document.getElementById('amount').value;
    }
    calcInput.value += op;
    calcInput.focus();
  }

  function clearInlineCalc() {
    document.getElementById('inline-calc-input').value = '';
  }

  function evaluateInlineCalc() {
    const calcInput = document.getElementById('inline-calc-input');
    const val = safeEvaluateMath(calcInput.value);
    if (isNaN(val)) {
      showToast("รูปแบบตัวเลขไม่ถูกต้อง เช่น 3500-2300");
      return;
    }
    const finalAmount = Math.abs(val);
    document.getElementById('amount').value = finalAmount.toFixed(2).replace(/\.00$/, '');
    showToast(`คำนวณสำเร็จ: ฿${finalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  }

  // Smart Balance Adjuster Modal
  let currentAdjustDiff = 0;

  function openAdjustModal() {
    const sysBal = parseFloat(appData.summary.balance) || 0;
    document.getElementById('adjust-sys-balance').innerText = formatMoneyValue(sysBal);
    document.getElementById('actual-balance-input').value = '';
    document.getElementById('adjust-note').value = 'รวบยอดตามเงินจริงในบัญชี';
    document.getElementById('adjust-diff-result').style.display = 'none';
    document.getElementById('adjust-submit-btn').disabled = true;
    populateSelectWithCategories(document.getElementById('adjust-category'), appData.categories.expense, 'กิน');
    const modalEl = document.getElementById('adjust-modal');
    modalEl.classList.add('active');
    const sheetEl = modalEl.querySelector('.bottom-sheet');
    if (sheetEl) { sheetEl.scrollTop = 0; sheetEl.scrollLeft = 0; }
    syncModalBodyLock();
    setTimeout(() => document.getElementById('actual-balance-input').focus(), 150);
  }

  function closeAdjustModal() {
    document.getElementById('adjust-modal').classList.remove('active');
    syncModalBodyLock();
  }

  function populateSelectWithCategories(selectEl, cats, preferredValue) {
    selectEl.innerHTML = '';
    (cats || []).forEach(cat => {
      if (typeof cat === 'object' && cat.group) {
        const optgroup = document.createElement('optgroup');
        optgroup.label = cat.group;
        const itemsList = Array.isArray(cat.items) ? cat.items : String(cat.items || "").split(" ");
        itemsList.forEach(item => {
          const opt = document.createElement('option');
          opt.value = item;
          opt.innerText = item;
          optgroup.appendChild(opt);
        });
        selectEl.appendChild(optgroup);
      } else {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.innerText = cat;
        selectEl.appendChild(opt);
      }
    });
    if (preferredValue) {
      for (let i = 0; i < selectEl.options.length; i++) {
        if (selectEl.options[i].value === preferredValue) {
          selectEl.selectedIndex = i;
          break;
        }
      }
    }
  }

  function updateAdjustDiffPreview() {
    const rawVal = document.getElementById('actual-balance-input').value;
    const resultBox = document.getElementById('adjust-diff-result');
    const submitBtn = document.getElementById('adjust-submit-btn');
    const catSelect = document.getElementById('adjust-category');

    if (rawVal === '' || isNaN(parseFloat(rawVal))) {
      resultBox.style.display = 'none';
      submitBtn.disabled = true;
      return;
    }

    const sysBal = parseFloat(appData.summary.balance) || 0;
    const actualBal = parseFloat(rawVal);
    const diff = Math.round((actualBal - sysBal) * 100) / 100;
    currentAdjustDiff = diff;

    resultBox.style.display = 'block';
    const labelEl = document.getElementById('adjust-diff-label');
    const amountEl = document.getElementById('adjust-diff-amount');
    const formulaEl = document.getElementById('adjust-diff-formula');

    if (diff === 0) {
      labelEl.innerText = "ยอดเงินในระบบตรงกับในบัญชีพอดีเป๊ะ!";
      amountEl.innerText = "฿0.00";
      amountEl.style.color = "var(--text-muted)";
      formulaEl.innerText = "ไม่ต้องบันทึกรายการปรับยอด";
      submitBtn.disabled = true;
    } else if (diff < 0) {
      const absDiff = Math.abs(diff);
      labelEl.innerText = "ใช้จ่ายออกไป (จะบันทึกเป็น รายจ่าย)";
      amountEl.innerText = "- " + formatMoneyValue(absDiff);
      amountEl.style.color = "var(--danger)";
      formulaEl.innerText = `ในระบบ ${formatMoneyValue(sysBal)} − ในบัญชีจริง ${formatMoneyValue(actualBal)}`;
      populateSelectWithCategories(catSelect, appData.categories.expense, 'กิน');
      submitBtn.className = "submit-btn expense-mode";
      submitBtn.innerHTML = `บันทึกรายจ่าย ${formatMoneyValue(absDiff)} <i class="fa-solid fa-check" aria-hidden="true"></i>`;
      submitBtn.disabled = false;
    } else {
      labelEl.innerText = "มีเงินเข้าเพิ่ม (จะบันทึกเป็น รายรับ)";
      amountEl.innerText = "+ " + formatMoneyValue(diff);
      amountEl.style.color = "var(--success)";
      formulaEl.innerText = `ในบัญชีจริง ${formatMoneyValue(actualBal)} − ในระบบ ${formatMoneyValue(sysBal)}`;
      const defaultIncCat = currentAccount === 'kplus' ? 'รายได้เสริม' : 'ปรับยอดบัญชี';
      populateSelectWithCategories(catSelect, appData.categories.income, defaultIncCat);
      submitBtn.className = "submit-btn income-mode";
      submitBtn.innerHTML = `บันทึกรายรับ ${formatMoneyValue(diff)} <i class="fa-solid fa-check" aria-hidden="true"></i>`;
      submitBtn.disabled = false;
    }
  }

  function addOptimisticTransaction(formData) {
    const tempId = 'temp-' + Date.now();
    const newTx = {
      id: tempId,
      date: formData.date,
      type: formData.type,
      category: formData.category,
      amount: parseFloat(formData.amount) || 0,
      note: formData.note || "",
      receiptUrl: ""
    };
    if (!appData.allTransactions) appData.allTransactions = [];
    appData.allTransactions.unshift(newTx);
    recomputeLocalAppData();
    onDataLoaded(appData);

    callBackend('addTransaction', { formData: formData, account: currentAccount }, (res) => {
      if (res && res.success && res.id) {
        newTx.id = res.id;
        try {
          localStorage.setItem(getCacheKey(currentAccount), JSON.stringify(appData));
        } catch (e) {}
      } else {
        loadInitialDataWithCache(currentAccount);
      }
    }, () => loadInitialDataWithCache(currentAccount));
  }

  function submitAdjustBalance(event) {
    event.preventDefault();
    if (currentAdjustDiff === 0) return;

    const isExpense = currentAdjustDiff < 0;
    const formData = {
      type: isExpense ? 'รายจ่าย' : 'รายรับ',
      amount: Math.abs(currentAdjustDiff).toFixed(2),
      date: getTodayLocalStr(),
      category: document.getElementById('adjust-category').value,
      note: document.getElementById('adjust-note').value || 'รวบยอดตามเงินจริงในบัญชี'
    };

    closeAdjustModal();
    addOptimisticTransaction(formData);
    showToast("ปรับยอดคงเหลือเรียบร้อยแล้ว!");
  }

  // UI Interactions
  function showForm(type) {
    const isExpense = type === 'expense';
    const typeLabel = isExpense ? 'รายจ่าย' : 'รายรับ';
    
    document.getElementById('form-type').value = typeLabel;
    document.getElementById('form-title').innerText = `เพิ่ม${typeLabel}`;
    
    const btn = document.getElementById('submit-btn');
    btn.className = `submit-btn ${type}-mode`;
    
    document.getElementById('amount').value = '';
    document.getElementById('inline-calc-input').value = '';
    document.getElementById('date').value = getTodayLocalStr();
    document.getElementById('note').value = '';
    document.getElementById('file-data').value = '';
    document.getElementById('file-name').value = '';
    document.getElementById('mime-type').value = '';
    document.getElementById('ai-status').classList.add('hidden');
    
    const preferredCat = (!isExpense && currentAccount === 'kplus') ? 'รายได้เสริม' : null;
    populateSelectWithCategories(
      document.getElementById('category'),
      isExpense ? appData.categories.expense : appData.categories.income,
      preferredCat
    );
    
    const modalEl = document.getElementById('form-modal');
    modalEl.classList.add('active');
    const sheetEl = modalEl.querySelector('.bottom-sheet');
    if (sheetEl) { sheetEl.scrollTop = 0; sheetEl.scrollLeft = 0; }
    syncModalBodyLock();
  }

  function closeForm() {
    document.getElementById('form-modal').classList.remove('active');
    syncModalBodyLock();
  }

  // Settings
  function showSettings() {
    if (appData.summary.startDate) document.getElementById('cycle-start').value = appData.summary.startDate;
    if (appData.summary.endDate) document.getElementById('cycle-end').value = appData.summary.endDate;
    document.getElementById('settings-modal').classList.add('active');
  }

  function handleCycleStartChange() {
    const startVal = document.getElementById('cycle-start').value;
    if (!startVal) return;
    const sDate = new Date(startVal + "T00:00:00");
    const eDate = new Date(sDate.getFullYear(), sDate.getMonth() + 1, sDate.getDate() - 1);
    const eVal = eDate.getFullYear() + "-" + String(eDate.getMonth() + 1).padStart(2, '0') + "-" + String(eDate.getDate()).padStart(2, '0');
    document.getElementById('cycle-end').value = eVal;
  }

  function closeSettings() {
    document.getElementById('settings-modal').classList.remove('active');
  }

  function submitSettings(event) {
    event.preventDefault();
    const start = document.getElementById('cycle-start').value;
    const end = document.getElementById('cycle-end').value;

    if (start >= end) {
      showToast("วันสิ้นสุดรอบบิลต้องมากกว่าวันเริ่มต้น");
      return;
    }

    closeSettings();
    callBackend('saveSettings', { startDate: start, endDate: end }, (res) => {
      if (res && res.success) {
        showToast(res.message);
        loadInitialDataWithCache(currentAccount);
      }
    });
  }

  function triggerFileInput() {
    document.getElementById('slip-upload').click();
  }

  function handleSlipUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    // เปิดฟอร์มรอทันทีแบบ 0 วินาที ไม่ต้องค้างหน้าจอขาว
    showForm('expense');
    const aiStatusEl = document.getElementById('ai-status');
    aiStatusEl.classList.remove('hidden');
    aiStatusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> AI กำลังอ่านยอดเงินจากสลิป (ประมาณ 1-2 วินาที)...';

    // บีบอัดภาพขนาดกะทัดรัด (520px, 0.55) เพื่อให้ส่งข้อมูลเร็วขึ้น 3 เท่า
    compressImage(file, 520, (base64Data) => {
      callBackend('analyzeSlipWithGemini', { base64Data: base64Data, mimeType: "image/jpeg" }, onAiSuccess, (err) => {
        aiStatusEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> อ่านสลิปไม่สำเร็จ กรุณากรอกยอดเงินด้านบน';
        onError(err);
      });
    });
    
    event.target.value = '';
  }

  function compressImage(file, maxDim, callback) {
    const reader = new FileReader();
    reader.onload = function(e) {
      const img = new Image();
      img.onload = function() {
        let width = img.width;
        let height = img.height;
        
        if (width > height && width > maxDim) {
          height *= maxDim / width;
          width = maxDim;
        } else if (height > maxDim) {
          width *= maxDim / height;
          height = maxDim;
        }
        
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        
        callback(canvas.toDataURL('image/jpeg', 0.55));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function onAiSuccess(response) {
    hideFullLoader();
    const aiStatusEl = document.getElementById('ai-status');
    if (response && response.success) {
      const data = response.data;
      const type = data.type === 'รายรับ' ? 'income' : 'expense';
      showForm(type);
      
      if (data.amount) document.getElementById('amount').value = data.amount;
      if (data.note) document.getElementById('note').value = data.note;
      if (data.date) {
        try { document.getElementById('date').value = data.date; } catch (e) {}
      }
      
      const catSelect = document.getElementById('category');
      let found = false;
      for (let i = 0; i < catSelect.options.length; i++) {
        if (catSelect.options[i].value === data.category) {
          catSelect.selectedIndex = i;
          found = true;
          break;
        }
      }
      if (!found && data.category) {
        const opt = document.createElement('option');
        opt.value = data.category;
        opt.innerText = data.category;
        catSelect.appendChild(opt);
        catSelect.value = data.category;
      }
      
      aiStatusEl.classList.remove('hidden');
      aiStatusEl.innerHTML = '<i class="fa-solid fa-circle-check" aria-hidden="true"></i> ข้อมูลนี้ถูกดึงโดย AI จากสลิปเรียบร้อย';
      showToast("ดึงข้อมูลจากสลิปสำเร็จ");
    } else {
      aiStatusEl.classList.remove('hidden');
      aiStatusEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> AI อ่านสลิปไม่สำเร็จ กรุณากรอกยอดเงินเอง';
      showToast("AI วิเคราะห์ไม่สำเร็จ: " + (response ? response.message : ""));
    }
  }

  function submitForm(event) {
    event.preventDefault();
    
    const amountEl = document.getElementById('amount');
    const calcVal = document.getElementById('inline-calc-input').value;
    if (!amountEl.value && calcVal) {
      const evaluated = safeEvaluateMath(calcVal);
      if (!isNaN(evaluated)) {
        amountEl.value = Math.abs(evaluated).toFixed(2);
      }
    }

    const formData = {
      type: document.getElementById('form-type').value,
      amount: amountEl.value,
      date: document.getElementById('date').value,
      category: document.getElementById('category').value,
      note: document.getElementById('note').value
    };

    closeForm();
    addOptimisticTransaction(formData);
    showToast("บันทึกข้อมูลเรียบร้อยแล้ว");
  }

  // Utilities
  function showToast(msg) {
    const oldToast = document.querySelector('.toast');
    if (oldToast) oldToast.remove();
    
    const toast = document.createElement('div');
    toast.className = 'toast show';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerText = msg;
    document.body.appendChild(toast);
    
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  let loaderHideTimer = null;
  function showFullLoader(text) {
    if (loaderHideTimer) {
      clearTimeout(loaderHideTimer);
      loaderHideTimer = null;
    }
    document.getElementById('loader-text').innerText = text;
    const loader = document.getElementById('full-loader');
    loader.style.display = 'flex';
    loader.style.opacity = '1';
  }

  function hideFullLoader() {
    const loader = document.getElementById('full-loader');
    if (!loader) return;
    loader.style.opacity = '0';
    if (loaderHideTimer) clearTimeout(loaderHideTimer);
    loaderHideTimer = setTimeout(() => {
      loader.style.display = 'none';
      loaderHideTimer = null;
    }, 200);
  }

  // ==========================================
  // Dashboard & Navigation Logic (100% Instant Local Computation!)
  // ==========================================
  function switchTab(tabId) {
    document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    
    document.getElementById(tabId + '-view').classList.add('active');
    document.getElementById('nav-' + tabId).classList.add('active');
    
    if (tabId === 'dashboard') {
      loadDashboard();
    }
  }

  let dashChartInstance = null;
  let currentDashboardTransactions = [];
  let currentDashboardSummary = null;

  function initDashboardCycles() {
    const select = document.getElementById('dash-cycle-select');
    if (!select) return;
    const previousSelection = select.value;
    select.innerHTML = '';
    
    const currentStart = appData.summary.startDate;
    const currentEnd = appData.summary.endDate;
    
    if (!currentStart || !currentEnd) return;
    
    const thMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    
    const cS = new Date(currentStart + "T00:00:00");
    const cE = new Date(currentEnd + "T00:00:00");
    const cLabel = currentEnd === "2099-12-31"
      ? `เริ่ม ${cS.getDate()} ${thMonths[cS.getMonth()]} - ปัจจุบัน`
      : `${cS.getDate()} ${thMonths[cS.getMonth()]} - ${cE.getDate()} ${thMonths[cE.getMonth()]}`;
    
    let opt = document.createElement('option');
    opt.value = `${currentStart}|${currentEnd}`;
    opt.innerText = `รอบปัจจุบัน (${cLabel})`;
    select.appendChild(opt);

    const salaryDates = appData.summary.salaryDates || [];
    const pastSalaries = salaryDates.filter(d => new Date(d + "T00:00:00") < cS).sort((a, b) => new Date(b) - new Date(a));
    
    const formatYMD = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, '0') + "-" + String(d.getDate()).padStart(2, '0');
    let nextStartDate = currentStart;
    let cycleCount = 0;

    for (let i = 0; i < pastSalaries.length; i++) {
      const sStr = pastSalaries[i];
      const sObj = new Date(sStr + "T00:00:00");
      let nObj = new Date(nextStartDate + "T00:00:00");

      const diffDays = Math.round((nObj - sObj) / (1000 * 60 * 60 * 24));
      if (diffDays < 7) {
        continue;
      }

      while (Math.round((nObj - sObj) / (1000 * 60 * 60 * 24)) > 45) {
        const endObj = new Date(nObj);
        endObj.setDate(endObj.getDate() - 1);
        const estStartObj = new Date(nObj.getFullYear(), nObj.getMonth() - 1, nObj.getDate());
        const estStartStr = formatYMD(estStartObj);
        const endStr = formatYMD(endObj);
        const label = `${estStartObj.getDate()} ${thMonths[estStartObj.getMonth()]} - ${endObj.getDate()} ${thMonths[endObj.getMonth()]}`;

        cycleCount++;
        let pastOpt = document.createElement('option');
        pastOpt.value = `${estStartStr}|${endStr}`;
        pastOpt.innerText = `${cycleCount} รอบที่แล้ว (${label})`;
        select.appendChild(pastOpt);

        nextStartDate = estStartStr;
        nObj = new Date(nextStartDate + "T00:00:00");
      }

      if (Math.round((nObj - sObj) / (1000 * 60 * 60 * 24)) < 7) {
        continue;
      }

      const endObj = new Date(nObj);
      endObj.setDate(endObj.getDate() - 1);
      const eStr = formatYMD(endObj);
      const label = `${sObj.getDate()} ${thMonths[sObj.getMonth()]} - ${endObj.getDate()} ${thMonths[endObj.getMonth()]}`;

      cycleCount++;
      let pastOpt = document.createElement('option');
      pastOpt.value = `${sStr}|${eStr}`;
      pastOpt.innerText = `${cycleCount} รอบที่แล้ว (${label})`;
      select.appendChild(pastOpt);

      nextStartDate = sStr;
    }

    while (cycleCount < 6) {
      const nObj = new Date(nextStartDate + "T00:00:00");
      const endObj = new Date(nObj);
      endObj.setDate(endObj.getDate() - 1);
      const estStartObj = new Date(nObj.getFullYear(), nObj.getMonth() - 1, nObj.getDate());
      const sVal = formatYMD(estStartObj);
      const eVal = formatYMD(endObj);
      const label = `${estStartObj.getDate()} ${thMonths[estStartObj.getMonth()]} - ${endObj.getDate()} ${thMonths[endObj.getMonth()]}`;

      cycleCount++;
      let pastOpt = document.createElement('option');
      pastOpt.value = `${sVal}|${eVal}`;
      pastOpt.innerText = `${cycleCount} รอบที่แล้ว (${label})`;
      select.appendChild(pastOpt);

      nextStartDate = sVal;
    }
    
    const customOpt = document.createElement('option');
    customOpt.value = 'custom';
    customOpt.innerText = 'กำหนดช่วงวันที่เอง...';
    select.appendChild(customOpt);

    if (previousSelection) {
      for (let i = 0; i < select.options.length; i++) {
        if (select.options[i].value === previousSelection) {
          select.selectedIndex = i;
          break;
        }
      }
    }
    
    handleCycleChange(false);
  }

  function handleCycleChange(autoLoad = true) {
    const val = document.getElementById('dash-cycle-select').value;
    const customBox = document.getElementById('custom-date-picker');
    const searchBtn = document.getElementById('dash-search-btn');
    
    if (val === 'custom') {
      if (document.getElementById('dash-end').value === '2099-12-31') {
        document.getElementById('dash-end').value = getTodayLocalStr();
      }
      customBox.style.display = 'flex';
      searchBtn.style.display = 'flex';
    } else {
      customBox.style.display = 'none';
      searchBtn.style.display = 'none';
      const parts = val.split('|');
      document.getElementById('dash-start').value = parts[0];
      document.getElementById('dash-end').value = parts[1];
      if (autoLoad) loadDashboard();
    }
  }

  // Instant 0ms Local Dashboard Calculation (No "กำลังดึงข้อมูลประวัติ..." Spinner!)
  function loadDashboard() {
    const start = document.getElementById('dash-start').value;
    const end = document.getElementById('dash-end').value;
    
    if (!start || !end) return;

    const allTx = appData.allTransactions || appData.recentTransactions || [];
    let totalIncome = 0;
    let totalExpense = 0;
    let categorySummary = {};
    let transactions = [];

    allTx.forEach(tx => {
      if (tx.date >= start && tx.date <= end) {
        const amt = parseFloat(tx.amount) || 0;
        if (tx.type === 'รายรับ') {
          totalIncome += amt;
        } else if (tx.type === 'รายจ่าย') {
          totalExpense += amt;
          categorySummary[tx.category] = (categorySummary[tx.category] || 0) + amt;
        }
        transactions.push(tx);
      }
    });

    // Calculate previous cycle expense locally
    const salaryDates = appData.summary.salaryDates || [];
    let prevStartStr = "";
    let prevEndStr = "";
    const idx = salaryDates.indexOf(start);
    const formatYMD = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, '0') + "-" + String(d.getDate()).padStart(2, '0');

    if (idx !== -1 && idx + 1 < salaryDates.length) {
      prevStartStr = salaryDates[idx + 1];
      const prevEndObj = new Date(start + "T12:00:00");
      prevEndObj.setDate(prevEndObj.getDate() - 1);
      prevEndStr = formatYMD(prevEndObj);
    } else {
      const startObj = new Date(start + "T12:00:00");
      const prevStartDate = new Date(startObj.getFullYear(), startObj.getMonth() - 1, startObj.getDate(), 12, 0, 0);
      const prevEndDate = new Date(startObj.getFullYear(), startObj.getMonth(), startObj.getDate() - 1, 12, 0, 0);
      prevStartStr = formatYMD(prevStartDate);
      prevEndStr = formatYMD(prevEndDate);
    }

    let previousExpense = 0;
    allTx.forEach(tx => {
      if (tx.date >= prevStartStr && tx.date <= prevEndStr && tx.type === 'รายจ่าย') {
        previousExpense += (parseFloat(tx.amount) || 0);
      }
    });

    renderDashboardData({
      income: totalIncome,
      expense: totalExpense,
      balance: totalIncome - totalExpense,
      categorySummary: categorySummary,
      transactions: transactions,
      previousExpense: previousExpense
    });
  }

  function renderDashboardData(data) {
    currentDashboardTransactions = data.transactions || [];
    currentDashboardSummary = data;

    if (currentAccount === 'kept') {
      document.getElementById('dash-title').innerText = "ยอดเงินรวมทั้งหมด (Kept)";
    } else if (currentAccount === 'kplus') {
      document.getElementById('dash-title').innerText = "ยอดเงินรวมรายได้เสริม (K PLUS)";
    } else {
      document.getElementById('dash-title').innerText = "สรุปยอดรวม";
    }

    document.getElementById('dash-balance').innerText = formatMoneyValue(data.balance);
    document.getElementById('dash-income').innerText = formatMoneyValue(data.income);
    document.getElementById('dash-expense').innerText = formatMoneyValue(data.expense);

    const momContainer = document.getElementById('mom-indicator');
    if (currentAccount === 'kept' || currentAccount === 'kplus') {
      momContainer.innerHTML = '';
      momContainer.style.display = 'none';
    } else if (data.previousExpense !== undefined) {
      momContainer.style.display = 'block';
      if (data.previousExpense === 0) {
        momContainer.innerHTML = `<span class="mom-badge same">ไม่มีข้อมูลรอบก่อน</span>`;
      } else {
        const diff = data.expense - data.previousExpense;
        const percent = ((Math.abs(diff) / data.previousExpense) * 100).toFixed(1);
        
        if (diff > 0) {
          momContainer.innerHTML = `<span class="mom-badge up"><i class="fa-solid fa-arrow-trend-up" aria-hidden="true"></i> รายจ่ายเพิ่มขึ้น ${percent}% จากรอบที่แล้ว</span>`;
        } else if (diff < 0) {
          momContainer.innerHTML = `<span class="mom-badge down"><i class="fa-solid fa-arrow-trend-down" aria-hidden="true"></i> รายจ่ายลดลง ${percent}%</span>`;
        } else {
          momContainer.innerHTML = `<span class="mom-badge same"><i class="fa-solid fa-minus" aria-hidden="true"></i> รายจ่ายเท่าเดิม</span>`;
        }
      }
    } else {
      momContainer.style.display = 'block';
      momContainer.innerHTML = '';
    }

    const labels = Object.keys(data.categorySummary || {});
    const values = Object.values(data.categorySummary || {});

    const chartCard = document.getElementById('dash-chart-card');
    if (values.length === 0 || values.reduce((a, b) => a + b, 0) === 0) {
      chartCard.style.display = 'none';
      document.getElementById('dash-ranking-card').style.display = 'none';
      return;
    }

    chartCard.style.display = 'block';
    document.getElementById('dash-ranking-card').style.display = 'block';

    const ctx = document.getElementById('dashChart').getContext('2d');
    if (dashChartInstance) dashChartInstance.destroy();
    
    const bgColors = ['#ffb3c6', '#60a5fa', '#fbcfe8', '#bae6fd', '#fb7185', '#38bdf8', '#f472b6', '#a78bfa', '#34d399', '#fcd34d'];
    
    dashChartInstance = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{ data: values, backgroundColor: bgColors, borderWidth: 1 }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } }
      }
    });

    const list = document.getElementById('dash-ranking-list');
    list.innerHTML = '';
    
    const sorted = labels.map((label, i) => ({ label, value: values[i], color: bgColors[i % bgColors.length] }))
                         .sort((a, b) => b.value - a.value);
                         
    sorted.forEach(item => {
      const percent = ((item.value / data.expense) * 100).toFixed(1);
      const div = document.createElement('div');
      div.className = 'ranking-item';
      div.style.cursor = 'pointer';
      div.setAttribute('role', 'button');
      div.setAttribute('tabindex', '0');
      div.onclick = () => showCategoryDetails(item.label, item.value);
      div.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') showCategoryDetails(item.label, item.value); };
      div.innerHTML = `
        <div class="ranking-header">
          <span>${item.label} (${percent}%)</span>
          <span style="color: var(--danger);">฿${parseFloat(item.value).toLocaleString('th-TH')}</span>
        </div>
        <div class="progress-bg">
          <div class="progress-bar" style="width: ${percent}%; background-color: ${item.color};"></div>
        </div>
      `;
      list.appendChild(div);
    });
  }

  // ==========================================
  // Category & Income Details in Dashboard
  // ==========================================
  function showIncomeDetails() {
    if (!currentDashboardSummary) return;
    document.getElementById('category-detail-title').innerText = "รายการรายรับทั้งหมดในรอบนี้";
    document.getElementById('category-detail-amount').innerText = formatMoneyValue(currentDashboardSummary.income || 0);
    const filteredTx = currentDashboardTransactions.filter(tx => tx.type === 'รายรับ');
    renderDetailModalList(filteredTx);
    document.getElementById('category-detail-modal').classList.add('active');
  }

  function showCategoryDetails(categoryName, totalAmount) {
    document.getElementById('category-detail-title').innerText = categoryName;
    document.getElementById('category-detail-amount').innerText = formatMoneyValue(totalAmount);
    const filteredTx = currentDashboardTransactions.filter(tx => tx.category === categoryName && tx.type === 'รายจ่าย');
    renderDetailModalList(filteredTx);
    document.getElementById('category-detail-modal').classList.add('active');
  }

  function renderDetailModalList(filteredTx) {
    const listEl = document.getElementById('category-detail-list');
    listEl.innerHTML = '';
    
    if (filteredTx.length === 0) {
      listEl.innerHTML = '<div class="empty-state">ไม่มีรายการย่อย</div>';
    } else {
      filteredTx.forEach(tx => {
        const item = document.createElement('div');
        item.className = 'transaction-item';
        
        const isIncome = tx.type === 'รายรับ';
        const iconHtml = isIncome
          ? '<i class="fa-solid fa-arrow-down" aria-hidden="true" style="color:var(--success)"></i>'
          : '<i class="fa-solid fa-money-bill-wave" aria-hidden="true" style="color:var(--danger)"></i>';
        const amountClass = isIncome ? 'income' : 'expense';
        const prefix = isIncome ? '+' : '-';
        
        item.innerHTML = `
          <div class="tx-left">
            <div class="tx-icon">${iconHtml}</div>
            <div class="tx-details">
              <h4>${tx.category}</h4>
              <p>${tx.note || '-'}</p>
            </div>
          </div>
          <div class="tx-right">
            <div>
              <div class="tx-amount ${amountClass}">${prefix}฿${parseFloat(tx.amount).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              <div class="tx-date">${tx.date}</div>
            </div>
            <button type="button" class="delete-icon-btn" onclick="deleteDashTx('${tx.id}')" aria-label="ลบรายการ ${tx.category}">
              <i class="fa-solid fa-trash" aria-hidden="true"></i>
            </button>
          </div>
        `;
        listEl.appendChild(item);
      });
    }
  }

  function deleteDashTx(id) {
    if (!confirm("ต้องการลบรายการนี้ใช่หรือไม่?")) return;
    closeCategoryDetails();
    deleteTx(id);
  }

  function closeCategoryDetails() {
    document.getElementById('category-detail-modal').classList.remove('active');
    syncModalBodyLock();
  }