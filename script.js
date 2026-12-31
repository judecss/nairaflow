/**
 * NairaFlow Pro - Personal Finance Suite
 * Features: Dashboard KPIs, Net Worth, Savings Rate, Recurring Rules,
 * Financial Calendar, Goals, Debts, Budgets, Custom Categories,
 * Chart.js Analytics, CSV Export, JSON Backup/Restore, Settings.
 */

const STORAGE_KEY = "nairaflow_pro_state_v1";

const DEFAULT_EXPENSE_CATS = ["Food", "Transportation", "Education", "Entertainment", "Bills", "Others"];
const DEFAULT_INCOME_CATS = ["Salary", "Freelance", "Business", "Investment", "Gift", "Others"];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const todayISO = () => new Date().toISOString().slice(0, 10);
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

function createSampleState() {
  const m = monthKey();
  const prev = new Date();
  prev.setMonth(prev.getMonth() - 1);
  const pm = monthKey(prev);
  const next = new Date();
  next.setDate(next.getDate() + 3);

  return {
    settings: { currencyCode: "NGN", currencySymbol: "₦", reminderDays: 5, autoRecurring: true },
    customCategories: { expense: [], income: [] },
    transactions: [
      { id: "tx-1", type: "income", amount: 350000, description: "Monthly Salary", category: "Salary", date: `${m}-01`, note: "Main payroll" },
      { id: "tx-2", type: "income", amount: 90000, description: "Client Retainer", category: "Freelance", date: `${m}-07`, note: "UI consulting" },
      { id: "tx-3", type: "expense", amount: 48000, description: "Groceries & Provisions", category: "Food", date: `${m}-03`, note: "Supermarket" },
      { id: "tx-4", type: "expense", amount: 22000, description: "Fuel & Transit", category: "Transportation", date: `${m}-06`, note: "" },
      { id: "tx-5", type: "expense", amount: 36000, description: "Power & Fibre Internet", category: "Bills", date: `${m}-10`, note: "Auto-billed" },
      { id: "tx-6", type: "expense", amount: 25000, description: "Course & Books", category: "Education", date: `${m}-12`, note: "" },
      { id: "tx-7", type: "income", amount: 330000, description: "Previous Salary", category: "Salary", date: `${pm}-01`, note: "" },
      { id: "tx-8", type: "expense", amount: 145000, description: "Previous Bills & Rent", category: "Bills", date: `${pm}-05`, note: "" }
    ],
    budgets: { Overall: 220000, Food: 65000, Bills: 55000 },
    recurring: [
      { id: "rec-1", title: "Internet & Utility Plan", type: "expense", amount: 25000, category: "Bills", frequency: "monthly", nextDate: next.toISOString().slice(0, 10) },
      { id: "rec-2", title: "Monthly Salary", type: "income", amount: 350000, category: "Salary", frequency: "monthly", nextDate: `${monthKey(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1))}-01` }
    ],
    goals: [
      { id: "goal-1", name: "Emergency Fund", target: 1000000, saved: 320000 },
      { id: "goal-2", name: "Laptop Upgrade", target: 750000, saved: 180000 }
    ],
    debts: [
      { id: "debt-1", person: "Tunde", direction: "receivable", amount: 60000, paid: 15000, dueDate: next.toISOString().slice(0, 10), note: "Trip split" },
      { id: "debt-2", person: "Cooperative Loan", direction: "owed", amount: 150000, paid: 50000, dueDate: `${m}-28`, note: "Monthly installment" }
    ]
  };
}

let state = loadState();
let calendarCursor = new Date();
let charts = {};
let toastTimer = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      const initial = {
        settings: {
          currencyCode: "NGN",
          currencySymbol: "₦",
          reminderDays: 5,
          autoRecurring: true
        },
        customCategories: { expense: [], income: [] },
        transactions: [],
        budgets: {},
        recurring: [],
        goals: [],
        debts: []
      };

      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }

    const parsed = JSON.parse(raw);

    return {
      settings: { currencyCode: "NGN", currencySymbol: "₦", reminderDays: 5, autoRecurring: true, ...(parsed.settings || {}) },
      customCategories: parsed.customCategories || { expense: [], income: [] },
      transactions: parsed.transactions || [],
      budgets: parsed.budgets || {},
      recurring: parsed.recurring || [],
      goals: parsed.goals || [],
      debts: parsed.debts || []
    };

  } catch (err) {
    console.error("Failed to load state:", err);
    return {
      settings: { currencyCode: "NGN", currencySymbol: "₦", reminderDays: 5, autoRecurring: true },
      customCategories: { expense: [], income: [] },
      transactions: [],
      budgets: {},
      recurring: [],
      goals: [],
      debts: []
    };
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    toast("Storage error: could not save changes.", "error");
  }
}

