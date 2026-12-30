import {
  DEFAULT_PROFILE,
  isFirebaseConfigured,
  mapFirebaseError,
  observeAuthState,
  signUpWithEmail,
  loginWithEmail,
  logoutUser,
  getUserProfile,
  saveUserProfile,
  getCycleData,
  saveCycleData,
} from "./firebase.js";
import {
  MONTH_NAMES,
  getPreviousMonth,
  getNextMonth,
  getCycleId,
  getDefaultCycle,
  getCycleDates,
  formatCycleRange,
  formatCycleTitle,
} from "./cycleDates.js";
import {
  toNonNegativeNumber,
  round2,
  formatCurrency,
  parseHhMmToMinutes,
  formatMinutesAsHhMm,
  formatMinutesAsHhMmInput,
  calculateCycleSummary,
  sanitizeEntriesForStorage,
} from "./calculator.js";

// --- DOM References ---
const el = {
  configBanner: document.getElementById("config-banner"),
  loadingView: document.getElementById("loading-view"),
  authView: document.getElementById("auth-view"),
  appView: document.getElementById("app-view"),

  // Auth
  tabLogin: document.getElementById("tab-login"),
  tabSignup: document.getElementById("tab-signup"),
  authForm: document.getElementById("auth-form"),
  authError: document.getElementById("auth-error"),
  authNameGroup: document.getElementById("auth-name-group"),
  authName: document.getElementById("auth-name"),
  authEmail: document.getElementById("auth-email"),
  authPassword: document.getElementById("auth-password"),
  authPasswordHint: document.getElementById("auth-password-hint"),
  togglePasswordBtn: document.getElementById("toggle-password-btn"),
  authSubmitBtn: document.getElementById("auth-submit-btn"),
  authSubmitLabel: document.getElementById("auth-submit-label"),
  authSubmitSpinner: document.getElementById("auth-submit-spinner"),

  // Header
  headerGreeting: document.getElementById("header-greeting"),
  userAvatar: document.getElementById("user-avatar"),
  openProfileBtn: document.getElementById("open-profile-btn"),
  signoutBtn: document.getElementById("signout-btn"),

  // Cycle Controls
  prevCycleBtn: document.getElementById("prev-cycle-btn"),
  nextCycleBtn: document.getElementById("next-cycle-btn"),
  cycleMonth: document.getElementById("cycle-month"),
  cycleYear: document.getElementById("cycle-year"),
  cycleRangeBadge: document.getElementById("cycle-range-badge"),
  cycleStatusPill: document.getElementById("cycle-status-pill"),
  saveCycleBtn: document.getElementById("save-cycle-btn"),
  saveCycleBtnBottom: document.getElementById("save-cycle-btn-bottom"),
  saveFeedback: document.getElementById("save-feedback"),

  // Grid
  gridSubtitle: document.getElementById("grid-subtitle"),
  loggedDaysBadge: document.getElementById("logged-days-badge"),
  gridLoading: document.getElementById("grid-loading"),
  gridTableWrapper: document.getElementById("grid-table-wrapper"),
  otTableBody: document.getElementById("ot-table-body"),
  tableTotalNormal: document.getElementById("table-total-normal"),
  tableTotalDouble: document.getElementById("table-total-double"),

  // Summary
  summaryPredictedSalary: document.getElementById("summary-predicted-salary"),
  formulaBasic: document.getElementById("formula-basic"),
  formulaAllowance: document.getElementById("formula-allowance"),
  formulaOt: document.getElementById("formula-ot"),
  formulaDeductions: document.getElementById("formula-deductions"),
  summaryNormalHrs: document.getElementById("summary-normal-hrs"),
  summaryNormalRate: document.getElementById("summary-normal-rate"),
  summaryNormalAmount: document.getElementById("summary-normal-amount"),
  summaryDoubleHrs: document.getElementById("summary-double-hrs"),
  summaryDoubleRate: document.getElementById("summary-double-rate"),
  summaryDoubleAmount: document.getElementById("summary-double-amount"),
  summaryTotalOt: document.getElementById("summary-total-ot"),

  // Editable Cycle Snapshot Inputs
  applyDefaultsBtn: document.getElementById("apply-defaults-btn"),
  cycleBasicSalary: document.getElementById("cycle-basic-salary"),
  cycleAllowance: document.getElementById("cycle-allowance"),
  cycleDeductions: document.getElementById("cycle-deductions"),
  cycleNormalRate: document.getElementById("cycle-normal-rate"),
  cycleDoubleRate: document.getElementById("cycle-double-rate"),

  // Profile Modal
  profileModal: document.getElementById("profile-modal"),
  closeProfileBtn: document.getElementById("close-profile-btn"),
  cancelProfileBtn: document.getElementById("cancel-profile-btn"),
  profileForm: document.getElementById("profile-form"),
  profileFeedback: document.getElementById("profile-feedback"),
  profileDisplayName: document.getElementById("profile-display-name"),
  profileBasicSalary: document.getElementById("profile-basic-salary"),
  profileFixedAllowance: document.getElementById("profile-fixed-allowance"),
  profileDefaultDeductions: document.getElementById("profile-default-deductions"),
  profileNormalOtRate: document.getElementById("profile-normal-ot-rate"),
  profileDoubleOtRate: document.getElementById("profile-double-ot-rate"),
  saveProfileBtn: document.getElementById("save-profile-btn"),
  saveProfileLabel: document.getElementById("save-profile-label"),
  saveProfileSpinner: document.getElementById("save-profile-spinner"),

  // Confirmation Modal
  confirmModal: document.getElementById("confirm-modal"),
  confirmTitle: document.getElementById("confirm-modal-title"),
  confirmMessage: document.getElementById("confirm-modal-message"),
  confirmCancelBtn: document.getElementById("confirm-cancel-btn"),
  confirmOkBtn: document.getElementById("confirm-ok-btn"),
};

