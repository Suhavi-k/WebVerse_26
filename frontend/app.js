const AUTH_STORAGE_KEY = "carebridge_current_user";

const ROLE_LABELS = {
  user: "User / Patient",
  doctor: "Doctor",
  volunteer: "Volunteer",
};

const DEMO_ACCOUNTS = {
  user: { email: "rohan.user@example.com", password: "pass123", role: "user" },
  doctor: { email: "girish.doc@example.com", password: "pass123", role: "doctor" },
  volunteer: { email: "suhavi.vol@example.com", password: "pass123", role: "volunteer" },
};

const POST_BOOKING_CARE = {
  Cardiology: {
    leadMinutes: 15,
    essentials: [
      "Government photo ID & appointment reference",
      "Recent ECG, BP log, or lipid/lab reports",
      "List of current medications & dosages",
    ],
    waitingTips: [
      "Arrive 15 minutes early to complete registration/vitals before your slot",
      "Avoid caffeine or brisk walking right before arrival",
      "Bring a companion if you feel dizzy, tired, or need assistance",
    ],
  },
  Pediatrics: {
    leadMinutes: 10,
    essentials: [
      "Child's vaccination card & growth/health records",
      "Parent/guardian ID & prior prescription notes",
      "Comfort item, water/snack (if allowed), and spare change of clothes",
    ],
    waitingTips: [
      "Check in at reception right away so your child's place is logged early",
      "Keep a small quiet toy or book handy to ease waiting discomfort",
      "Note recent temperature checks or symptom start times beforehand",
    ],
  },
  Orthopedics: {
    leadMinutes: 15,
    essentials: [
      "Recent X-rays, scan reports, and past prescriptions",
      "Government ID & appointment reference",
      "Loose, easy-to-move clothing and easy-slip footwear",
    ],
    waitingTips: [
      "Arrive 15 minutes early in case mobility help or seating near the room is needed",
      "Avoid straining the affected joint while waiting; ask staff for support if needed",
      "Bring any brace, splint, or walking aid you currently use",
    ],
  },
  "General Medicine": {
    leadMinutes: 10,
    essentials: [
      "Government photo ID & appointment reference",
      "Past prescriptions, allergy details, and recent lab summaries",
      "Short notes on your visit purpose or questions for check-in",
    ],
    waitingTips: [
      "Arrive 10 minutes early to confirm token order and avoid queue delays",
      "Carry water and take routine daily medicines on schedule",
      "Keep reports in one folder so reception can log them quickly",
    ],
  },
};

const state = {
  currentUser: JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || "null"),
  activeTab: "services",
  volFilter: "All",
  expandedCare: {},
  data: {
    providers: [],
    all_providers: [],
    appointments: [],
    assistance_providers: [],
    medical_requests: [],
    volunteer_tasks: [],
  },
};

let activeRescheduleApptId = null;

// --- DOM Elements ---
const authStatusText = document.getElementById("authStatusText");
const openLoginBtn = document.getElementById("openLoginBtn");
const logoutBtn = document.getElementById("logoutBtn");
const loginModal = document.getElementById("loginModal");
const closeLoginBtn = document.getElementById("closeLoginBtn");
const loginForm = document.getElementById("loginForm");
const loginEmailInput = document.getElementById("loginEmail");
const loginPasswordInput = document.getElementById("loginPassword");
const loginRoleSelect = document.getElementById("loginRole");
const loginErrorEl = document.getElementById("loginError");
const feedbackBanner = document.getElementById("feedbackBanner");

function currentRole() {
  return state.currentUser?.role || "guest";
}

function authHeaders(extra = {}) {
  const headers = { ...extra };
  if (state.currentUser?.role) {
    headers["X-User-Role"] = state.currentUser.role;
  }
  return headers;
}

function showFeedback(msg) {
  feedbackBanner.textContent = msg;
  feedbackBanner.classList.remove("hidden");
  clearTimeout(showFeedback._timer);
  showFeedback._timer = setTimeout(() => {
    feedbackBanner.classList.add("hidden");
  }, 4500);
}