function fmt(amount) {
  const sym = state.settings.currencySymbol || "₦";
  const val = Number(amount || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sym}${val}`;
}

function toast(msg, type = "success") {
  const el = $("toast");
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = "toast"; }, 3000);
}

function getCategories(type) {
  const base = type === "income" ? DEFAULT_INCOME_CATS : DEFAULT_EXPENSE_CATS;
  const custom = state.customCategories[type] || [];
  return [...new Set([...base, ...custom])];
}

function addMonths(dateStr, freq) {
  const d = new Date(`${dateStr}T00:00:00`);
  if (freq === "weekly") d.setDate(d.getDate() + 7);
  else if (freq === "yearly") d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

function processDueRecurring(silent = false) {
  const today = todayISO();
  let posted = 0;
  state.recurring.forEach((rule) => {
    let guard = 0;
    while (rule.nextDate <= today && guard < 24) {
      state.transactions.push({
        id: `tx-rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: rule.type,
        amount: rule.amount,
        description: `${rule.title} (Recurring)`,
        category: rule.category,
        date: rule.nextDate,
        note: `Auto-posted (${rule.frequency})`
      });
      rule.nextDate = addMonths(rule.nextDate, rule.frequency);
      posted += 1;
      guard += 1;
    }
  });
  if (posted > 0) {
    saveState();
    if (!silent) toast(`Posted ${posted} due recurring transaction(s).`);
  } else if (!silent) {
    toast("No recurring transactions are due today.");
  }
}

function getUpcomingReminders() {
  const now = new Date(`${todayISO()}T00:00:00`);
  const leadMs = (Number(state.settings.reminderDays) || 5) * 86400000;
  const items = [];

  state.recurring.forEach((r) => {
    const due = new Date(`${r.nextDate}T00:00:00`);
    const diffDays = Math.ceil((due - now) / 86400000);
    if (diffDays <= Number(state.settings.reminderDays)) {
      items.push({ title: r.title, amount: r.amount, type: r.type, date: r.nextDate, diffDays, source: "Recurring" });
    }
  });

  state.debts.forEach((d) => {
    const rem = Math.max(0, d.amount - (d.paid || 0));
    if (rem <= 0) return;
    const due = new Date(`${d.dueDate}T00:00:00`);
    const diffDays = Math.ceil((due - now) / 86400000);
    if (diffDays <= Number(state.settings.reminderDays)) {
      items.push({
        title: `${d.direction === "owed" ? "Pay" : "Collect"}: ${d.person}`,
        amount: rem,
        type: d.direction === "owed" ? "expense" : "income",
        date: d.dueDate,
        diffDays,
        source: "Debt"
      });
    }
  });

  return items.sort((a, b) => a.diffDays - b.diffDays);
}

function populateSelects() {
  const allCats = [...new Set([...getCategories("expense"), ...getCategories("income")])];
  $("filterCategory").innerHTML = `<option value="all">All Categories</option>` + allCats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  $("budgetCategory").innerHTML = `<option value="Overall">Overall Monthly Budget</option>` + getCategories("expense").map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  syncRecurringCategorySelect();
  syncTxCategorySelect(document.querySelector('input[name="txType"]:checked')?.value || "expense");
}

function syncRecurringCategorySelect() {
  const type = $("recType").value;
  $("recCategory").innerHTML = getCategories(type).map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
}

function syncTxCategorySelect(type, selected = "") {
  $("txCategory").innerHTML = getCategories(type)
    .map((c) => `<option value="${esc(c)}" ${c === selected ? "selected" : ""}>${esc(c)}</option>`)
    .join("");
}

function switchSection(name) {
  document.querySelectorAll(".page-section").forEach((s) => s.classList.toggle("active", s.id === `section-${name}`));
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.section === name));
  const titles = {
    dashboard: "Dashboard",
    transactions: "Transactions",
    recurring: "Recurring & Bills",
    calendar: "Financial Calendar",
    goals: "Savings Goals",
    debts: "Debt Tracker",
    budget: "Budget Management",
    reports: "Analytics & Reports",
    settings: "Settings"
  };
  $("pageTitle").textContent = titles[name] || "Dashboard";
  $("sidebar").classList.remove("open");
  $("sidebarOverlay").classList.remove("open");
  if (name === "dashboard" || name === "reports") renderCharts();
  if (name === "calendar") renderCalendar();
}

