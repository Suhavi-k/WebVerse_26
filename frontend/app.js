const AUTH_STORAGE_KEY = "carebridge_current_user";
const PROFILE_STORAGE_PREFIX = "carebridge_user_profile_";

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
const openProfileBtn = document.getElementById("openProfileBtn");
const logoutBtn = document.getElementById("logoutBtn");
const loginModal = document.getElementById("loginModal");
const closeLoginBtn = document.getElementById("closeLoginBtn");
const loginForm = document.getElementById("loginForm");
const loginEmailInput = document.getElementById("loginEmail");
const loginPasswordInput = document.getElementById("loginPassword");
const loginRoleSelect = document.getElementById("loginRole");
const loginErrorEl = document.getElementById("loginError");
const feedbackBanner = document.getElementById("feedbackBanner");

const profileModal = document.getElementById("profileModal");
const closeProfileBtn = document.getElementById("closeProfileBtn");
const profileForm = document.getElementById("profileForm");
const profileNameInput = document.getElementById("profileName");
const profileAgeInput = document.getElementById("profileAge");
const profileBloodGroupInput = document.getElementById("profileBloodGroup");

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

// --- User Profile Helpers ---
function getProfileStorageKey() {
  const identity = state.currentUser?.email || state.currentUser?.id || "default";
  return `${PROFILE_STORAGE_PREFIX}${identity}`;
}

function loadUserProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(getProfileStorageKey()) || "null");
    return {
      name: saved?.name || state.currentUser?.name || "",
      age: saved?.age || "",
      bloodGroup: saved?.bloodGroup || "",
    };
  } catch {
    return { name: state.currentUser?.name || "", age: "", bloodGroup: "" };
  }
}

function saveUserProfile(profile) {
  localStorage.setItem(getProfileStorageKey(), JSON.stringify(profile));
  if (state.currentUser && profile.name) {
    state.currentUser.name = profile.name;
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(state.currentUser));
  }
}

function matchesCurrentUser(record) {
  const currentEmail = (state.currentUser?.email || "").trim().toLowerCase();
  const recordEmail = (record?.requester_email || "").trim().toLowerCase();

  if (currentEmail && recordEmail) {
    return recordEmail === currentEmail;
  }

  // Fallback only for older records saved before requester_email existed
  if (!recordEmail) {
    const profile = loadUserProfile();
    const candidates = [profile.name, state.currentUser?.name]
      .map((n) => (n || "").trim().toLowerCase())
      .filter(Boolean);
    const target = (record?.patient_name || record?.requester_name || "").trim().toLowerCase();
    return (
      Boolean(target) &&
      candidates.some((c) => target === c || target.includes(c) || c.includes(target))
    );
  }

  return false;
}

function renderProfileRecords() {
  const apptContainer = document.getElementById("profileAppointmentsList");
  const medContainer = document.getElementById("profileMedicalList");
  const volContainer = document.getElementById("profileVolunteerList");
  if (!apptContainer || !medContainer || !volContainer) return;

  const myAppts = state.data.appointments.filter((a) => matchesCurrentUser(a));
  const myMed = state.data.medical_requests.filter((r) => matchesCurrentUser(r));
  const myVol = state.data.volunteer_tasks.filter((t) => matchesCurrentUser(t));

  apptContainer.innerHTML = myAppts.length
    ? myAppts
        .map(
          (a) => `
          <div class="item-card">
            <div class="item-top">
              <div>
                <p class="item-title">${escapeHtml(a.patient_name)} — ${escapeHtml(a.provider_name)} (${escapeHtml(a.slot)})</p>
                <p class="item-meta">${escapeHtml(a.facility)} (${escapeHtml(a.location)}) · ${escapeHtml(a.reason)}</p>
              </div>
              <span class="${badgeClass(a.status)}">${escapeHtml(a.status)}</span>
            </div>
          </div>`
        )
        .join("")
    : `<p class="muted">No appointments booked under your account yet.</p>`;

  medContainer.innerHTML = myMed.length
    ? myMed
        .map(
          (r) => `
          <div class="item-card">
            <div class="item-top">
              <div>
                <p class="item-title">${escapeHtml(r.category)}${r.blood_group ? ` (${escapeHtml(r.blood_group)})` : ""} — ${escapeHtml(r.requester_name)}</p>
                <p class="item-meta">${escapeHtml(r.item_or_need)} · Area: ${escapeHtml(r.location)}</p>
              </div>
              <span class="${badgeClass(r.status)}">${escapeHtml(r.status)}</span>
            </div>
          </div>`
        )
        .join("")
    : `<p class="muted">No medical or blood requests submitted under your account yet.</p>`;

  volContainer.innerHTML = myVol.length
    ? myVol
        .map(
          (t) => `
          <div class="item-card">
            <div class="item-top">
              <div>
                <p class="item-title">${escapeHtml(t.support_type)} — ${escapeHtml(t.requester_name)} (${escapeHtml(t.preferred_time)})</p>
                <p class="item-meta">${escapeHtml(t.details)} · Area: ${escapeHtml(t.location)}</p>
                <p class="item-meta">Progress: <strong>${escapeHtml(t.progress_note)}</strong></p>
              </div>
              <span class="${badgeClass(t.status)}">${escapeHtml(t.status)}</span>
            </div>
          </div>`
        )
        .join("")
    : `<p class="muted">No volunteer assistance requests submitted under your account yet.</p>`;
}

