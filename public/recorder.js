export async function api(path, options = {}) {
  const response = await fetch(path, options);
  if (!response.ok) {
    const info = await response.json().catch(() => ({}));
    if (response.status === 401 && path !== "/api/login") window.dispatchEvent(new Event("clearn-expired"));
    throw new Error(info.error || "The server could not complete the request.");
  }
  return response.headers.get("Content-Type")?.startsWith("audio/")
    ? response.blob() : response.json();
}

export const post = (method, value) => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
});

export function setStatus(element, message = "", failed = false) {
  element.textContent = message;
  element.toggleAttribute("data-error", failed);
}

export function attachRecorder(element, { enabled, maxSeconds, onTranscript, icon, signal, onRecording, onTranscribing,
  transcriptionPath = () => "/api/transcriptions" }) {
  const mic = element.querySelector(".mic");
  const label = element.querySelector("[data-label]");
  const timer = element.querySelector(".timer");
  const preview = element.querySelector("[data-preview]");
  const discard = element.querySelector("[data-discard]");
  const submit = element.querySelector("[data-transcribe]");
  const clip = element.querySelector("audio");
  const status = element.querySelector(".status");
  const supported = !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  const formats = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
  let recorder, stream, clock, started, objectUrl, recording;

  function clearRecording() {
    if (recording) onRecording?.(undefined);
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = recording = undefined;
    clip.pause();
    clip.removeAttribute("src");
    clip.load();
    preview.hidden = true;
    timer.textContent = "0:00";
  }

  function stopTracks() {
    clearInterval(clock);
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
  }

  function tick() {
    const seconds = Math.min(maxSeconds, Math.floor((performance.now() - started) / 1000));
    timer.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    if (seconds >= maxSeconds && recorder?.state === "recording") recorder.stop();
  }

  mic.disabled = !enabled || !supported;
  element.toggleAttribute("data-unavailable", mic.disabled);
  if (!enabled) label.textContent = "Microphone transcription needs Cartesia";
  else if (!supported) label.textContent = "Microphone unavailable. Use localhost or HTTPS.";
  clip.addEventListener("playing", () => setStatus(status, "Playing your recording."), { signal });
  clip.addEventListener("pause", () => {
    if (!preview.hidden && !element.hasAttribute("data-busy") && !clip.ended && clip.currentTime > 0) {
      setStatus(status, "Recording playback paused.");
    }
  }, { signal });
  clip.addEventListener("ended", () => setStatus(status, "Recording playback finished."), { signal });
  mic.addEventListener("click", async () => {
    if (recorder?.state === "recording") {
      mic.disabled = true;
      recorder.stop();
      return;
    }
    setStatus(status, "Waiting for microphone permission…");
    element.setAttribute("data-busy", "");
    mic.disabled = true;
    try {
      const granted = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
      if (signal.aborted) { granted.getTracks().forEach((track) => track.stop()); return; }
      stream = granted;
      const mimeType = formats.find((format) => MediaRecorder.isTypeSupported(format));
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 96000 });
      const chunks = [];
      let failed = false;
      recorder.addEventListener("dataavailable", (event) => { if (event.data.size) chunks.push(event.data); });
      recorder.addEventListener("error", () => {
        failed = true;
        stopTracks();
        setStatus(status, "Recording failed. Check your microphone and try again.", true);
      });
      recorder.addEventListener("stop", () => {
        stopTracks();
        if (signal.aborted) return;
        mic.disabled = false;
        mic.innerHTML = icon("mic");
        mic.setAttribute("aria-label", "Start recording");
        element.removeAttribute("data-recording");
        label.textContent = "Start recording";
        if (failed) return;
        recording = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type });
        if (!recording.size || recording.size > 8 * 1024 * 1024) {
          recording = undefined;
          setStatus(status, "The recording was empty or too large. Try again.", true);
          return;
        }
        objectUrl = URL.createObjectURL(recording);
        clip.src = objectUrl;
        preview.hidden = false;
        label.textContent = "Recording ready";
        onRecording?.(recording);
        setStatus(status, transcriptionPath() ? "Play the recording back, discard it, or send it for transcription."
          : "Your recording is ready. Type its transcript below to send it.");
      }, { once: true });
      clearRecording();
      recorder.start();
      started = performance.now();
      clock = setInterval(tick, 250);
      mic.disabled = false;
      mic.innerHTML = icon("stop");
      mic.setAttribute("aria-label", "Stop recording");
      element.setAttribute("data-recording", "");
      label.textContent = "Recording · tap to stop";
      setStatus(status, "Microphone is on.");
    } catch {
      stopTracks();
      mic.disabled = false;
      setStatus(status, "Could not open the microphone. Allow access in your browser and try again.", true);
    } finally { element.removeAttribute("data-busy"); }
  }, { signal });

  discard.addEventListener("click", () => {
    clearRecording();
    label.textContent = "Start recording";
    setStatus(status, "Recording discarded.");
    mic.focus();
  }, { signal });

  submit.addEventListener("click", async () => {
    const path = transcriptionPath();
    if (!recording || !path) return;
    submit.disabled = discard.disabled = mic.disabled = true;
    onTranscribing?.(true);
    element.setAttribute("data-busy", "");
    clip.pause();
    setStatus(status, "Uploading and transcribing your recording…");
    try {
      const data = await api(path, {
        method: "POST", body: recording, headers: { "Content-Type": recording.type }, signal,
      });
      if (!signal.aborted) {
        onTranscript(data.transcript, recording);
        if (!onRecording) {
          clearRecording();
          label.textContent = "Start recording";
        }
        setStatus(status, "Transcript ready to review.");
      }
    } catch (error) {
      if (!signal.aborted) setStatus(status, error.message, true);
    } finally {
      element.removeAttribute("data-busy");
      submit.disabled = discard.disabled = mic.disabled = false;
      onTranscribing?.(false);
    }
  }, { signal });

  signal.addEventListener("abort", () => {
    if (recorder?.state === "recording") recorder.stop();
    stopTracks();
    clearRecording();
  }, { once: true });
}