// --- Application State ---
const defaultCycle = getDefaultCycle();
const state = {
  authMode: "login",
  justSignedUp: false,
  user: null,
  profile: { ...DEFAULT_PROFILE },
  year: defaultCycle.year,
  month: defaultCycle.month,
  cycleId: getCycleId(defaultCycle.year, defaultCycle.month),
  cycleDates: [],
  isNewCycle: true,
  isDirty: false,
  isLoadingCycle: false,
  isSavingCycle: false,
  cycleLoadToken: 0,
  snapshot: {
    basicSalary: 0,
    allowance: 0,
    deductions: 0,
    normalOtRate: 0,
    doubleOtRate: 0,
  },
  entries: {},
};

let confirmResolver = null;
let feedbackTimer = null;

// --- Utility UI Helpers ---
function showView(view) {
  el.loadingView.classList.toggle("hidden", view !== "loading");
  el.authView.classList.toggle("hidden", view !== "auth");
  el.authView.classList.toggle("flex", view === "auth");
  el.appView.classList.toggle("hidden", view !== "app");
  el.appView.classList.toggle("flex", view === "app");
}

function setBannerMessage(element, message, type = "info") {
  if (!message) {
    element.textContent = "";
    element.classList.add("hidden");
    return;
  }

  element.textContent = message;
  element.className = "rounded-xl px-3.5 py-2 text-xs font-medium sm:text-sm";

  if (element === el.saveFeedback) {
    element.classList.add("mt-3");
  }

  if (type === "success") {
    element.classList.add("border", "border-emerald-200", "bg-emerald-50", "text-emerald-800");
  } else if (type === "error") {
    element.classList.add("border", "border-red-200", "bg-red-50", "text-red-700");
  } else if (type === "warning") {
    element.classList.add("border", "border-amber-200", "bg-amber-50", "text-amber-800");
  } else {
    element.classList.add("border", "border-indigo-200", "bg-indigo-50", "text-indigo-800");
  }
}

function showSaveFeedback(message, type = "info", autoHideMs = 0) {
  if (feedbackTimer) {
    clearTimeout(feedbackTimer);
    feedbackTimer = null;
  }
  setBannerMessage(el.saveFeedback, message, type);
  if (autoHideMs > 0) {
    feedbackTimer = setTimeout(() => {
      setBannerMessage(el.saveFeedback, "");
      feedbackTimer = null;
    }, autoHideMs);
  }
}

function openConfirm({ title, message, confirmLabel = "Continue", destructive = false }) {
  el.confirmTitle.textContent = title;
  el.confirmMessage.textContent = message;
  el.confirmOkBtn.textContent = confirmLabel;
  el.confirmOkBtn.className = destructive
    ? "rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
    : "rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700";

  el.confirmModal.classList.remove("hidden");
  el.confirmModal.classList.add("flex");
  el.confirmOkBtn.focus();

  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}

function closeConfirm(result) {
  el.confirmModal.classList.add("hidden");
  el.confirmModal.classList.remove("flex");
  if (confirmResolver) {
    const resolve = confirmResolver;
    confirmResolver = null;
    resolve(result);
  }
}

function formatInputNumber(value) {
  const num = round2(toNonNegativeNumber(value));
  return String(num);
}

function formatTimestamp(date = new Date()) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// --- Year & Month Selectors ---
function populateCycleSelectors() {
  el.cycleMonth.innerHTML = "";
  MONTH_NAMES.forEach((name, index) => {
    const opt = document.createElement("option");
    opt.value = String(index + 1);
    opt.textContent = name;
    el.cycleMonth.appendChild(opt);
  });

  const currentYear = new Date().getFullYear();
  const minYear = Math.min(2020, currentYear - 5, state.year - 2);
  const maxYear = Math.max(2035, currentYear + 5, state.year + 2);

  el.cycleYear.innerHTML = "";
  for (let y = minYear; y <= maxYear; y += 1) {
    const opt = document.createElement("option");
    opt.value = String(y);
    opt.textContent = String(y);
    el.cycleYear.appendChild(opt);
  }

  syncCycleSelectorsToState();
}