function badgeClass(status) {
  const s = (status || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `badge badge-${s}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// --- Post-Booking Care & Arrival Guidance ---
function getArrivalTimeLabel(slotStr, leadMinutes) {
  if (!slotStr) return `${leadMinutes} mins before slot`;
  const match = slotStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return `${leadMinutes} mins before "${slotStr}"`;

  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const mer = match[3].toUpperCase();

  if (mer === "PM" && hours !== 12) hours += 12;
  if (mer === "AM" && hours === 12) hours = 0;

  let totalMins = hours * 60 + mins - leadMinutes;
  if (totalMins < 0) totalMins += 24 * 60;

  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const outMer = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;

  return `${h12}:${String(m).padStart(2, "0")} ${outMer} (${leadMinutes} mins before ${slotStr})`;
}

function buildCarePlan(appt) {
  const matchedProv = (state.data.all_providers || []).find(
    (p) => Number(p.id) === Number(appt.provider_id)
  );
  const spec = appt.specialization || matchedProv?.specialization || "General Medicine";
  const config = POST_BOOKING_CARE[spec] || POST_BOOKING_CARE["General Medicine"];

  return {
    arrivalLabel: getArrivalTimeLabel(appt.slot, config.leadMinutes),
    essentials: config.essentials,
    waitingTips: config.waitingTips,
  };
}

function renderCarePlanHtml(care, compact = false) {
  return `
    <div class="care-box ${compact ? "care-box-compact" : ""}">
      <div class="care-box-head">
        <strong>Post-Booking Care &amp; Arrival Guide</strong>
        <span class="arrival-pill">Arrive by: ${escapeHtml(care.arrivalLabel)}</span>
      </div>
      <div class="care-grid">
        <div>
          <p class="care-title">Necessities to Bring</p>
          <ul class="care-list">
            ${care.essentials.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
          </ul>
        </div>
        <div>
          <p class="care-title">Waiting-Time &amp; Comfort Tips</p>
          <ul class="care-list">
            ${care.waitingTips.map((tip) => `<li>${escapeHtml(tip)}</li>`).join("")}
          </ul>
        </div>
      </div>
    </div>
  `;
}

// --- Tab & Filter Helpers ---
function setActiveTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${tab}`);
  });
}

function setVolFilter(filterName) {
  state.volFilter = filterName;
  document
    .querySelectorAll("[data-vol-filter]")
    .forEach((b) => b.classList.toggle("active", b.dataset.volFilter === filterName));
  renderVolunteerTasks();
}

function applyRoleDashboardDefaults(role) {
  if (role === "doctor") {
    setActiveTab("services");
  } else if (role === "volunteer") {
    setActiveTab("community");
    setVolFilter("Active");
  } else {
    setVolFilter("All");
  }
}

// --- Auth & Role Views ---
function setCurrentUser(user, { applyDefaults = false } = {}) {
  state.currentUser = user;
  if (user) {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }
  if (applyDefaults) {
    applyRoleDashboardDefaults(currentRole());
  }
  renderStats();
  applyAuthAndRoleUI();
}

function applyAuthAndRoleUI() {
  const role = currentRole();

  if (state.currentUser) {
    const label = ROLE_LABELS[role] || role;
    authStatusText.textContent = `${state.currentUser.name} · ${label}`;
    openLoginBtn.classList.add("hidden");
    logoutBtn.classList.remove("hidden");
  } else {
    authStatusText.textContent = "Browsing as Guest";
    openLoginBtn.classList.remove("hidden");
    logoutBtn.classList.add("hidden");
  }

  const showUserForms = role === "user";
  document.querySelectorAll(".user-only-block").forEach((block) => {
    block.classList.toggle("hidden", !showUserForms);
  });

  if (role === "doctor") {
    document.getElementById("apptRoleHint").textContent =
      "Doctor workspace: confirm pending requests, check in patients, or update availability.";
    document.getElementById("medRoleHint").textContent =
      "Doctor workspace: coordinate urgent blood and medical requests.";
    document.getElementById("volRoleHint").textContent =
      "Doctor workspace: view community follow-up and transport support.";
  } else if (role === "volunteer") {
    document.getElementById("apptRoleHint").textContent =
      "Volunteer workspace: check scheduled clinic appointments and arrival windows.";
    document.getElementById("medRoleHint").textContent =
      "Volunteer workspace: match or fulfill open blood and medical requests.";
    document.getElementById("volRoleHint").textContent =
      "Volunteer workspace: accept pending tasks, post progress, and complete requests.";
  } else if (role === "user") {
    document.getElementById("apptRoleHint").textContent =
      "User view: book a slot to see your arrival time, checklist, and waiting tips.";
    document.getElementById("medRoleHint").textContent =
      "User view: submit blood/medicine requests and track matching progress.";
    document.getElementById("volRoleHint").textContent =
      "User view: post community help requests and track volunteer assignment.";
  } else {
    document.getElementById("apptRoleHint").textContent =
      "Guest view: log in as a User to book appointments, or as a Doctor to manage statuses.";
    document.getElementById("medRoleHint").textContent =
      "Guest view: log in as a User to post requests, or as a Doctor/Volunteer to update status.";
    document.getElementById("volRoleHint").textContent =
      "Guest view: log in as a User to post help requests, or as a Volunteer to manage tasks.";
  }

  renderDoctorAvailabilityAndDisruptions();
  renderAppointments();
  renderMedicalRequests();
  renderVolunteerTasks();
}