function openTxModal(tx = null) {
  $("txError").textContent = "";
  $("transactionForm").reset();
  $("modalTitle").textContent = tx ? "Edit Transaction" : "Add Transaction";
  $("txId").value = tx ? tx.id : "";
  $("txAmount").value = tx ? tx.amount : "";
  $("txDate").value = tx ? tx.date : todayISO();
  $("txDescription").value = tx ? tx.description : "";
  $("txNote").value = tx ? (tx.note || "") : "";
  $(tx?.type === "income" ? "typeIncome" : "typeExpense").checked = true;
  syncTxCategorySelect(tx?.type || "expense", tx?.category || "");
  $("transactionModal").classList.add("open");
}

function progressBar(title, subtitle, current, target, actionsHtml = "") {
  const raw = target > 0 ? (current / target) * 100 : 0;
  const cls = raw >= 100 ? "progress-over" : raw >= 75 ? "progress-warn" : "progress-ok";
  return `
    <div class="budget-item">
      <div class="budget-item-top">
        <div>
          <span class="budget-item-title">${esc(title)}</span>
          ${subtitle ? `<span class="item-note">${esc(subtitle)}</span>` : ""}
        </div>
        <div class="header-mini-actions">
          <span class="budget-item-values">${fmt(current)} / ${fmt(target)}</span>
          ${actionsHtml}
        </div>
      </div>
      <div class="progress-track"><div class="progress-fill ${cls}" style="width:${Math.min(raw, 100)}%"></div></div>
      <div class="budget-status">
        <span>${raw.toFixed(1)}%</span>
        <span>Remaining: ${fmt(Math.max(target - current, 0))}</span>
      </div>
    </div>`;
}

function renderAll() {
  $("brandCurrencyIcon").textContent = state.settings.currencySymbol || "₦";
  populateSelects();
  renderReminders();
  renderDashboard();
  renderTransactions();
  renderRecurring();
  renderCalendar();
  renderGoals();
  renderDebts();
  renderBudgets();
  renderSettings();
  renderCharts();
}

function renderReminders() {
  const reminders = getUpcomingReminders();
  $("reminderBadge").textContent = reminders.length;
  $("remindersPanel").innerHTML = reminders.length
    ? `<div class="card-header"><h3>Upcoming Payment Reminders</h3></div><div class="recent-list">${
        reminders.map((r) => `
          <div class="recent-item">
            <div class="recent-info"><h4>${esc(r.title)}</h4><span>${r.source} &bull; Due ${r.date} (${r.diffDays <= 0 ? "Due/Overdue" : `in ${r.diffDays}d`})</span></div>
            <div class="recent-amount ${r.type === "income" ? "text-income" : "text-expense"}">${fmt(r.amount)}</div>
          </div>`).join("")
      }</div>`
    : `<p class="card-meta">No upcoming bills or debts within ${state.settings.reminderDays} days.</p>`;
}