function ensureYearOption(year) {
  const exists = Array.from(el.cycleYear.options).some((opt) => Number(opt.value) === year);
  if (!exists) {
    const opt = document.createElement("option");
    opt.value = String(year);
    opt.textContent = String(year);
    if (year < Number(el.cycleYear.options[0]?.value || year)) {
      el.cycleYear.prepend(opt);
    } else {
      el.cycleYear.appendChild(opt);
    }
  }
}

function syncCycleSelectorsToState() {
  ensureYearOption(state.year);
  el.cycleMonth.value = String(state.month);
  el.cycleYear.value = String(state.year);
}

// --- Auth UI ---
function setAuthMode(mode) {
  state.authMode = mode;
  const isSignup = mode === "signup";

  el.tabLogin.setAttribute("aria-selected", String(!isSignup));
  el.tabSignup.setAttribute("aria-selected", String(isSignup));

  el.tabLogin.className = !isSignup
    ? "rounded-xl bg-white px-4 py-2 text-sm font-semibold text-indigo-700 shadow-sm transition"
    : "rounded-xl px-4 py-2 text-sm font-medium text-slate-600 transition hover:text-slate-900";

  el.tabSignup.className = isSignup
    ? "rounded-xl bg-white px-4 py-2 text-sm font-semibold text-indigo-700 shadow-sm transition"
    : "rounded-xl px-4 py-2 text-sm font-medium text-slate-600 transition hover:text-slate-900";

  el.authNameGroup.classList.toggle("hidden", !isSignup);
  el.authPasswordHint.classList.toggle("hidden", !isSignup);
  el.authPassword.setAttribute("autocomplete", isSignup ? "new-password" : "current-password");
  el.authSubmitLabel.textContent = isSignup ? "Create Account" : "Log In";
  setBannerMessage(el.authError, "");
}

function setAuthLoading(loading) {
  el.authSubmitBtn.disabled = loading;
  el.authSubmitSpinner.classList.toggle("hidden", !loading);
  el.authSubmitLabel.textContent = loading
    ? state.authMode === "signup"
      ? "Creating Account…"
      : "Logging In…"
    : state.authMode === "signup"
      ? "Create Account"
      : "Log In";
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  setBannerMessage(el.authError, "");

  if (!isFirebaseConfigured) {
    setBannerMessage(
      el.authError,
      "Please paste your Firebase credentials into src/firebase.js before signing in.",
      "error"
    );
    return;
  }

  const email = el.authEmail.value.trim();
  const password = el.authPassword.value;
  const displayName = el.authName.value.trim();

  if (!email) {
    setBannerMessage(el.authError, "Please enter your email address.", "error");
    el.authEmail.focus();
    return;
  }
  if (!password || (state.authMode === "signup" && password.length < 6)) {
    setBannerMessage(
      el.authError,
      state.authMode === "signup"
        ? "Password must be at least 6 characters long."
        : "Please enter your password.",
      "error"
    );
    el.authPassword.focus();
    return;
  }

  setAuthLoading(true);
  try {
    if (state.authMode === "signup") {
      state.justSignedUp = true;
      await signUpWithEmail(email, password, displayName);
    } else {
      state.justSignedUp = false;
      await loginWithEmail(email, password);
    }
    el.authForm.reset();
  } catch (error) {
    state.justSignedUp = false;
    setBannerMessage(el.authError, mapFirebaseError(error), "error");
  } finally {
    setAuthLoading(false);
  }
}

// --- Header & Profile Rendering ---
function renderHeader() {
  const name = (state.profile.displayName || state.user?.displayName || "").trim();
  const email = state.user?.email || "";
  const label = name || email || "User";
  el.headerGreeting.textContent = name ? `${name} · ${email}` : email;
  el.userAvatar.textContent = label.charAt(0).toUpperCase();
}

function openProfileModal() {
  setBannerMessage(el.profileFeedback, "");
  el.profileDisplayName.value = state.profile.displayName || state.user?.displayName || "";
  el.profileBasicSalary.value = formatInputNumber(state.profile.basicSalary);
  el.profileFixedAllowance.value = formatInputNumber(state.profile.fixedAllowance);
  el.profileDefaultDeductions.value = formatInputNumber(state.profile.defaultDeductions);
  el.profileNormalOtRate.value = formatInputNumber(state.profile.normalOtRate);
  el.profileDoubleOtRate.value = formatInputNumber(state.profile.doubleOtRate);

  el.profileModal.classList.remove("hidden");
  el.profileModal.classList.add("flex");
  el.profileDisplayName.focus();
}

