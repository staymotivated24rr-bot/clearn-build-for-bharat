import { api, post, setStatus } from "./recorder.js";

export function loginScreen(root, signedIn, message = "") {
  root.innerHTML = `<section class="login-art"><div><img src="/mark.svg" alt="" width="42" height="42"><strong>CLEARN.</strong></div><h1>One lesson.<br>Four voices.</h1><p>Learning that lasts.</p></section>
  <section class="login-panel"><h2 id="signin-heading" tabindex="-1">Sign in to CLEARN</h2><p class="muted">Turn spoken classroom lessons into resources students can revisit and families can follow.</p>
    <div class="demo-signin"><h3>Try a fictional demo account</h3><p class="muted demo-password">Choose a role to sign in instantly.</p>
    <div class="demo-accounts"><button class="btn" data-id="STU1001">Student</button><button class="btn" data-id="TCH1001">Teacher</button><button class="btn" data-id="PAR1001">Parent</button><button class="btn" data-id="EDO1001">Education Officer</button></div></div>
    <form id="signin-form">
    <label class="field">Enrolment number, Staff ID or Parent ID<input name="id" autocomplete="username" required maxlength="40"></label>
    <label class="field">Password<input name="password" type="password" autocomplete="current-password" required maxlength="100"></label>
    <button class="btn quiet" type="button" data-show>Show password</button>
    <button class="btn primary" type="submit">Sign in</button>
    </form><p role="status" class="status"></p>
  </section>`;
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