function openProfileModal() {
  const profile = loadUserProfile();
  profileNameInput.value = profile.name;
  profileAgeInput.value = profile.age;
  profileBloodGroupInput.value = profile.bloodGroup;
  renderProfileRecords();
  profileModal?.classList.remove("hidden");
}

openProfileBtn?.addEventListener("click", openProfileModal);
authStatusText?.addEventListener("click", () => {
  if (currentRole() === "user") openProfileModal();
});
closeProfileBtn?.addEventListener("click", () => profileModal?.classList.add("hidden"));
profileModal?.addEventListener("click", (e) => {
  if (e.target === profileModal) profileModal.classList.add("hidden");
});

profileForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const updated = {
    name: profileNameInput.value.trim(),
    age: profileAgeInput.value.trim(),
    bloodGroup: profileBloodGroupInput.value,
  };
  saveUserProfile(updated);
  applyAuthAndRoleUI();
  renderProfileRecords();
  showFeedback("Profile saved (Name, Age, Blood Group).");
});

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
  const isUser = role === "user";

  if (state.currentUser) {
    const label = ROLE_LABELS[role] || role;
    if (isUser) {
      const p = loadUserProfile();
      const extras = [p.bloodGroup ? `Blood: ${p.bloodGroup}` : "", p.age ? `Age: ${p.age}` : ""]
        .filter(Boolean)
        .join(" · ");
      authStatusText.textContent = `${p.name || state.currentUser.name} · ${label}${extras ? ` (${extras})` : ""}`;
    } else {
      authStatusText.textContent = `${state.currentUser.name} · ${label}`;
    }
    openLoginBtn.classList.add("hidden");
    logoutBtn.classList.remove("hidden");
  } else {
    authStatusText.textContent = "Browsing as Guest";
    openLoginBtn.classList.remove("hidden");
    logoutBtn.classList.add("hidden");
  }

  openProfileBtn?.classList.toggle("hidden", !isUser);
  if (authStatusText) {
    authStatusText.style.cursor = isUser ? "pointer" : "default";
  }

  // Hide top stats strip for User / Patient
  const statsGrid = document.getElementById("statsGrid");
  statsGrid?.classList.toggle("hidden", isUser);

  const showUserForms = isUser;
  document.querySelectorAll(".user-only-block").forEach((block) => {
    block.classList.toggle("hidden", !showUserForms);
  });

  // Hide shared trackers/boards from User view; place Matching Donors to the right of Submit Medical Request
  const apptTrackerCard = document.getElementById("appointmentTrackerCard");
  const submittedRequestsCard = document.getElementById("submittedRequestsCard");
  const matchingDonorsCard = document.getElementById("matchingDonorsCard");
  const volunteerBoardCard = document.getElementById("volunteerBoardCard");
  const medGrid = submittedRequestsCard?.parentElement;

  apptTrackerCard?.classList.toggle("hidden", isUser);
  submittedRequestsCard?.classList.toggle("hidden", isUser);
  volunteerBoardCard?.classList.toggle("hidden", isUser);

  if (medGrid && matchingDonorsCard && submittedRequestsCard) {
    if (isUser) {
      submittedRequestsCard.insertAdjacentElement("afterend", matchingDonorsCard);
    } else {
      medGrid.appendChild(matchingDonorsCard);
    }
  }

  if (role === "doctor") {
    const el1 = document.getElementById("apptRoleHint");
    const el2 = document.getElementById("medRoleHint");
    const el3 = document.getElementById("volRoleHint");
    if (el1) el1.textContent = "Doctor workspace: confirm pending requests, check in patients, or update availability.";
    if (el2) el2.textContent = "Doctor workspace: coordinate urgent blood and medical requests.";
    if (el3) el3.textContent = "Doctor workspace: view community follow-up and transport support.";
  } else if (role === "volunteer") {
    const el1 = document.getElementById("apptRoleHint");
    const el2 = document.getElementById("medRoleHint");
    const el3 = document.getElementById("volRoleHint");
    if (el1) el1.textContent = "Volunteer workspace: check scheduled clinic appointments.";
    if (el2) el2.textContent = "Volunteer workspace: match or fulfill open blood and medical requests.";
    if (el3) el3.textContent = "Volunteer workspace: accept pending tasks, post progress, and complete requests.";
  } else if (isUser) {
    const el1 = document.getElementById("apptRoleHint");
    const el2 = document.getElementById("medRoleHint");
    const el3 = document.getElementById("volRoleHint");
    if (el1) el1.textContent = "User view: pick an open doctor slot to book.";
    if (el2) el2.textContent = "User view: submit blood/medicine requests or filter matching donors.";
    if (el3) el3.textContent = "User view: post community help requests.";
  } else {
    const el1 = document.getElementById("apptRoleHint");
    const el2 = document.getElementById("medRoleHint");
    const el3 = document.getElementById("volRoleHint");
    if (el1) el1.textContent = "Guest view: log in as a User to book appointments, or as a Doctor to manage statuses.";
    if (el2) el2.textContent = "Guest view: log in as a User to post requests, or as a Doctor/Volunteer to update status.";
    if (el3) el3.textContent = "Guest view: log in as a User to post help requests, or as a Volunteer to manage tasks.";
  }

  renderDoctorAvailabilityAndDisruptions();
  renderAppointments();
  renderMedicalRequests();
  renderVolunteerTasks();

  if (!profileModal?.classList.contains("hidden")) {
    renderProfileRecords();
  }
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
  const appts = state.data.appointments;
  const medReqs = state.data.medical_requests;
  const volTasks = state.data.volunteer_tasks;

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