function closeProfileModal() {
  el.profileModal.classList.add("hidden");
  el.profileModal.classList.remove("flex");
}

function setProfileSaving(saving) {
  el.saveProfileBtn.disabled = saving;
  el.saveProfileSpinner.classList.toggle("hidden", !saving);
  el.saveProfileLabel.textContent = saving ? "Saving…" : "Save Defaults";
}

async function handleProfileSubmit(event) {
  event.preventDefault();
  if (!state.user) return;

  const updated = {
    displayName: el.profileDisplayName.value.trim(),
    email: state.user.email || "",
    basicSalary: round2(toNonNegativeNumber(el.profileBasicSalary.value)),
    fixedAllowance: round2(toNonNegativeNumber(el.profileFixedAllowance.value)),
    defaultDeductions: round2(toNonNegativeNumber(el.profileDefaultDeductions.value)),
    normalOtRate: round2(toNonNegativeNumber(el.profileNormalOtRate.value)),
    doubleOtRate: round2(toNonNegativeNumber(el.profileDoubleOtRate.value)),
  };

  setProfileSaving(true);
  setBannerMessage(el.profileFeedback, "");

  try {
    await saveUserProfile(state.user.uid, updated);
    state.profile = { ...updated };
    renderHeader();

    // If current cycle is brand-new and untouched, immediately reflect the newly set defaults
    if (state.isNewCycle && !state.isDirty) {
      state.snapshot = snapshotFromProfile(state.profile);
      syncSnapshotInputs();
      renderSummary();
    }

    setBannerMessage(
      el.profileFeedback,
      state.isNewCycle && !state.isDirty
        ? "Profile defaults saved and applied to this new unsaved cycle."
        : "Profile defaults saved. Existing saved cycles keep their original snapshots.",
      "success"
    );
  } catch (error) {
    setBannerMessage(el.profileFeedback, mapFirebaseError(error), "error");
  } finally {
    setProfileSaving(false);
  }
}

// --- Cycle Snapshot & Status ---
function snapshotFromProfile(profile) {
  return {
    basicSalary: round2(toNonNegativeNumber(profile.basicSalary)),
    allowance: round2(toNonNegativeNumber(profile.fixedAllowance)),
    deductions: round2(toNonNegativeNumber(profile.defaultDeductions)),
    normalOtRate: round2(toNonNegativeNumber(profile.normalOtRate)),
    doubleOtRate: round2(toNonNegativeNumber(profile.doubleOtRate)),
  };
}

function syncSnapshotInputs() {
  el.cycleBasicSalary.value = formatInputNumber(state.snapshot.basicSalary);
  el.cycleAllowance.value = formatInputNumber(state.snapshot.allowance);
  el.cycleDeductions.value = formatInputNumber(state.snapshot.deductions);
  el.cycleNormalRate.value = formatInputNumber(state.snapshot.normalOtRate);
  el.cycleDoubleRate.value = formatInputNumber(state.snapshot.doubleOtRate);
}

function updateCycleStatusUI() {
  const pill = el.cycleStatusPill;
  if (state.isLoadingCycle) {
    pill.textContent = "Loading…";
    pill.className =
      "inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600";
    return;
  }

  if (state.isDirty) {
    pill.textContent = "Unsaved changes";
    pill.className =
      "inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800";
  } else if (state.isNewCycle) {
    pill.textContent = "New cycle · using profile defaults";
    pill.className =
      "inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-800";
  } else {
    pill.textContent = "Saved";
    pill.className =
      "inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800";
  }
}

function markDirty() {
  if (!state.isDirty) {
    state.isDirty = true;
    updateCycleStatusUI();
  }
}

function setSaveButtonsLoading(saving) {
  state.isSavingCycle = saving;
  [el.saveCycleBtn, el.saveCycleBtnBottom].forEach((btn) => {
    btn.disabled = saving || state.isLoadingCycle;
    const label = btn.querySelector("[data-save-label]");
    const spinner = btn.querySelector("[data-save-spinner]");
    if (label) label.textContent = saving ? "Saving…" : "Save Cycle";
    if (spinner) spinner.classList.toggle("hidden", !saving);
  });
}

// --- Render Daily OT Table (Safe DOM Construction) ---
function createOtInput(iso, field, value, ariaLabel) {
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "decimal";
  input.placeholder = "0.00";
  input.autocomplete = "off";
  input.setAttribute("aria-label", ariaLabel);
  input.dataset.iso = iso;
  input.dataset.field = field;
  const mins = parseHhMmToMinutes(value);
  input.value = formatMinutesAsHhMmInput(mins);
  input.className =
    "w-full max-w-[112px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm text-slate-900 tabular-nums transition placeholder:text-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

  input.addEventListener("input", handleOtInput);
  input.addEventListener("blur", handleOtBlur);

  return input;
}