openLoginBtn.addEventListener("click", () => {
  loginErrorEl.classList.add("hidden");
  loginModal.classList.remove("hidden");
  loginEmailInput.focus();
});

closeLoginBtn.addEventListener("click", () => {
  loginModal.classList.add("hidden");
});

loginModal.addEventListener("click", (e) => {
  if (e.target === loginModal) {
    loginModal.classList.add("hidden");
  }
});

logoutBtn.addEventListener("click", () => {
  activeRescheduleApptId = null;
  setCurrentUser(null, { applyDefaults: true });
  showFeedback("Signed out. You are now browsing as Guest.");
});

document.querySelectorAll("[data-demo]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const preset = DEMO_ACCOUNTS[btn.dataset.demo];
    if (!preset) return;
    loginEmailInput.value = preset.email;
    loginPasswordInput.value = preset.password;
    loginRoleSelect.value = preset.role;
  });
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginErrorEl.classList.add("hidden");

  const payload = {
    email: loginEmailInput.value.trim(),
    password: loginPasswordInput.value,
    role: loginRoleSelect.value || null,
  };

  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Unable to sign in.");
    }

    setCurrentUser(data.user, { applyDefaults: true });
    loginModal.classList.add("hidden");
    loginForm.reset();
    showFeedback(`Signed in as ${data.user.name} (${ROLE_LABELS[data.user.role] || data.user.role}).`);
  } catch (err) {
    loginErrorEl.textContent = err.message;
    loginErrorEl.classList.remove("hidden");
  }
});

// --- Tab Navigation ---
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    setActiveTab(btn.dataset.tab);
  });
});

// --- Fetch Shared Backend State ---
async function loadState() {
  const params = new URLSearchParams({
    search: document.getElementById("providerSearch").value.trim(),
    specialization: document.getElementById("specializationFilter").value,
    location: document.getElementById("locationFilter").value,
    blood_group: document.getElementById("donorBloodFilter").value,
    donor_location: document.getElementById("donorLocationFilter").value,
  });

  const res = await fetch(`/api/state?${params.toString()}`);
  state.data = await res.json();

  renderStats();
  renderProviders();
  populateBookingDropdowns();
  renderAssistanceProviders();
  applyAuthAndRoleUI();
}

function renderStats() {
  const role = currentRole();
  const appts = state.data.appointments || [];
  const medReqs = state.data.medical_requests || [];
  const volTasks = state.data.volunteer_tasks || [];

  const activeAppts = appts.filter(
    (a) => a.status !== "Cancelled" && a.status !== "Disrupted — Doctor Unavailable"
  ).length;
  const disruptedAppts = appts.filter(
    (a) => a.status === "Disrupted — Doctor Unavailable"
  ).length;
  const openMed = medReqs.filter((r) => r.status === "Open" || r.status === "Matching").length;
  const urgentMed = medReqs.filter(
    (r) => r.urgency === "Urgent" && r.status !== "Fulfilled" && r.status !== "Closed"
  ).length;
  const pendingVol = volTasks.filter((t) => t.status === "Pending").length;
  const inProgVol = volTasks.filter((t) => t.status === "In Progress").length;
  const activeVol = volTasks.filter((t) => t.status !== "Completed").length;
  const doneVol = volTasks.filter((t) => t.status === "Completed").length;

  if (role === "doctor") {
    document.getElementById("statLabel1").textContent = "Active Clinic Appointments";
    document.getElementById("statVal1").textContent = activeAppts;
    document.getElementById("statLabel2").textContent = "Affected / Disrupted Bookings";
    document.getElementById("statVal2").textContent = disruptedAppts;
    document.getElementById("statLabel3").textContent = "Urgent Medical Requests";
    document.getElementById("statVal3").textContent = urgentMed;
    document.getElementById("statLabel4").textContent = "Open Blood & Medical Aid";
    document.getElementById("statVal4").textContent = openMed;
  } else if (role === "volunteer") {
    document.getElementById("statLabel1").textContent = "Pending Volunteer Tasks";
    document.getElementById("statVal1").textContent = pendingVol;
    document.getElementById("statLabel2").textContent = "Tasks In Progress";
    document.getElementById("statVal2").textContent = inProgVol;
    document.getElementById("statLabel3").textContent = "Open Blood & Medical Aid";
    document.getElementById("statVal3").textContent = openMed;
    document.getElementById("statLabel4").textContent = "Completed Support";
    document.getElementById("statVal4").textContent = doneVol;
  } else {
    document.getElementById("statLabel1").textContent = "Scheduled Appointments";
    document.getElementById("statVal1").textContent = activeAppts;
    document.getElementById("statLabel2").textContent = "Disrupted Appointments";
    document.getElementById("statVal2").textContent = disruptedAppts;
    document.getElementById("statLabel3").textContent = "Active Volunteer Tasks";
    document.getElementById("statVal3").textContent = activeVol;
    document.getElementById("statLabel4").textContent = "Completed Support";
    document.getElementById("statVal4").textContent = doneVol;
  }
}

