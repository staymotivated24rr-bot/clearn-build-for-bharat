import { api, post, setStatus } from "./recorder.js";

const demoRoles = [
  ["STU1001", "Student", "cap", "Catch up and ask a doubt"],
  ["TCH1001", "Teacher", "book", "Record and publish a lesson"],
  ["PAR1001", "Parent", "heart", "Follow your child’s progress"],
  ["EDO1001", "Education Officer", "building", "Review curriculum evidence"],
];

export function loginScreen(root, signedIn, { icon, message = "" }) {
  root.innerHTML = `<header class="site-header">
    <div class="header-inner login-bar">
      <div class="brand"><img src="/mark.svg" alt="" width="36" height="36"><strong>CLEARN<span>.</span></strong></div>
      <a class="btn outline-gold" href="#signin-form">Sign in with an ID</a>
    </div>
  </header>
  <main class="login-layout">
    <section class="login-intro" aria-labelledby="login-title">
      <p class="eyebrow">Voice-first classroom learning</p>
      <h1 id="login-title">One lesson.<br>Four voices.<span>Learning that lasts.</span></h1>
      <p class="intro-description">Turn spoken classroom lessons into resources students can revisit and families can follow.</p>
      <a class="btn primary" href="#demo-accounts">Explore the demo <span aria-hidden="true">→</span></a>
      <p class="login-note">Fictional classroom · No API key required</p>
    </section>
    <section class="login-panel" aria-labelledby="signin-heading">
      <img class="login-illustration" src="/classroom.png" alt="" width="1536" height="1024">
      <h2 id="signin-heading" tabindex="-1">Sign in to CLEARN</h2>
      <div class="demo-signin">
        <h3 id="demo-accounts" tabindex="-1">Try a fictional demo account</h3>
        <div class="demo-accounts">${demoRoles.map(([id, label, glyph, detail]) => `<button type="button" class="demo-role" data-id="${id}" aria-label="${label}">
          <span class="role-glyph">${icon(glyph)}</span><span><strong>${label}</strong><small>${detail}</small></span>
        </button>`).join("")}</div>
      </div>
      <form id="signin-form" tabindex="-1">
        <label class="field">Enrolment number, Staff ID or Parent ID<input name="id" autocomplete="username" required maxlength="40"></label>
        <label class="field">Password<input name="password" type="password" autocomplete="current-password" required maxlength="100"></label>
        <div class="row login-actions">
          <button class="btn quiet" type="button" data-show>Show password</button>
          <button class="btn primary" type="submit">Sign in</button>
        </div>
      </form>
      <p role="status" class="status"></p>
    </section>
  </main>`;
  const form = root.querySelector("form");
  const id = form.elements.namedItem("id");
  const password = form.elements.namedItem("password");
  const status = root.querySelector(".status");
  if (message) setStatus(status, message);
  root.querySelector("[data-show]").addEventListener("click", (event) => {
    const hidden = password.type === "password";
    password.type = hidden ? "text" : "password";
    event.target.textContent = hidden ? "Hide password" : "Show password";
  });
  root.querySelectorAll("[data-id]").forEach((button) => button.addEventListener("click", () => {
    id.value = button.dataset.id;
    password.value = "Demo1234";
    form.requestSubmit();
  }));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const buttons = [...root.querySelectorAll("button")];
    buttons.forEach((button) => { button.disabled = true; });
    setStatus(status, "Signing in…");
    try { signedIn(await api("/api/login", post("POST", { id: id.value, password: password.value }))); }
    catch (error) { setStatus(status, error.message, true); }
    finally { buttons.forEach((button) => { button.disabled = false; }); }
  });
}
