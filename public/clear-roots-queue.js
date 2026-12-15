(() => {
  const endpoint = "/api/clear-roots/inquiries";
  const states = {new: "New", replied: "Replied", follow_up: "Follow-up scheduled", closed: "Closed"};
  const panel = document.getElementById("clearRootsQueue");
  const status = document.getElementById("clearRootsQueueStatus");
  const next = document.getElementById("clearRootsQueueNext");
  let offset = 0;
  const text = (tag, value) => {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  };
  const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Chicago", dateStyle: "short" }).format(new Date());
  function render(row) {
    const card = document.createElement("article");
    card.className = "card";
    const label = row.lead_status === "follow_up" && row.follow_up_on <= today() ? "Follow-up due" : states[row.lead_status];
    card.append(text("h3", row.name + " · " + label));
    card.append(text("p", [row.business, row.email, row.phone, row.service].filter(Boolean).join(" · ")));
    card.append(text("p", "Received " + new Date(row.created_at).toLocaleString("en-US", {timeZone:"America/Chicago"}) + " CT"));
    if (row.notification_status !== "accepted") card.append(text("p","Email notification " + row.notification_status));
    const note = document.createElement("details");
    note.append(text("summary","Inquiry message"), text("p", row.message));
    card.append(note);
    const form = document.createElement("form");
    const stage = document.createElement("select");
    stage.setAttribute("aria-label","Status for " + row.name);
    for (const [value, name] of Object.entries(states)) stage.add(new Option(name, value));
    stage.value = row.lead_status;
    const due = document.createElement("input");
    due.type = "date";
    due.setAttribute("aria-label", "Follow-up date for " + row.name);
    due.value = row.follow_up_on || "";
    function dateInput() {
      due.hidden = stage.value !== "follow_up";
      due.required = !due.hidden;
    }
    dateInput();
    stage.addEventListener("change", dateInput);
    const save = text("button","Save");
    save.className = "btn secondary";
    const feedback = text("p","");
    feedback.setAttribute("role","status");
    form.append(stage, due, save, feedback);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      save.disabled = true;
      try {
        const data = await api(endpoint, {method:"PATCH",body:JSON.stringify({
          id:row.id,status:stage.value,followUpOn:due.value || null,version:row.lead_updated_at,
        })});
        const updated = render(data.inquiry);
        updated.append(text("p","Saved."));
        card.replaceWith(updated);
      } catch(error) {
        feedback.textContent = error.message;
      } finally {
        save.disabled = false;
      }
    });
    card.append(form);
    return card;
  }

  async function load(reset = false) {
    if (reset) {
      offset = 0;
      panel.replaceChildren();
    }
    status.textContent = "Loading inquiries…";
    next.disabled = true;
    try {
      const data = await api(endpoint + "?offset=" + offset);
      const rows = data.inquiries;
      rows.sort((a,b) => Number(a.lead_status === "closed") - Number(b.lead_status === "closed"));
      panel.append(...rows.map(render));
      status.textContent = panel.childElementCount ? "" : "No inquiries yet.";
      next.hidden = data.nextOffset === null;
      if (data.nextOffset !== null) offset = data.nextOffset;
    } catch(error) {
      status.textContent = error.message;
    } finally {
      next.disabled = false;
    }
  }
  document.getElementById("clearRootsQueueRefresh").addEventListener("click", () => load(true));
  next.addEventListener("click", () => load());
  window.loadClearRootsQueue = () => load(true);
})();