// --- Doctor Availability & Phase 2 Disruption Rescheduling ---
function getActiveDoctorProvider() {
  if (currentRole() !== "doctor") return null;
  if (state.currentUser?.provider_id) {
    return (
      state.data.all_providers.find(
        (p) => Number(p.id) === Number(state.currentUser.provider_id)
      ) || state.data.all_providers[0] || null
    );
  }
  return state.data.all_providers[0] || null;
}

function renderDoctorAvailabilityAndDisruptions() {
  const role = currentRole();
  const docBar = document.getElementById("doctorAvailabilityBar");
  const docText = document.getElementById("doctorAvailStatusText");
  const disruptionBanner = document.getElementById("disruptionBanner");
  const reschedulePanel = document.getElementById("reschedulePanel");

  const doc = getActiveDoctorProvider();
  if (role === "doctor" && doc) {
    docBar.classList.remove("hidden");
    docText.textContent = `${doc.name} (${doc.facility}) — ${
      doc.is_available === false ? "UNAVAILABLE (new bookings paused)" : "Available for slots"
    }`;
  } else {
    docBar.classList.add("hidden");
  }

  const disrupted = state.data.appointments.filter(
    (a) => a.status === "Disrupted — Doctor Unavailable"
  );

  if (disrupted.length) {
    disruptionBanner.classList.remove("hidden");
    disruptionBanner.textContent = `Alert: ${disrupted.length} appointment(s) marked "Disrupted — Doctor Unavailable". Select another available doctor or slot to reschedule.`;
  } else {
    disruptionBanner.classList.add("hidden");
  }

  if (role === "user" && disrupted.length) {
    const target =
      disrupted.find((a) => Number(a.id) === Number(activeRescheduleApptId)) || disrupted[0];
    activeRescheduleApptId = target.id;
    reschedulePanel.classList.remove("hidden");
    document.getElementById("rescheduleTargetInfo").textContent =
      `Rescheduling #${target.id} (${target.patient_name}, previously ${target.slot}) — old active booking will be closed.`;

    const availableProvs = state.data.all_providers.filter(
      (p) => p.is_available !== false && p.slots.length > 0
    );
    const provSel = document.getElementById("rescheduleProviderSelect");
    provSel.innerHTML = availableProvs.length
      ? availableProvs
          .map(
            (p) =>
              `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.slots.length)} slots)</option>`
          )
          .join("")
      : `<option value="">No available doctors with open slots</option>`;

    syncRescheduleSlots();
  } else {
    reschedulePanel.classList.add("hidden");
  }
}

function syncRescheduleSlots() {
  const provId = Number(document.getElementById("rescheduleProviderSelect").value);
  const slotSel = document.getElementById("rescheduleSlotSelect");
  const prov = state.data.all_providers.find((p) => p.id === provId);
  const slots = prov ? prov.slots : [];
  slotSel.innerHTML = slots.length
    ? slots.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")
    : `<option value="">No slots available</option>`;
}

document.getElementById("rescheduleProviderSelect").addEventListener("change", syncRescheduleSlots);

document.getElementById("confirmRescheduleBtn").addEventListener("click", async () => {
  const providerId = Number(document.getElementById("rescheduleProviderSelect").value);
  const slot = document.getElementById("rescheduleSlotSelect").value;
  if (!activeRescheduleApptId || !providerId || !slot) {
    showFeedback("Select an available doctor and slot first.");
    return;
  }

  const res = await fetch(`/api/appointments/${activeRescheduleApptId}/reschedule`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ provider_id: providerId, slot }),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not reschedule appointment.");
    return;
  }

  activeRescheduleApptId = null;
  showFeedback(
    `Rescheduled to ${data.appointment.provider_name} at ${data.appointment.slot} (Pending confirmation).`
  );
  await loadState();
});