function renderOtTable() {
  const fragment = document.createDocumentFragment();

  for (const day of state.cycleDates) {
    const entry = state.entries[day.iso] || { normalOt: 0, doubleOt: 0 };
    const tr = document.createElement("tr");
    tr.dataset.iso = day.iso;

    const baseBg = day.isToday
      ? "bg-indigo-50/70"
      : day.isWeekend
        ? "bg-amber-50/60"
        : "bg-white";
    tr.className = `${baseBg} transition-colors hover:bg-slate-50`;

    // Date Column
    const dateTd = document.createElement("td");
    dateTd.className = "px-4 py-2.5 sm:px-5";

    const dateWrapper = document.createElement("div");
    dateWrapper.className = "flex flex-wrap items-center gap-x-2 gap-y-0.5";

    const dateText = document.createElement("span");
    dateText.className = day.isToday
      ? "font-semibold text-indigo-900"
      : "font-medium text-slate-800";
    dateText.textContent = day.label;

    const weekdayBadge = document.createElement("span");
    weekdayBadge.className = day.isWeekend
      ? "rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800"
      : "text-xs text-slate-400";
    weekdayBadge.textContent = day.weekday;

    dateWrapper.appendChild(dateText);
    dateWrapper.appendChild(weekdayBadge);

    if (day.isToday) {
      const todayBadge = document.createElement("span");
      todayBadge.className =
        "rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white";
      todayBadge.textContent = "Today";
      dateWrapper.appendChild(todayBadge);
    }

    dateTd.appendChild(dateWrapper);

    // Normal OT Column
    const normalTd = document.createElement("td");
    normalTd.className = "px-3 py-2 text-right sm:px-4";
    normalTd.appendChild(
      createOtInput(day.iso, "normalOt", entry.normalOt, `Normal OT (H.MM) for ${day.label}`)
    );

    // Double OT Column
    const doubleTd = document.createElement("td");
    doubleTd.className = "px-3 py-2 text-right sm:px-5";
    doubleTd.appendChild(
      createOtInput(day.iso, "doubleOt", entry.doubleOt, `Double OT (H.MM) for ${day.label}`)
    );

    tr.appendChild(dateTd);
    tr.appendChild(normalTd);
    tr.appendChild(doubleTd);
    fragment.appendChild(tr);
  }

  el.otTableBody.innerHTML = "";
  el.otTableBody.appendChild(fragment);
}

function handleOtInput(event) {
  const input = event.target;
  const iso = input.dataset.iso;
  const field = input.dataset.field;
  if (!iso || (field !== "normalOt" && field !== "doubleOt")) return;

  const raw = input.value.trim();
  const isValidFormat = raw === "" || /^\d*(?:[.:]\d*)?$/.test(raw);
  input.classList.toggle("border-red-400", !isValidFormat);
  input.classList.toggle("border-slate-300", isValidFormat);

  const current = state.entries[iso] || { normalOt: "", doubleOt: "" };
  current[field] = raw;

  const normalMins = parseHhMmToMinutes(current.normalOt);
  const doubleMins = parseHhMmToMinutes(current.doubleOt);
  if (normalMins === 0 && doubleMins === 0 && !current.normalOt && !current.doubleOt) {
    delete state.entries[iso];
  } else {
    state.entries[iso] = current;
  }

  markDirty();
  renderSummary();
}

function handleOtBlur(event) {
  const input = event.target;
  const iso = input.dataset.iso;
  const field = input.dataset.field;
  if (!iso || (field !== "normalOt" && field !== "doubleOt")) return;

  input.classList.remove("border-red-400");
  input.classList.add("border-slate-300");

  const mins = parseHhMmToMinutes(input.value);
  const normalized = formatMinutesAsHhMmInput(mins);
  input.value = normalized;

  const current = state.entries[iso] || { normalOt: "", doubleOt: "" };
  current[field] = normalized;

  const normalMins = parseHhMmToMinutes(current.normalOt);
  const doubleMins = parseHhMmToMinutes(current.doubleOt);
  if (normalMins === 0 && doubleMins === 0) {
    delete state.entries[iso];
  } else {
    state.entries[iso] = {
      normalOt: formatMinutesAsHhMmInput(normalMins),
      doubleOt: formatMinutesAsHhMmInput(doubleMins),
    };
  }

  renderSummary();
}

function handleSnapshotInput() {
  state.snapshot = {
    basicSalary: toNonNegativeNumber(el.cycleBasicSalary.value),
    allowance: toNonNegativeNumber(el.cycleAllowance.value),
    deductions: toNonNegativeNumber(el.cycleDeductions.value),
    normalOtRate: toNonNegativeNumber(el.cycleNormalRate.value),
    doubleOtRate: toNonNegativeNumber(el.cycleDoubleRate.value),
  };
  markDirty();
  renderSummary();
}

