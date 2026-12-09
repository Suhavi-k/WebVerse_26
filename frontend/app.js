const state = {
  role: "patient", // "patient" | "provider"
  activeTab: "services",
  volFilter: "All",
  data: {
    providers: [],
    all_providers: [],
    appointments: [],
    assistance_providers: [],
    medical_requests: [],
    volunteer_tasks: [],
  },
};

// --- DOM Elements ---
const rolePatientBtn = document.getElementById("rolePatientBtn");
const roleProviderBtn = document.getElementById("roleProviderBtn");
const feedbackBanner = document.getElementById("feedbackBanner");

function showFeedback(msg) {
  feedbackBanner.textContent = msg;
  feedbackBanner.classList.remove("hidden");
  clearTimeout(showFeedback._timer);
  showFeedback._timer = setTimeout(() => {
    feedbackBanner.classList.add("hidden");
  }, 4500);
}

function badgeClass(status) {
  const s = (status || "").toLowerCase().replace(/\s+/g, "-");
  return `badge badge-${s}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// --- Role Switcher ---
function setRole(newRole) {
  state.role = newRole;
  rolePatientBtn.classList.toggle("active", newRole === "patient");
  roleProviderBtn.classList.toggle("active", newRole === "provider");

  document.getElementById("apptRoleHint").textContent =
    newRole === "provider"
      ? "Provider mode: update appointment check-in, completion, or cancellation status."
      : "Patient mode: view your confirmed slots and live booking status.";

  document.getElementById("volRoleHint").textContent =
    newRole === "provider"
      ? "Volunteer mode: accept pending requests, add progress updates, and mark tasks completed."
      : "Community mode: track volunteer assignment and progress on your support requests.";

  renderAppointments();
  renderMedicalRequests();
  renderVolunteerTasks();
}

rolePatientBtn.addEventListener("click", () => setRole("patient"));
roleProviderBtn.addEventListener("click", () => setRole("provider"));

// --- Tab Navigation ---
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    state.activeTab = tab;
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tab}`);
    });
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
  renderAppointments();
  renderAssistanceProviders();
  renderMedicalRequests();
  renderVolunteerTasks();
}

function renderStats() {
  const activeAppts = state.data.appointments.filter((a) => a.status !== "Cancelled").length;
  const openMed = state.data.medical_requests.filter(
    (r) => r.status === "Open" || r.status === "Matching"
  ).length;
  const activeVol = state.data.volunteer_tasks.filter((t) => t.status !== "Completed").length;
  const doneVol = state.data.volunteer_tasks.filter((t) => t.status === "Completed").length;

  document.getElementById("statAppointments").textContent = activeAppts;
  document.getElementById("statMedicalOpen").textContent = openMed;
  document.getElementById("statVolActive").textContent = activeVol;
  document.getElementById("statVolDone").textContent = doneVol;
}

// --- 1. Healthcare Services & Appointments ---
function renderProviders() {
  const container = document.getElementById("providersList");
  const list = state.data.providers;

  if (!list.length) {
    container.innerHTML = `<p class="muted">No matching doctors or clinics found.</p>`;
    return;
  }

  container.innerHTML = list
    .map(
      (p) => `
      <div class="item-card">
        <div class="item-top">
          <div>
            <p class="item-title">${escapeHtml(p.name)} — ${escapeHtml(p.specialization)}</p>
            <p class="item-meta">${escapeHtml(p.facility)} · ${escapeHtml(p.location)}</p>
          </div>
          <span class="badge badge-confirmed">${p.slots.length} slots open</span>
        </div>
        <div class="slots-row">
          ${
            p.slots.length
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
    `
    )
    .join("");
}

function populateBookingDropdowns() {
  const provSelect = document.getElementById("bookingProvider");
  const prevProvId = provSelect.value;
  const allProvs = state.data.all_providers;

  provSelect.innerHTML = allProvs
    .map(
      (p) =>
        `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.facility)})</option>`
    )
    .join("");

  if (prevProvId && allProvs.some((p) => String(p.id) === String(prevProvId))) {
    provSelect.value = prevProvId;
  }
  syncSlotsForSelectedProvider();
}

function syncSlotsForSelectedProvider() {
  const provId = Number(document.getElementById("bookingProvider").value);
  const slotSelect = document.getElementById("bookingSlot");
  const prov = state.data.all_providers.find((p) => p.id === provId);
  const slots = prov ? prov.slots : [];

  if (!slots.length) {
    slotSelect.innerHTML = `<option value="">No slots available</option>`;
  } else {
    slotSelect.innerHTML = slots
      .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
      .join("");
  }
}

window.selectSlot = function (providerId, slot) {
  document.getElementById("bookingProvider").value = String(providerId);
  syncSlotsForSelectedProvider();
  document.getElementById("bookingSlot").value = slot;
  document.getElementById("patientName").focus();
  showFeedback(`Selected ${slot} slot—enter patient name and confirm booking.`);
};

document.getElementById("bookingProvider").addEventListener("change", syncSlotsForSelectedProvider);