async function setDoctorAvailability(isAvailable) {
  const doc = getActiveDoctorProvider();
  if (!doc) {
    showFeedback("Sign in as a Doctor to change availability.");
    return;
  }
  const res = await fetch(`/api/providers/${doc.id}/availability`, {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ is_available: isAvailable }),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not update availability.");
    return;
  }
  if (!isAvailable) {
    showFeedback(
      `${doc.name} marked Unavailable. ${data.affected_appointments} appointment(s) marked Disrupted.`
    );
  } else {
    showFeedback(`${doc.name} is now marked Available.`);
  }
  await loadState();
}

document.getElementById("markDocAvailableBtn").addEventListener("click", () => setDoctorAvailability(true));
document.getElementById("markDocUnavailableBtn").addEventListener("click", () => setDoctorAvailability(false));

window.startReschedule = function (apptId) {
  activeRescheduleApptId = apptId;
  renderDoctorAvailabilityAndDisruptions();
  document.getElementById("reschedulePanel").scrollIntoView({ behavior: "smooth" });
};

// --- 1. Healthcare Services & Appointments ---
function renderProviders() {
  const container = document.getElementById("providersList");
  const list = state.data.providers || [];

  if (!list.length) {
    container.innerHTML = `<p class="muted">No matching doctors or clinics found.</p>`;
    return;
  }

  container.innerHTML = list
    .map((p) => {
      const unavailable = p.is_available === false;
      return `
      <div class="item-card">
        <div class="item-top">
          <div>
            <p class="item-title">${escapeHtml(p.name)} — ${escapeHtml(p.specialization)}</p>
            <p class="item-meta">${escapeHtml(p.facility)} · ${escapeHtml(p.location)}</p>
          </div>
          ${
            unavailable
              ? `<span class="badge badge-urgent">Doctor Unavailable</span>`
              : `<span class="badge badge-confirmed">${p.slots.length} slots open</span>`
          }
        </div>
        <div class="slots-row">
          ${
            unavailable
              ? `<span class="item-meta">Temporarily unavailable for new bookings</span>`
              : p.slots.length
              ? p.slots
                  .map(
                    (slot) =>
                      `<button type="button" class="slot-chip" onclick="selectSlot(${p.id}, '${escapeHtml(slot)}')">${escapeHtml(slot)}</button>`
                  )
                  .join("")
              : `<span class="item-meta">All slots booked</span>`
          }
        </div>
      </div>
    `;
    })
    .join("");
}

function populateBookingDropdowns() {
  const provSelect = document.getElementById("bookingProvider");
  const prevProvId = provSelect.value;
  const availableProvs = state.data.all_providers.filter((p) => p.is_available !== false);

  provSelect.innerHTML = availableProvs.length
    ? availableProvs
        .map(
          (p) =>
            `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.facility)})</option>`
        )
        .join("")
    : `<option value="">No doctors currently available</option>`;

  if (prevProvId && availableProvs.some((p) => String(p.id) === String(prevProvId))) {
    provSelect.value = prevProvId;
  }
  syncSlotsForSelectedProvider();
}

function syncSlotsForSelectedProvider() {
  const provId = Number(document.getElementById("bookingProvider").value);
  const slotSelect = document.getElementById("bookingSlot");
  const prov = (state.data.all_providers || []).find((p) => p.id === provId);
  const slots = prov && prov.is_available !== false ? prov.slots : [];

  if (!slots.length) {
    slotSelect.innerHTML = `<option value="">No slots available</option>`;
  } else {
    slotSelect.innerHTML = slots
      .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
      .join("");
  }
}

window.selectSlot = function (providerId, slot) {
  if (currentRole() !== "user") {
    showFeedback("Please sign in as a User / Patient to book an appointment slot.");
    return;
  }
  document.getElementById("bookingProvider").value = String(providerId);
  syncSlotsForSelectedProvider();
  document.getElementById("bookingSlot").value = slot;
  document.getElementById("patientName").focus();
  showFeedback(`Selected ${slot} slot—enter patient name and confirm booking.`);
};

window.toggleCarePlan = function (apptId) {
  state.expandedCare[apptId] = !state.expandedCare[apptId];
  renderAppointments();
};

document.getElementById("bookingProvider").addEventListener("change", syncSlotsForSelectedProvider);