function renderDashboard() {
  const incomeList = state.transactions.filter((t) => t.type === "income");
  const expenseList = state.transactions.filter((t) => t.type === "expense");
  const totalIncome = incomeList.reduce((s, t) => s + t.amount, 0);
  const totalExpenses = expenseList.reduce((s, t) => s + t.amount, 0);
  const balance = totalIncome - totalExpenses;

  const goalsTotal = state.goals.reduce((s, g) => s + Number(g.saved || 0), 0);
  const debtOwed = state.debts.filter((d) => d.direction === "owed").reduce((s, d) => s + Math.max(0, d.amount - (d.paid || 0)), 0);
  const debtRec = state.debts.filter((d) => d.direction === "receivable").reduce((s, d) => s + Math.max(0, d.amount - (d.paid || 0)), 0);
  const netWorth = balance + goalsTotal + debtRec - debtOwed;

  const curMonth = monthKey();
  const prevDate = new Date();
  prevDate.setMonth(prevDate.getMonth() - 1);
  const prevMonth = monthKey(prevDate);

  const curInc = incomeList.filter((t) => t.date.startsWith(curMonth)).reduce((s, t) => s + t.amount, 0);
  const curExp = expenseList.filter((t) => t.date.startsWith(curMonth)).reduce((s, t) => s + t.amount, 0);
  const prevExp = expenseList.filter((t) => t.date.startsWith(prevMonth)).reduce((s, t) => s + t.amount, 0);

  const savingsRate = curInc > 0 ? ((curInc - curExp) / curInc) * 100 : 0;
  const expDiff = prevExp > 0 ? ((curExp - prevExp) / prevExp) * 100 : 0;

  $("dashNetWorth").textContent = fmt(netWorth);
  $("dashBalance").textContent = fmt(balance);
  $("dashSavingsRate").textContent = `${savingsRate.toFixed(1)}%`;
  $("dashComparisonMeta").textContent = prevExp > 0
    ? `Expenses ${expDiff >= 0 ? "+" : ""}${expDiff.toFixed(1)}% vs ${prevMonth}`
    : "No prior month baseline";
  $("dashIncome").textContent = fmt(totalIncome);
  $("dashExpenses").textContent = fmt(totalExpenses);
  $("dashIncomeCount").textContent = `${incomeList.length} entries`;
  $("dashExpenseCount").textContent = `${expenseList.length} entries`;

  const recent = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  $("recentTransactions").innerHTML = recent.length
    ? recent.map((t) => `
      <div class="recent-item">
        <div class="recent-info"><h4>${esc(t.description)}</h4><span>${esc(t.category)} &bull; ${t.date}</span></div>
        <div class="recent-amount ${t.type === "income" ? "text-income" : "text-expense"}">${t.type === "income" ? "+" : "-"}${fmt(t.amount)}</div>
      </div>`).join("")
    : `<div class="empty-state"><p>No transactions recorded yet.</p></div>`;

  $("dashBudgetSnapshot").innerHTML = state.budgets.Overall
    ? progressBar(`Overall Monthly (${curMonth})`, "", curExp, state.budgets.Overall)
    : `<p class="card-meta">Set an Overall budget in Budgets to track monthly limits.</p>`;

  const upcoming = getUpcomingReminders().slice(0, 4);
  $("dashUpcomingList").innerHTML = upcoming.length
    ? upcoming.map((u) => `
      <div class="recent-item">
        <div class="recent-info"><h4>${esc(u.title)}</h4><span>${u.date} &bull; ${u.source}</span></div>
        <div class="recent-amount ${u.type === "income" ? "text-income" : "text-expense"}">${fmt(u.amount)}</div>
      </div>`).join("")
    : `<p class="card-meta">No upcoming items in your reminder window.</p>`;
}

function renderTransactions() {
  const q = $("searchInput").value.trim().toLowerCase();
  const type = $("filterType").value;
  const cat = $("filterCategory").value;
  const mo = $("filterDate").value;

  const rows = state.transactions
    .filter((t) =>
      (!q || t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q) || (t.note || "").toLowerCase().includes(q)) &&
      (type === "all" || t.type === type) &&
      (cat === "all" || t.category === cat) &&
      (!mo || t.date.startsWith(mo))
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  $("txCountBadge").textContent = rows.length;
  $("emptyTransactions").style.display = rows.length ? "none" : "block";
  $("transactionTableBody").innerHTML = rows.map((t) => `
    <tr>
      <td>${t.date}</td>
      <td><strong>${esc(t.description)}</strong>${t.note ? `<span class="item-note">${esc(t.note)}</span>` : ""}</td>
      <td>${esc(t.category)}</td>
      <td><span class="pill pill-${t.type}">${t.type}</span></td>
      <td class="text-right ${t.type === "income" ? "text-income" : "text-expense"}"><strong>${t.type === "income" ? "+" : "-"}${fmt(t.amount)}</strong></td>
      <td class="text-center">
        <button class="action-btn" onclick="editTx('${t.id}')">Edit</button>
        <button class="action-btn delete" onclick="deleteTx('${t.id}')">Delete</button>
      </td>
    </tr>`).join("");
}

function renderRecurring() {
  $("recurringList").innerHTML = state.recurring.length
    ? state.recurring.map((r) => `
      <div class="budget-item">
        <div class="budget-item-top">
          <div>
            <span class="budget-item-title">${esc(r.title)}</span>
            <span class="item-note">${r.type.toUpperCase()} &bull; ${r.category} &bull; ${r.frequency} &bull; Next: ${r.nextDate}</span>
          </div>
          <div class="header-mini-actions">
            <span class="${r.type === "income" ? "text-income" : "text-expense"}"><strong>${fmt(r.amount)}</strong></span>
            <button class="action-btn" onclick="postRecurringNow('${r.id}')">Post</button>
            <button class="action-btn delete" onclick="deleteRecurring('${r.id}')">Remove</button>
          </div>
        </div>
      </div>`).join("")
    : `<div class="empty-state"><p>No recurring schedules yet.</p></div>`;
}