// --- Live Summary Calculation & Rendering ---
function renderSummary() {
  const summary = calculateCycleSummary({
    entries: state.entries,
    ...state.snapshot,
  });

  // Table totals (HH:MM base-60)
  el.tableTotalNormal.textContent = formatMinutesAsHhMm(summary.totalNormalOtMinutes);
  el.tableTotalDouble.textContent = formatMinutesAsHhMm(summary.totalDoubleOtMinutes);
  el.loggedDaysBadge.textContent =
    summary.loggedDays === 1 ? "1 day logged" : `${summary.loggedDays} days logged`;

  // Hero predicted salary
  el.summaryPredictedSalary.textContent = formatCurrency(summary.predictedSalary);
  el.formulaBasic.textContent = formatCurrency(summary.basicSalary);
  el.formulaAllowance.textContent = formatCurrency(summary.allowance);
  el.formulaOt.textContent = formatCurrency(summary.totalOtAmount);
  el.formulaDeductions.textContent = formatCurrency(summary.deductions);

  // OT Breakdown
  el.summaryNormalHrs.textContent = formatMinutesAsHhMm(summary.totalNormalOtMinutes);
  el.summaryNormalRate.textContent = formatCurrency(summary.normalOtRate);
  el.summaryNormalAmount.textContent = formatCurrency(summary.normalOtAmount);

  el.summaryDoubleHrs.textContent = formatMinutesAsHhMm(summary.totalDoubleOtMinutes);
  el.summaryDoubleRate.textContent = formatCurrency(summary.doubleOtRate);
  el.summaryDoubleAmount.textContent = formatCurrency(summary.doubleOtAmount);

  el.summaryTotalOt.textContent = formatCurrency(summary.totalOtAmount);

  return summary;
}

// --- Cycle Loading & Saving ---
async function loadCycle(year, month) {
  if (!state.user) return;

  const token = ++state.cycleLoadToken;
  state.year = year;
  state.month = month;
  state.cycleId = getCycleId(year, month);
  state.cycleDates = getCycleDates(year, month);
  state.isLoadingCycle = true;
  state.isDirty = false;

  syncCycleSelectorsToState();
  el.cycleRangeBadge.textContent = `${formatCycleRange(year, month)} · ${state.cycleDates.length} days`;
  el.gridSubtitle.textContent = `${formatCycleTitle(year, month)} (${state.cycleId}) — H.MM format (e.g., 1.30 = 1h 30m, 0.20 = 20m).`;
  updateCycleStatusUI();
  setBannerMessage(el.saveFeedback, "");

  el.gridLoading.classList.remove("hidden");
  el.gridLoading.classList.add("flex");
  el.gridTableWrapper.classList.add("hidden");
  setSaveButtonsLoading(false);

  try {
    const saved = await getCycleData(state.user.uid, state.cycleId);
    if (token !== state.cycleLoadToken) return; // Stale request from rapid switching

    if (saved) {
      state.isNewCycle = false;
      const snap = saved.snapshot || {};
      state.snapshot = {
        basicSalary: round2(toNonNegativeNumber(snap.basicSalary)),
        allowance: round2(toNonNegativeNumber(snap.allowance)),
        deductions: round2(toNonNegativeNumber(snap.deductions)),
        normalOtRate: round2(toNonNegativeNumber(snap.normalOtRate)),
        doubleOtRate: round2(toNonNegativeNumber(snap.doubleOtRate)),
      };

      const validIsoSet = new Set(state.cycleDates.map((d) => d.iso));
      const loadedEntries = {};
      if (saved.entries && typeof saved.entries === "object") {
        for (const [iso, raw] of Object.entries(saved.entries)) {
          if (!validIsoSet.has(iso) || !raw) continue;
          const normalMins =
            typeof raw.normalOtMinutes === "number" && Number.isFinite(raw.normalOtMinutes)
              ? Math.max(0, Math.round(raw.normalOtMinutes))
              : parseHhMmToMinutes(raw.normalOt);
          const doubleMins =
            typeof raw.doubleOtMinutes === "number" && Number.isFinite(raw.doubleOtMinutes)
              ? Math.max(0, Math.round(raw.doubleOtMinutes))
              : parseHhMmToMinutes(raw.doubleOt);
          if (normalMins > 0 || doubleMins > 0) {
            loadedEntries[iso] = {
              normalOt: formatMinutesAsHhMmInput(normalMins),
              doubleOt: formatMinutesAsHhMmInput(doubleMins),
            };
          }
        }
      }
      state.entries = loadedEntries;
    } else {
      state.isNewCycle = true;
      state.snapshot = snapshotFromProfile(state.profile);
      state.entries = {};
    }

    syncSnapshotInputs();
    renderOtTable();
    renderSummary();
  } catch (error) {
    if (token !== state.cycleLoadToken) return;
    showSaveFeedback(`Failed to load cycle: ${mapFirebaseError(error)}`, "error");
    state.isNewCycle = true;
    state.snapshot = snapshotFromProfile(state.profile);
    state.entries = {};
    syncSnapshotInputs();
    renderOtTable();
    renderSummary();
  } finally {
    if (token !== state.cycleLoadToken) return;
    state.isLoadingCycle = false;
    el.gridLoading.classList.add("hidden");
    el.gridLoading.classList.remove("flex");
    el.gridTableWrapper.classList.remove("hidden");
    updateCycleStatusUI();
    setSaveButtonsLoading(false);
  }
}