document.getElementById("bookingForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (currentRole() !== "user") {
    showFeedback("Only signed-in Users / Patients can book appointments.");
    return;
  }

  const payload = {
    provider_id: Number(document.getElementById("bookingProvider").value),
    patient_name: document.getElementById("patientName").value.trim(),
    slot: document.getElementById("bookingSlot").value,
    reason: document.getElementById("bookingReason").value.trim(),
  };

  if (!payload.slot) {
    showFeedback("Please choose an available time slot.");
    return;
  }

  const res = await fetch("/api/appointments", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not create appointment.");
    return;
  }

  const appt = data.appointment;
  await loadState();

  const care = buildCarePlan(appt);
  state.expandedCare[appt.id] = true;
  renderAppointments();

  const box = document.getElementById("bookingConfirmationBox");
  box.classList.remove("hidden");
  box.innerHTML = `
    <strong>Booking Confirmed (#${escapeHtml(appt.id)})</strong><br />
    Patient: <strong>${escapeHtml(appt.patient_name)}</strong> with <strong>${escapeHtml(appt.provider_name)}</strong> (${escapeHtml(appt.facility)})<br />
    Slot: <strong>${escapeHtml(appt.slot)}</strong> · Status: <strong>${escapeHtml(appt.status)}</strong>
    ${renderCarePlanHtml(care, true)}
  `;

  document.getElementById("patientName").value = "";
  document.getElementById("bookingReason").value = "";
  showFeedback(`Slot ${appt.slot} requested for ${appt.patient_name} (Pending doctor confirmation).`);
  await loadState();
});

function renderAppointments() {
  const container = document.getElementById("appointmentsList");
  const role = currentRole();
  let list = state.data.appointments || [];

  if (role === "doctor" && state.currentUser?.provider_id) {
    const mine = list.filter((a) => Number(a.provider_id) === Number(state.currentUser.provider_id));
    if (mine.length) {
      list = mine;
    }
  }

  if (!list.length) {
    container.innerHTML = `<p class="muted">No appointments booked yet.</p>`;
    return;
  }

  container.innerHTML = list
    .map((a) => {
      const isDisrupted = a.status === "Disrupted — Doctor Unavailable";
      const isCompleted = a.status === "Completed";
      const canManageDoctor = role === "doctor";
      const canRescheduleUser = role === "user" && isDisrupted;
      const canDeleteCompleted = isCompleted && (role === "doctor" || role === "user");

      return `
      <div class="item-card">
        <div class="item-top">
          <div>
            <p class="item-title">${escapeHtml(a.patient_name)} → ${escapeHtml(a.provider_name)}</p>
            <p class="item-meta">${escapeHtml(a.facility)} (${escapeHtml(a.location)}) · Slot: <strong>${escapeHtml(a.slot)}</strong></p>
            <p class="item-meta">Purpose: ${escapeHtml(a.reason)}</p>
          </div>
          <span class="${isDisrupted ? "badge badge-urgent" : badgeClass(a.status)}">${escapeHtml(a.status)}</span>
        </div>
        ${
          canManageDoctor || canRescheduleUser || canDeleteCompleted
            ? `<div class="action-row">
                ${
                  canManageDoctor && a.status === "Pending"
                    ? `<button class="btn-primary" type="button" style="margin-top:0; padding:6px 11px; font-size:0.82rem;" onclick="updateAppt(${a.id}, 'Confirmed')">Accept / Confirm</button>`
                    : ""
                }
                ${
                  canManageDoctor
                    ? `<button class="btn-secondary" type="button" onclick="updateAppt(${a.id}, 'Checked-In')">Mark Checked-In</button>
                       <button class="btn-secondary" type="button" onclick="updateAppt(${a.id}, 'Completed')">Complete</button>
                       <button class="btn-secondary" type="button" onclick="updateAppt(${a.id}, 'Cancelled')">Cancel</button>`
                    : ""
                }
                ${
                  canRescheduleUser
                    ? `<button class="btn-primary" type="button" style="margin-top:0; padding:6px 11px; font-size:0.82rem;" onclick="startReschedule(${a.id})">Reschedule Slot</button>`
                    : ""
                }
                ${
                  canDeleteCompleted
                    ? `<button class="btn-secondary" type="button" onclick="deleteCompletedAppt(${a.id})">Delete</button>`
                    : ""
                }
               </div>`
            : ""
        }
      </div>
    `;
    })
    .join("");
}
window.deleteCompletedAppt = async function (id) {
  const res = await fetch(`/api/appointments/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not delete completed appointment.");
    return;
  }
  showFeedback(`Completed appointment #${id} removed.`);
  await loadState();
};

window.updateAppt = async function (id, status) {
  const res = await fetch(`/api/appointments/${id}`, {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ status }),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not update appointment.");
    return;
  }
  showFeedback(`Appointment #${id} updated to ${status}.`);
  await loadState();
};

