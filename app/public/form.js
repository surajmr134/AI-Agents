/* Public client form: the onboarding questions, section by section, saved as a new client in the team app. */
const token = location.pathname.split("/").filter(Boolean).pop();
const DRAFT = `hts-form-draft-${token}`;
(async () => {
  try {
    const res = await fetch(`/api/public/${encodeURIComponent(token)}/questionnaire`);
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "This form link is not active.");
    QUESTIONNAIRE = await res.json();
  } catch (e) { $("formArea").innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
  let draft = [];
  try { draft = JSON.parse(localStorage.getItem(DRAFT) || "[]"); } catch { /* no saved draft */ }
  $("formArea").innerHTML = `
    <form id="clientForm" novalidate>
      ${wizardNav()}
      <div class="card">${sectionPanes(draft)}</div>
      ${wizardButtons()}
      <p class="muted small" style="text-align:center;margin-top:16px">Your answers are saved on this device as you go, so you can come back later.</p>
    </form>`;
  const form = $("clientForm");
  const saveDraft = () => { try { localStorage.setItem(DRAFT, JSON.stringify(collectAnswers(form))); } catch { /* storage blocked */ } };
  form.addEventListener("input", saveDraft);
  form.addEventListener("change", saveDraft);
  const submit = async () => {
    const btn = $("secNext"); btn.disabled = true; btn.textContent = "Sending…";
    try {
      const answers = collectAnswers(form);
      const res = await fetch(`/api/public/${encodeURIComponent(token)}/submit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not send. Please try again.");
      try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
      $("formArea").innerHTML = `<div class="card empty"><h2>✓ Thank you!</h2><p class="muted">We've received your answers. Our team will review them and get back to you.</p></div>`;
      window.scrollTo(0, 0);
    } catch (e) { alert(e.message); btn.disabled = false; btn.textContent = "Submit ✓"; }
  };
  setupSectionWizard(form, submit, "Submit ✓");
})();