document.getElementById("bookingForm").addEventListener("submit", async (e) => {
  e.preventDefault();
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
    headers: { "Content-Type": "application/json" },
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
  box.innerHTML = `
    <strong>Booking Confirmed (#${appt.id})</strong><br />
    Patient: <strong>${escapeHtml(appt.patient_name)}</strong> with <strong>${escapeHtml(appt.provider_name)}</strong> (${escapeHtml(appt.facility)})<br />
    Slot: <strong>${escapeHtml(appt.slot)}</strong> · Status: <strong>${escapeHtml(appt.status)}</strong>
  `;

  document.getElementById("patientName").value = "";
  document.getElementById("bookingReason").value = "";
  showFeedback(`Appointment confirmed for ${appt.patient_name} at ${appt.slot}.`);
  await loadState();
});

function renderAppointments() {
  const container = document.getElementById("appointmentsList");
  const list = state.data.appointments;

  if (!list.length) {
    container.innerHTML = `<p class="muted">No appointments booked yet.</p>`;
    return;
  }

  container.innerHTML = list
    .map(
      (a) => `
      <div class="item-card">
        <div class="item-top">
          <div>
            <p class="item-title">${escapeHtml(a.patient_name)} → ${escapeHtml(a.provider_name)}</p>
            <p class="item-meta">${escapeHtml(a.facility)} (${escapeHtml(a.location)}) · Slot: <strong>${escapeHtml(a.slot)}</strong></p>
            <p class="item-meta">Purpose: ${escapeHtml(a.reason)}</p>
          </div>
          <span class="${badgeClass(a.status)}">${escapeHtml(a.status)}</span>
        </div>
        ${
          state.role === "provider"
            ? `<div class="action-row">
                <button class="btn-secondary" type="button" onclick="updateAppt(${a.id}, 'Checked-In')">Mark Checked-In</button>
                <button class="btn-secondary" type="button" onclick="updateAppt(${a.id}, 'Completed')">Complete</button>
                <button class="btn-secondary" type="button" onclick="updateAppt(${a.id}, 'Cancelled')">Cancel</button>
               </div>`
            : ""
        }
      </div>
    `
    )
    .join("");
}

window.updateAppt = async function (id, status) {
  await fetch(`/api/appointments/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  showFeedback(`Appointment #${id} updated to ${status}.`);
  await loadState();
};

// --- 2. Medical Assistance & Blood Requests ---
document.getElementById("medRequestForm").addEventListener("submit", async (e) => {
  e.preventDefault();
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
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    document.getElementById("medRequester").value = "";
    document.getElementById("medDetails").value = "";
    showFeedback("Medical assistance request submitted and visible to providers.");
    await loadState();
  }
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
  const list = state.data.medical_requests;

  if (!list.length) {
    container.innerHTML = `<p class="muted">No medical or blood requests submitted yet.</p>`;
    return;
  }

  container.innerHTML = list
    .map(
      (r) => `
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
          state.role === "provider"
            ? `<div class="action-row">
                <button class="btn-secondary" type="button" onclick="updateMedReq(${r.id}, 'Matching', 'Coordinator Desk')">Mark Matching</button>
                <button class="btn-secondary" type="button" onclick="updateMedReq(${r.id}, 'Fulfilled', 'Coordinator Desk')">Mark Fulfilled</button>
                <button class="btn-secondary" type="button" onclick="updateMedReq(${r.id}, 'Closed', '')">Close</button>
               </div>`
            : ""
        }
      </div>
    `
    )
    .join("");
}

window.updateMedReq = async function (id, status, assignedTo) {
  await fetch(`/api/medical-requests/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, assigned_to: assignedTo }),
  });
  showFeedback(`Request #${id} updated to ${status}.`);
  await loadState();
};

// --- 3. Community Support & Volunteer Assistance ---
document.getElementById("volunteerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    requester_name: document.getElementById("volRequester").value.trim(),
    support_type: document.getElementById("volSupportType").value,
    location: document.getElementById("volLocation").value,
    preferred_time: document.getElementById("volTime").value.trim(),
    details: document.getElementById("volDetails").value.trim(),
  };

  const res = await fetch("/api/volunteer-tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    document.getElementById("volRequester").value = "";
    document.getElementById("volTime").value = "";
    document.getElementById("volDetails").value = "";
    showFeedback("Community support request added to the Volunteer Task Board.");
    await loadState();
  }
});

document.querySelectorAll(".chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.volFilter = btn.dataset.volFilter;
    document.querySelectorAll(".chip-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderVolunteerTasks();
  });
});

function renderVolunteerTasks() {
  const container = document.getElementById("volunteerTasksList");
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

  container.innerHTML = list
    .map(
      (t) => `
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
          state.role === "provider"
            ? `<div class="action-row">
                ${
                  t.status === "Pending"
                    ? `<button class="btn-secondary" type="button" onclick="updateVolTask(${t.id}, 'In Progress', 'Community Volunteer', 'Accepted task and en route')">Accept Task</button>`
                    : ""
                }
                ${
                  t.status !== "Completed"
                    ? `<button class="btn-secondary" type="button" onclick="updateVolTask(${t.id}, 'Completed', '${escapeHtml(t.volunteer_name || "Community Volunteer")}', 'Assistance completed')">Mark Completed</button>`
                    : ""
                }
               </div>`
            : ""
        }
      </div>
    `
    )
    .join("");
}

window.updateVolTask = async function (id, status, volunteerName, note) {
  await fetch(`/api/volunteer-tasks/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      status,
      volunteer_name: volunteerName,
      progress_note: note,
    }),
  });
  showFeedback(`Volunteer task #${id} marked as ${status}.`);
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