async function requestCycleChange(targetYear, targetMonth) {
  if (targetYear === state.year && targetMonth === state.month) return;

  if (state.isDirty) {
    const proceed = await openConfirm({
      title: "Discard unsaved changes?",
      message: `You have unsaved changes in ${formatCycleTitle(state.year, state.month)}. Switch cycles without saving?`,
      confirmLabel: "Discard & Switch",
      destructive: true,
    });
    if (!proceed) {
      syncCycleSelectorsToState();
      return;
    }
  }

  await loadCycle(targetYear, targetMonth);
}

async function handleSaveCycle() {
  if (!state.user || state.isSavingCycle || state.isLoadingCycle) return;

  const validIsos = state.cycleDates.map((d) => d.iso);
  const cleanedEntries = sanitizeEntriesForStorage(state.entries, validIsos);
  const summary = calculateCycleSummary({
    entries: cleanedEntries,
    ...state.snapshot,
  });

  const payload = {
    cycleId: state.cycleId,
    year: state.year,
    month: state.month,
    startDate: state.cycleDates[0]?.iso || "",
    endDate: state.cycleDates[state.cycleDates.length - 1]?.iso || "",
    snapshot: {
      basicSalary: summary.basicSalary,
      allowance: summary.allowance,
      deductions: summary.deductions,
      normalOtRate: summary.normalOtRate,
      doubleOtRate: summary.doubleOtRate,
    },
    entries: cleanedEntries,
    totals: {
      totalNormalOtMinutes: summary.totalNormalOtMinutes,
      totalDoubleOtMinutes: summary.totalDoubleOtMinutes,
      totalNormalOtHhMm: summary.totalNormalOtDisplay,
      totalDoubleOtHhMm: summary.totalDoubleOtDisplay,
      totalNormalOtHours: summary.totalNormalOtHours,
      normalOtAmount: summary.normalOtAmount,
      totalDoubleOtHours: summary.totalDoubleOtHours,
      doubleOtAmount: summary.doubleOtAmount,
      totalOtAmount: summary.totalOtAmount,
      predictedSalary: summary.predictedSalary,
    },
  };

  setSaveButtonsLoading(true);
  showSaveFeedback("Saving cycle to Cloud Firestore…", "info");

  try {
    await saveCycleData(state.user.uid, state.cycleId, payload);
    state.entries = cleanedEntries;
    state.snapshot = { ...payload.snapshot };
    state.isNewCycle = false;
    state.isDirty = false;
    syncSnapshotInputs();
    renderOtTable();
    renderSummary();
    updateCycleStatusUI();
    showSaveFeedback(
      `Cycle ${formatCycleTitle(state.year, state.month)} (${state.cycleId}) saved at ${formatTimestamp()}.`,
      "success",
      6000
    );
  } catch (error) {
    showSaveFeedback(`Could not save cycle: ${mapFirebaseError(error)}`, "error");
  } finally {
    setSaveButtonsLoading(false);
  }
}

async function handleApplyProfileDefaults() {
  const proceed = await openConfirm({
    title: "Apply profile defaults?",
    message:
      "This will replace Basic Salary, Allowance, Deductions, and OT Rates for this cycle with your current Profile defaults. Changes take effect once you save this cycle.",
    confirmLabel: "Apply Defaults",
  });
  if (!proceed) return;

  state.snapshot = snapshotFromProfile(state.profile);
  syncSnapshotInputs();
  markDirty();
  renderSummary();
  showSaveFeedback("Profile defaults applied to this cycle. Remember to click Save Cycle.", "warning");
}

async function handleSignOut() {
  if (state.isDirty) {
    const proceed = await openConfirm({
      title: "Unsaved changes",
      message: "You have unsaved changes in the current cycle. Sign out without saving?",
      confirmLabel: "Sign Out",
      destructive: true,
    });
    if (!proceed) return;
  }

  try {
    await logoutUser();
  } catch (error) {
    showSaveFeedback(`Sign out failed: ${mapFirebaseError(error)}`, "error");
  }
}