// --- 2. Medical Assistance & Blood Requests ---
document.getElementById("medRequestForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (currentRole() !== "user") {
    showFeedback("Only signed-in Users / Patients can submit assistance requests.");
    return;
  }

  const payload = {
    requester_name: document.getElementById("medRequester").value.trim(),
    category: document.getElementById("medCategory").value,
    blood_group: document.getElementById("medBloodGroup").value,
    location: document.getElementById("medLocation").value,
    urgency: document.getElementById("medUrgency").value,
    item_or_need: document.getElementById("medDetails").value.trim(),
  };

  const res = await fetch("/api/medical-requests", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not submit medical request.");
    return;
  }

  document.getElementById("medRequester").value = "";
  document.getElementById("medDetails").value = "";
  showFeedback("Medical assistance request submitted and visible to doctors and volunteers.");
  await loadState();
});

function renderAssistanceProviders() {
  const container = document.getElementById("assistanceProvidersList");
  const list = state.data.assistance_providers || [];

  if (!list.length) {
    container.innerHTML = `<p class="muted">No matching donors or assistance desks for this filter.</p>`;
    return;
  }

  container.innerHTML = list
    .map(
      (d) => `
      <div class="item-card">
        <div class="item-top">
          <div>
            <p class="item-title">${escapeHtml(d.name)} · <span class="badge badge-confirmed">${escapeHtml(d.blood_group)}</span></p>
            <p class="item-meta">${escapeHtml(d.provider_type)} · ${escapeHtml(d.location)} · ${escapeHtml(d.availability)}</p>
          </div>
        </div>
        <p class="item-meta">${escapeHtml(d.contact_note)}</p>
      </div>
    `
    )
    .join("");
}

function renderMedicalRequests() {
  const container = document.getElementById("medicalRequestsList");
  const role = currentRole();
  const canUpdateMed = role === "doctor" || role === "volunteer";
  const list = state.data.medical_requests || [];

  if (!list.length) {
    container.innerHTML = `<p class="muted">No medical or blood requests submitted yet.</p>`;
    return;
  }

  const coordinatorLabel = escapeHtml(state.currentUser?.name || "Coordinator Desk");

  container.innerHTML = list
    .map((r) => {
      const isClosed = r.status === "Closed";
      return `
      <div class="item-card">
        <div class="item-top">
          <div>
            <p class="item-title">
              ${escapeHtml(r.category)}${r.blood_group ? ` (${escapeHtml(r.blood_group)})` : ""} — ${escapeHtml(r.requester_name)}
            </p>
            <p class="item-meta">${escapeHtml(r.item_or_need)}</p>
            <p class="item-meta">Area: ${escapeHtml(r.location)}${r.assigned_to ? ` · Coordinated by: <strong>${escapeHtml(r.assigned_to)}</strong>` : ""}</p>
          </div>
          <div style="display:flex; flex-direction:column; gap:5px; align-items:flex-end;">
            <span class="${badgeClass(r.status)}">${escapeHtml(r.status)}</span>
            ${r.urgency === "Urgent" ? `<span class="badge badge-urgent">Urgent</span>` : ""}
          </div>
        </div>
        ${
          canUpdateMed
            ? `<div class="action-row">
                <button class="btn-secondary" type="button" onclick="updateMedReq(${r.id}, 'Matching', '${coordinatorLabel}')">Mark Matching</button>
                <button class="btn-secondary" type="button" onclick="updateMedReq(${r.id}, 'Fulfilled', '${coordinatorLabel}')">Mark Fulfilled</button>
                <button class="btn-secondary" type="button" onclick="updateMedReq(${r.id}, 'Closed', '')">Close</button>
                ${
                  isClosed
                    ? `<button class="btn-secondary" type="button" onclick="deleteClosedMedReq(${r.id})">Delete</button>`
                    : ""
                }
               </div>`
            : ""
        }
      </div>
    `;
    })
    .join("");
}

window.updateMedReq = async function (id, status, assignedTo) {
  const res = await fetch(`/api/medical-requests/${id}`, {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ status, assigned_to: assignedTo }),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not update medical request.");
    return;
  }
  showFeedback(`Request #${id} updated to ${status}.`);
  await loadState();
};