function renderCalendar() {
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  $("calendarMonthTitle").textContent = calendarCursor.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = todayISO();

  const eventsByDate = {};
  const addEvent = (date, label, type) => {
    if (!eventsByDate[date]) eventsByDate[date] = [];
    eventsByDate[date].push({ label, type });
  };

  state.transactions.forEach((t) => addEvent(t.date, `${t.type === "income" ? "+" : "-"}${fmt(t.amount)} ${t.description}`, t.type));
  state.recurring.forEach((r) => addEvent(r.nextDate, `Bill: ${r.title}`, r.type));
  state.debts.forEach((d) => {
    if (d.amount - (d.paid || 0) > 0) addEvent(d.dueDate, `Debt: ${d.person}`, d.direction === "owed" ? "expense" : "income");
  });

  const cells = [];
  for (let i = 0; i < firstDay; i += 1) cells.push(`<div class="cal-day muted"></div>`);
  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const evs = (eventsByDate[iso] || []).slice(0, 3);
    cells.push(`
      <div class="cal-day ${iso === todayStr ? "today" : ""}">
        <span class="cal-num">${day}</span>
        ${evs.map((e) => `<div class="cal-event ${e.type}" title="${esc(e.label)}">${esc(e.label)}</div>`).join("")}
      </div>`);
  }
  $("calendarGrid").innerHTML = cells.join("");
}

function renderGoals() {
  $("goalsList").innerHTML = state.goals.length
    ? state.goals.map((g) => progressBar(
        g.name,
        `Target: ${fmt(g.target)}`,
        g.saved,
        g.target,
        `
          <button class="action-btn" onclick="contributeGoal('${g.id}', 10000)">+${fmt(10000)}</button>
          <button class="action-btn" onclick="contributeGoalCustom('${g.id}')">Contribute</button>
          <button class="action-btn delete" onclick="deleteGoal('${g.id}')">Delete</button>
        `
      )).join("")
    : `<div class="empty-state"><p>No savings goals created yet.</p></div>`;
}