// --- Event Wiring ---
function bindEvents() {
  // Auth tabs & form
  el.tabLogin.addEventListener("click", () => setAuthMode("login"));
  el.tabSignup.addEventListener("click", () => setAuthMode("signup"));
  el.authForm.addEventListener("submit", handleAuthSubmit);

  el.togglePasswordBtn.addEventListener("click", () => {
    const isPassword = el.authPassword.type === "password";
    el.authPassword.type = isPassword ? "text" : "password";
    el.togglePasswordBtn.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
  });

  // Header actions
  el.openProfileBtn.addEventListener("click", openProfileModal);
  el.signoutBtn.addEventListener("click", handleSignOut);

  // Cycle selector controls
  el.prevCycleBtn.addEventListener("click", () => {
    const prev = getPreviousMonth(state.year, state.month);
    requestCycleChange(prev.year, prev.month);
  });
  el.nextCycleBtn.addEventListener("click", () => {
    const next = getNextMonth(state.year, state.month);
    requestCycleChange(next.year, next.month);
  });
  el.cycleMonth.addEventListener("change", () => {
    requestCycleChange(Number(el.cycleYear.value), Number(el.cycleMonth.value));
  });
  el.cycleYear.addEventListener("change", () => {
    requestCycleChange(Number(el.cycleYear.value), Number(el.cycleMonth.value));
  });

  // Save Cycle buttons
  el.saveCycleBtn.addEventListener("click", handleSaveCycle);
  el.saveCycleBtnBottom.addEventListener("click", handleSaveCycle);

  // Cycle compensation snapshot inputs
  [
    el.cycleBasicSalary,
    el.cycleAllowance,
    el.cycleDeductions,
    el.cycleNormalRate,
    el.cycleDoubleRate,
  ].forEach((input) => {
    input.addEventListener("input", handleSnapshotInput);
    input.addEventListener(
      "wheel",
      (e) => {
        if (document.activeElement === input) {
          e.preventDefault();
        }
      },
      { passive: false }
    );
  });

  el.applyDefaultsBtn.addEventListener("click", handleApplyProfileDefaults);

  // Profile modal
  el.closeProfileBtn.addEventListener("click", closeProfileModal);
  el.cancelProfileBtn.addEventListener("click", closeProfileModal);
  el.profileModal.addEventListener("click", (event) => {
    if (event.target === el.profileModal) closeProfileModal();
  });
  el.profileForm.addEventListener("submit", handleProfileSubmit);

  // Confirm modal
  el.confirmCancelBtn.addEventListener("click", () => closeConfirm(false));
  el.confirmOkBtn.addEventListener("click", () => closeConfirm(true));
  el.confirmModal.addEventListener("click", (event) => {
    if (event.target === el.confirmModal) closeConfirm(false);
  });

  // Keyboard shortcuts & Escape close
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!el.confirmModal.classList.contains("hidden")) {
        closeConfirm(false);
      } else if (!el.profileModal.classList.contains("hidden")) {
        closeProfileModal();
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      const appVisible = !el.appView.classList.contains("hidden");
      const modalOpen =
        !el.profileModal.classList.contains("hidden") ||
        !el.confirmModal.classList.contains("hidden");
      if (appVisible && !modalOpen) {
        event.preventDefault();
        handleSaveCycle();
      }
    }
  });

  // Warn before closing tab with unsaved changes
  window.addEventListener("beforeunload", (event) => {
    if (state.isDirty && state.user) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
}

// --- Bootstrap ---
async function handleSignedIn(user) {
  state.user = user;
  showView("loading");

  try {
    state.profile = await getUserProfile(user.uid);
  } catch (error) {
    state.profile = { ...DEFAULT_PROFILE, displayName: user.displayName || "" };
    showSaveFeedback(`Could not load profile defaults: ${mapFirebaseError(error)}`, "warning");
  }

  renderHeader();
  populateCycleSelectors();
  showView("app");

  await loadCycle(state.year, state.month);

  if (state.justSignedUp) {
    state.justSignedUp = false;
    openProfileModal();
    setBannerMessage(
      el.profileFeedback,
      "Welcome! Set your default salary and OT rates below to pre-fill new payroll cycles.",
      "info"
    );
  }
}

function handleSignedOut() {
  state.user = null;
  state.profile = { ...DEFAULT_PROFILE };
  state.isDirty = false;
  state.entries = {};
  state.justSignedUp = false;
  closeProfileModal();
  closeConfirm(false);
  setBannerMessage(el.saveFeedback, "");
  showView("auth");
}

function init() {
  el.configBanner.classList.toggle("hidden", isFirebaseConfigured);
  populateCycleSelectors();
  bindEvents();

  observeAuthState((user) => {
    if (user) {
      handleSignedIn(user);
    } else {
      handleSignedOut();
    }
  });
}

init();