window.deleteClosedMedReq = async function (id) {
  const res = await fetch(`/api/medical-requests/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not delete closed request.");
    return;
  }
  showFeedback(`Closed request #${id} removed.`);
  await loadState();
};


// --- 3. Community Support & Volunteer Assistance ---
document.getElementById("volunteerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (currentRole() !== "user") {
    showFeedback("Only signed-in Users / Patients can post community requests.");
    return;
  }

  const payload = {
    requester_name: document.getElementById("volRequester").value.trim(),
    support_type: document.getElementById("volSupportType").value,
    location: document.getElementById("volLocation").value,
    preferred_time: document.getElementById("volTime").value.trim(),
    details: document.getElementById("volDetails").value.trim(),
  };

  const res = await fetch("/api/volunteer-tasks", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not post community support request.");
    return;
  }

  document.getElementById("volRequester").value = "";
  document.getElementById("volTime").value = "";
  document.getElementById("volDetails").value = "";
  showFeedback("Community support request added to the Volunteer Task Board.");
  await loadState();
});

document.querySelectorAll("[data-vol-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setVolFilter(btn.dataset.volFilter);
  });
});

function renderVolunteerTasks() {
  const container = document.getElementById("volunteerTasksList");
  const role = currentRole();
  let list = state.data.volunteer_tasks || [];

  if (state.volFilter === "Active") {
    list = list.filter((t) => t.status !== "Completed");
  } else if (state.volFilter === "Completed") {
    list = list.filter((t) => t.status === "Completed");
  }

  if (!list.length) {
    container.innerHTML = `<p class="muted">No volunteer tasks in this view.</p>`;
    return;
  }

  const volName = escapeHtml(state.currentUser?.name || "Community Volunteer");

  container.innerHTML = list
    .map((t) => {
      const isCompleted = t.status === "Completed";
      const canManageVol = role === "volunteer";
      const canDeleteCompleted = isCompleted && (role === "volunteer" || role === "user");

      return `
      <div class="item-card">
        <div class="item-top">
          <div>
            <p class="item-title">${escapeHtml(t.support_type)} — ${escapeHtml(t.requester_name)}</p>
            <p class="item-meta">${escapeHtml(t.details)}</p>
            <p class="item-meta">Area: ${escapeHtml(t.location)} · Time: ${escapeHtml(t.preferred_time)}</p>
            <p class="item-meta">
              Progress: <strong>${escapeHtml(t.progress_note)}</strong>
              ${t.volunteer_name ? ` · Volunteer: <strong>${escapeHtml(t.volunteer_name)}</strong>` : ""}
            </p>
          </div>
          <span class="${badgeClass(t.status)}">${escapeHtml(t.status)}</span>
        </div>
        ${
          canManageVol || canDeleteCompleted
            ? `<div class="action-row">
                ${
                  canManageVol && t.status === "Pending"
                    ? `<button class="btn-secondary" type="button" onclick="updateVolTask(${t.id}, 'In Progress', '${volName}', 'Accepted task and en route')">Accept Task</button>`
                    : ""
                }
                ${
                  canManageVol && !isCompleted
                    ? `<button class="btn-secondary" type="button" onclick="updateVolTask(${t.id}, 'Completed', '${escapeHtml(t.volunteer_name || state.currentUser?.name || "Community Volunteer")}', 'Assistance completed')">Mark Completed</button>`
                    : ""
                }
                ${
                  canDeleteCompleted
                    ? `<button class="btn-secondary" type="button" onclick="deleteCompletedVolTask(${t.id})">Delete</button>`
                    : ""
                }
               </div>`
            : ""
        }
      </div>
    `;
    })
    .join("");
}



window.updateVolTask = async function (id, status, volunteerName, note) {
  const res = await fetch(`/api/volunteer-tasks/${id}`, {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      status,
      volunteer_name: volunteerName,
      progress_note: note,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not update volunteer task.");
    return;
  }
  showFeedback(`Volunteer task #${id} marked as ${status}.`);
  await loadState();
};

window.deleteCompletedVolTask = async function (id) {
  const res = await fetch(`/api/volunteer-tasks/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = await res.json();
  if (!res.ok) {
    showFeedback(data.detail || "Could not delete completed task.");
    return;
  }
  showFeedback(`Completed volunteer task #${id} removed.`);
  await loadState();
};



// --- Filter Listeners ---
["providerSearch", "specializationFilter", "locationFilter", "donorBloodFilter", "donorLocationFilter"].forEach(
  (id) => {
    const el = document.getElementById(id);
    el.addEventListener("input", loadState);
    el.addEventListener("change", loadState);
  }
);

// Initial Load
loadState();