function renderDebts() {
    const owed = state.debts.filter((d) => d.direction === "owed").reduce((s, d) => s + Math.max(0, d.amount - (d.paid || 0)), 0);
    const rec = state.debts.filter((d) => d.direction === "receivable").reduce((s, d) => s + Math.max(0, d.amount - (d.paid || 0)), 0);
    $("debtOwedTotal").textContent = fmt(owed);
    $("debtReceivableTotal").textContent = fmt(rec);
  
    $("debtsList").innerHTML = state.debts.length
      ? state.debts.map((d) => progressBar(
          `${d.person} (${d.direction === "owed" ? "You Owe" : "Owed to You"})`,
          `Due: ${d.dueDate}${d.note ? ` • ${d.note}` : ""}`,
          d.paid || 0,
          d.amount,
          `
            <button class="action-btn" onclick="recordDebtPayment('${d.id}')">Record Payment</button>
            <button class="action-btn delete" onclick="deleteDebt('${d.id}')">Delete</button>
          `
        )).join("")
      : `<div class="empty-state"><p>No active debts tracked.</p></div>`;
  }
  
  function renderBudgets() {
    const mk = monthKey();
    $("budgetMonthLabel").textContent = `Tracking: ${mk}`;
    const entries = Object.entries(state.budgets);
    $("budgetList").innerHTML = entries.length
      ? entries.map(([cat, limit]) => {
          const spent = state.transactions
            .filter((t) => t.type === "expense" && t.date.startsWith(mk) && (cat === "Overall" || t.category === cat))
            .reduce((s, t) => s + t.amount, 0);
          return progressBar(cat, "", spent, limit, `<button class="action-btn delete" onclick="deleteBudget('${esc(cat)}')">Remove</button>`);
        }).join("")
      : `<div class="empty-state"><p>No budgets configured yet.</p></div>`;
  }
  
  function renderSettings() {
    $("settingCurrency").value = `${state.settings.currencyCode}|${state.settings.currencySymbol}`;
    $("settingReminderDays").value = state.settings.reminderDays;
    $("settingAutoRecurring").checked = Boolean(state.settings.autoRecurring);
  
    const chips = [
      ...(state.customCategories.expense || []).map((c) => ({ c, type: "expense" })),
      ...(state.customCategories.income || []).map((c) => ({ c, type: "income" }))
    ];
    $("customCategoriesList").innerHTML = chips.length
      ? chips.map((x) => `<span class="tag-chip">${esc(x.c)} (${x.type}) <button onclick="removeCustomCategory('${x.type}','${esc(x.c)}')">&times;</button></span>`).join("")
      : `<span class="card-meta">No custom categories added.</span>`;
  }
  
  function renderCharts() {
    if (typeof Chart === "undefined") return;
    Object.values(charts).forEach((c) => c?.destroy());
    charts = {};
    Chart.defaults.color = "#9aa0a6";
    Chart.defaults.borderColor = "#2d323b";
  
    const monthsMap = {};
    state.transactions.forEach((t) => {
      const m = t.date.slice(0, 7);
      if (!monthsMap[m]) monthsMap[m] = { income: 0, expense: 0 };
      monthsMap[m][t.type] += t.amount;
    });
    const months = Object.keys(monthsMap).sort();
  
    const totalInc = state.transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const totalExp = state.transactions.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    $("analyticsSummaryText").textContent = `Total Income: ${fmt(totalInc)} | Total Expenses: ${fmt(totalExp)} | Net Cash Flow: ${fmt(totalInc - totalExp)}`;
  
    if ($("dashComparisonChart")) {
      charts.dash = new Chart($("dashComparisonChart"), {
        type: "bar",
        data: {
          labels: months.slice(-6),
          datasets: [
            { label: "Income", data: months.slice(-6).map((m) => monthsMap[m].income), backgroundColor: "#22c55e", borderRadius: 6 },
            { label: "Expenses", data: months.slice(-6).map((m) => monthsMap[m].expense), backgroundColor: "#ef4444", borderRadius: 6 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
      });
    }
  
    const catTotals = {};
    state.transactions.filter((t) => t.type === "expense").forEach((t) => { catTotals[t.category] = (catTotals[t.category] || 0) + t.amount; });
    if ($("categoryChart")) {
      charts.cat = new Chart($("categoryChart"), {
        type: "doughnut",
        data: {
          labels: Object.keys(catTotals),
          datasets: [{ data: Object.values(catTotals), backgroundColor: ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6"], borderColor: "#1c1f24", borderWidth: 2 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
      });
    }
  
    if ($("incomeExpenseChart")) {
      charts.ie = new Chart($("incomeExpenseChart"), {
        type: "bar",
        data: { labels: ["Income", "Expenses"], datasets: [{ data: [totalInc, totalExp], backgroundColor: ["#22c55e", "#ef4444"], borderRadius: 8, maxBarThickness: 72 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
      });
    }
  
    if ($("monthlyTrendChart")) {
      charts.trend = new Chart($("monthlyTrendChart"), {
        type: "line",
        data: {
          labels: months,
          datasets: [
            { label: "Income", data: months.map((m) => monthsMap[m].income), borderColor: "#22c55e", tension: 0.3 },
            { label: "Expenses", data: months.map((m) => monthsMap[m].expense), borderColor: "#ef4444", tension: 0.3 },
            { label: "Net Savings", data: months.map((m) => monthsMap[m].income - monthsMap[m].expense), borderColor: "#3b82f6", tension: 0.3 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
      });
    }
  }
  
  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
  
  function exportTransactionsCsv() {
    const header = ["ID", "Date", "Type", "Category", "Description", "Note", "Amount"];
    const lines = [header.join(",")];
    state.transactions.forEach((t) => {
      lines.push([t.id, t.date, t.type, t.category, t.description, t.note || "", t.amount]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
    });
    downloadFile(`nairaflow-transactions-${todayISO()}.csv`, lines.join("\n"), "text/csv;charset=utf-8;");
    toast("Transactions exported to CSV.");
  }
  
  function exportReportCsv() {
    const catTotals = {};
    state.transactions.filter((t) => t.type === "expense").forEach((t) => { catTotals[t.category] = (catTotals[t.category] || 0) + t.amount; });
    const lines = ["Category,Total Spent"];
    Object.entries(catTotals).forEach(([cat, val]) => lines.push(`"${cat.replace(/"/g, '""')}",${val}`));
    downloadFile(`nairaflow-report-${todayISO()}.csv`, lines.join("\n"), "text/csv;charset=utf-8;");
    toast("Analytics report exported to CSV.");
  }
  
  // Global action handlers
  window.editTx = (id) => { const tx = state.transactions.find((t) => t.id === id); if (tx) openTxModal(tx); };
  window.deleteTx = (id) => { if (confirm("Delete this transaction?")) { state.transactions = state.transactions.filter((t) => t.id !== id); saveState(); renderAll(); toast("Transaction deleted.", "error"); } };
  window.deleteRecurring = (id) => { state.recurring = state.recurring.filter((r) => r.id !== id); saveState(); renderAll(); toast("Recurring rule removed."); };
  window.postRecurringNow = (id) => {
    const r = state.recurring.find((x) => x.id === id);
    if (!r) return;
    state.transactions.push({ id: `tx-${Date.now()}`, type: r.type, amount: r.amount, description: `${r.title} (Manual Post)`, category: r.category, date: todayISO(), note: "Posted from recurring" });
    r.nextDate = addMonths(r.nextDate, r.frequency);
    saveState(); renderAll(); toast("Recurring transaction posted.");
  };
  window.contributeGoal = (id, amt) => {
    const g = state.goals.find((x) => x.id === id);
    if (!g) return;
    g.saved = Number(g.saved || 0) + amt;
    saveState(); renderAll(); toast(`Added ${fmt(amt)} to ${g.name}.`);
  };
  window.contributeGoalCustom = (id) => {
    const raw = prompt("Enter contribution amount:");
    const amt = parseFloat(raw);
    if (!amt || amt <= 0) return toast("Invalid contribution amount.", "error");
    window.contributeGoal(id, amt);
  };
  window.deleteGoal = (id) => { state.goals = state.goals.filter((g) => g.id !== id); saveState(); renderAll(); toast("Goal removed."); };
  window.recordDebtPayment = (id) => {
    const d = state.debts.find((x) => x.id === id);
    if (!d) return;
    const amt = parseFloat(prompt("Enter payment amount:"));
    if (!amt || amt <= 0) return toast("Invalid payment amount.", "error");
    d.paid = Math.min(d.amount, Number(d.paid || 0) + amt);
    saveState(); renderAll(); toast("Debt payment recorded.");
  };
  window.deleteDebt = (id) => { state.debts = state.debts.filter((d) => d.id !== id); saveState(); renderAll(); toast("Debt removed."); };
  window.deleteBudget = (cat) => { delete state.budgets[cat]; saveState(); renderAll(); toast(`Budget removed for ${cat}.`); };
  window.removeCustomCategory = (type, name) => {
    state.customCategories[type] = (state.customCategories[type] || []).filter((c) => c !== name);
    saveState(); renderAll(); toast(`Removed custom category ${name}.`);
  };
  
  document.addEventListener("DOMContentLoaded", () => {
    $("currentDateLabel").textContent = new Date().toLocaleDateString("en-NG", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    if (state.settings.autoRecurring) processDueRecurring(true);
    renderAll();
  
    document.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => switchSection(b.dataset.section)));
    document.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => switchSection(b.dataset.goto)));
    $("menuToggle").addEventListener("click", () => { $("sidebar").classList.add("open"); $("sidebarOverlay").classList.add("open"); });
    $("sidebarOverlay").addEventListener("click", () => { $("sidebar").classList.remove("open"); $("sidebarOverlay").classList.remove("open"); });
    $("btnRemindersToggle").addEventListener("click", () => {
      const p = $("remindersPanel");
      p.style.display = p.style.display === "none" ? "block" : "none";
    });
  
    $("btnOpenModal").addEventListener("click", () => openTxModal());
    $("btnAddQuick").addEventListener("click", () => openTxModal());
    $("btnCloseModal").addEventListener("click", () => $("transactionModal").classList.remove("open"));
    $("btnCancelModal").addEventListener("click", () => $("transactionModal").classList.remove("open"));
    $("transactionModal").addEventListener("click", (e) => { if (e.target.id === "transactionModal") $("transactionModal").classList.remove("open"); });
    document.querySelectorAll('input[name="txType"]').forEach((r) => r.addEventListener("change", (e) => syncTxCategorySelect(e.target.value)));
    $("recType").addEventListener("change", syncRecurringCategorySelect);
  
    $("transactionForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const id = $("txId").value;
      const type = document.querySelector('input[name="txType"]:checked').value;
      const amount = parseFloat($("txAmount").value);
      const date = $("txDate").value;
      const description = $("txDescription").value.trim();
      const category = $("txCategory").value;
      const note = $("txNote").value.trim();
      if (!amount || amount <= 0) { $("txError").textContent = "Enter an amount greater than 0."; return; }
      if (!date || !description || !category) { $("txError").textContent = "Complete all required fields."; return; }
      if (id) {
        state.transactions = state.transactions.map((t) => (t.id === id ? { id, type, amount, description, category, date, note } : t));
        toast("Transaction updated.");
      } else {
        state.transactions.push({ id: `tx-${Date.now()}`, type, amount, description, category, date, note });
        toast("Transaction added.");
      }
      saveState(); $("transactionModal").classList.remove("open"); renderAll();
    });
  
    $("recurringForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const title = $("recTitle").value.trim();
      const type = $("recType").value;
      const amount = parseFloat($("recAmount").value);
      const category = $("recCategory").value;
      const frequency = $("recFrequency").value;
      const nextDate = $("recNextDate").value;
      if (!title || !amount || amount <= 0 || !nextDate) { $("recError").textContent = "Provide valid recurring details."; return; }
      $("recError").textContent = "";
      state.recurring.push({ id: `rec-${Date.now()}`, title, type, amount, category, frequency, nextDate });
      saveState(); e.target.reset(); $("recNextDate").value = todayISO(); renderAll(); toast("Recurring rule saved.");
    });
  
    $("btnProcessDue").addEventListener("click", () => { processDueRecurring(false); renderAll(); });
  
    $("goalForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("goalName").value.trim();
      const target = parseFloat($("goalTarget").value);
      const saved = parseFloat($("goalSaved").value || "0");
      if (!name || !target || target <= 0 || saved < 0) { $("goalError").textContent = "Enter valid goal amounts."; return; }
      $("goalError").textContent = "";
      state.goals.push({ id: `goal-${Date.now()}`, name, target, saved });
      saveState(); e.target.reset(); $("goalSaved").value = "0"; renderAll(); toast("Savings goal created.");
    });
  
    $("debtForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const person = $("debtPerson").value.trim();
      const direction = $("debtDirection").value;
      const amount = parseFloat($("debtAmount").value);
      const dueDate = $("debtDue").value;
      const note = $("debtNote").value.trim();
      if (!person || !amount || amount <= 0 || !dueDate) { $("debtError").textContent = "Complete all required debt fields."; return; }
      $("debtError").textContent = "";
      state.debts.push({ id: `debt-${Date.now()}`, person, direction, amount, paid: 0, dueDate, note });
      saveState(); e.target.reset(); renderAll(); toast("Debt entry added.");
    });
  
    $("budgetForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const cat = $("budgetCategory").value;
      const limit = parseFloat($("budgetLimit").value);
      if (!limit || limit <= 0) { $("budgetError").textContent = "Enter a budget limit greater than 0."; return; }
      $("budgetError").textContent = "";
      state.budgets[cat] = limit;
      $("budgetLimit").value = "";
      saveState(); renderAll(); toast(`Budget saved for ${cat}.`);
    });
  
    $("settingsForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const [currencyCode, currencySymbol] = $("settingCurrency").value.split("|");
      state.settings.currencyCode = currencyCode;
      state.settings.currencySymbol = currencySymbol;
      state.settings.reminderDays = Math.max(1, Math.min(30, parseInt($("settingReminderDays").value, 10) || 5));
      state.settings.autoRecurring = $("settingAutoRecurring").checked;
      saveState(); renderAll(); toast("Settings updated.");
    });
  
    $("customCategoryForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("customCatName").value.trim();
      const type = $("customCatType").value;
      if (!name) return;
      state.customCategories[type] = [...new Set([...(state.customCategories[type] || []), name])];
      $("customCatName").value = "";
      saveState(); renderAll(); toast(`Added category "${name}".`);
    });
  
    $("btnPrevMonth").addEventListener("click", () => { calendarCursor.setMonth(calendarCursor.getMonth() - 1); renderCalendar(); });
    $("btnNextMonth").addEventListener("click", () => { calendarCursor.setMonth(calendarCursor.getMonth() + 1); renderCalendar(); });
  
    ["searchInput", "filterType", "filterCategory", "filterDate"].forEach((id) => $(id).addEventListener("input", renderTransactions));
    $("btnResetFilters").addEventListener("click", () => {
      $("searchInput").value = ""; $("filterType").value = "all"; $("filterCategory").value = "all"; $("filterDate").value = "";
      renderTransactions();
    });
  
    $("btnExportCsvSidebar").addEventListener("click", exportTransactionsCsv);
    $("btnExportTxCsv").addEventListener("click", exportTransactionsCsv);
    $("btnExportReportCsv").addEventListener("click", exportReportCsv);
  
    $("btnBackupJson").addEventListener("click", () => {
      downloadFile(`nairaflow-backup-${todayISO()}.json`, JSON.stringify(state, null, 2), "application/json");
      toast("Backup JSON downloaded.");
    });
  
    $("restoreJsonInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = JSON.parse(reader.result);
          if (!Array.isArray(imported.transactions)) throw new Error("Invalid backup structure.");
          state = { ...createSampleState(), ...imported };
          saveState(); renderAll(); toast("Backup restored successfully.");
        } catch {
          toast("Invalid backup file.", "error");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });
  
    $("btnClearAll").addEventListener("click", () => {
      if (!confirm("Reset all NairaFlow data to empty state?")) return;
      state = {
        settings: state.settings,
        customCategories: { expense: [], income: [] },
        transactions: [], budgets: {}, recurring: [], goals: [], debts: []
      };
      saveState(); renderAll(); toast("All data cleared.", "error");
    });
  
    $("btnLoadSamples").addEventListener("click", () => {
      const keepSettings = state.settings;
      state = createSampleState();
      state.settings = keepSettings;
      saveState(); renderAll(); toast("Sample dataset loaded.");
    });
  });