window.toggleCarePlan = function (apptId) {
  state.expandedCare[apptId] = !state.expandedCare[apptId];
  renderAppointments();
};

// --- 1. Healthcare Services & Appointments ---
function renderProviders() {
  const container = document.getElementById("providersList");
  const list = state.data.providers;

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
  const prov = state.data.all_providers.find((p) => p.id === provId);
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
  const patientInput = document.getElementById("patientName");
  if (!patientInput.value.trim()) {
    const profile = loadUserProfile();
    if (profile.name) patientInput.value = profile.name;
  }
  patientInput.focus();
  showFeedback(`Selected ${slot} slot—confirm patient name and book.`);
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
    requester_email: state.currentUser?.email || "",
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
  const box = document.getElementById("bookingConfirmationBox");
  box.classList.remove("hidden");
  const care = typeof buildCarePlan === "function" ? buildCarePlan(appt) : null;
  box.innerHTML = `
    <strong>Slot Held (#${appt.id})</strong><br />
    Patient: <strong>${escapeHtml(appt.patient_name)}</strong> with <strong>${escapeHtml(appt.provider_name)}</strong> (${escapeHtml(appt.facility)})<br />
    Slot: <strong>${escapeHtml(appt.slot)}</strong> · Status: <strong>${escapeHtml(appt.status)}</strong>
    ${care && typeof renderCarePlanHtml === "function" ? renderCarePlanHtml(care, true) : ""}
  `;

  document.getElementById("patientName").value = "";
  document.getElementById("bookingReason").value = "";
  showFeedback(`Slot ${appt.slot} requested for ${appt.patient_name} (Pending doctor confirmation).`);
  await loadState();
});

function renderAppointments() {
  const container = document.getElementById("appointmentsList");
  const role = currentRole();
  let list = state.data.appointments;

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

      const care = typeof buildCarePlan === "function" ? buildCarePlan(a) : null;
      const isOpen = Boolean(state.expandedCare?.[a.id]);

      return `
      <div class="item-card">
        <div class="item-top">
          <div>
            <p class="item-title">${escapeHtml(a.patient_name)} → ${escapeHtml(a.provider_name)}</p>
            <p class="item-meta">${escapeHtml(a.facility)} (${escapeHtml(a.location)}) · Slot: <strong>${escapeHtml(a.slot)}</strong></p>
            ${
              care?.arrivalLabel
                ? `<p class="item-meta">Recommended Arrival: <strong>${escapeHtml(care.arrivalLabel)}</strong></p>`
                : ""
            }
            <p class="item-meta">Purpose: ${escapeHtml(a.reason)}</p>
          </div>
          <span class="${isDisrupted ? "badge badge-urgent" : badgeClass(a.status)}">${escapeHtml(a.status)}</span>
        </div>
        ${
          care && typeof renderCarePlanHtml === "function"
            ? `<div class="action-row">
                <button class="btn-secondary" type="button" onclick="toggleCarePlan(${a.id})">
                  ${isOpen ? "Hide Care & Arrival Guide" : "Post-Booking Care & Arrival Guide"}
                </button>
               </div>
               ${isOpen ? renderCarePlanHtml(care, false) : ""}`
            : ""
        }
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
    requester_email: state.currentUser?.email || "",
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
  const list = state.data.assistance_providers;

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
  if (!container) return;
  const role = currentRole();
  const canUpdateMed = role === "doctor" || role === "volunteer";
  const list = state.data.medical_requests;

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
    requester_email: state.currentUser?.email || "",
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
  if (!container) return;
  const role = currentRole();
  let list = state.data.volunteer_tasks;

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
    if (!el) return;
    el.addEventListener("input", loadState);
    el.addEventListener("change", loadState);
  }
);

// Initial Load
loadState();