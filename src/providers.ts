import { readFile } from "node:fs/promises";
import { request, requireSetting, setting, SmokeError } from "./http.ts";

export const geminiModels = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const geminiBase = "https://generativelanguage.googleapis.com/v1beta/models";
const cartesiaBase = "https://api.cartesia.ai";
export const sttModel = "ink-whisper";
export const ttsModel = "sonic-3.6";

export function geminiConfig() {
  const key = requireSetting("GEMINI_API_KEY");
  const model = setting("GEMINI_MODEL") ?? geminiModels[0];
  if (!geminiModels.includes(model)) {
    throw new SmokeError("Set GEMINI_MODEL to gemini-3.5-flash-lite or gemini-3.1-flash-lite.");
  }
  return { model, headers: { "x-goog-api-key": key } };
}

export async function supportsGeneration(model: string, headers: HeadersInit): Promise<boolean> {
  return request("Gemini", `model lookup (${model})`, `${geminiBase}/${model}`, { headers }, async (response) => {
    const modelInfo = await response.json();
    return modelInfo?.name === `models/${model}` &&
      Array.isArray(modelInfo?.supportedGenerationMethods) &&
      modelInfo.supportedGenerationMethods.includes("generateContent");
  });
}

export async function generateText(
  config: ReturnType<typeof geminiConfig>,
  prompt: string,
  options: { verifyModel?: boolean; system?: string; schema?: Record<string, unknown>; maxTokens?: number } = {},
): Promise<string> {
  const { model, headers } = config;
  if (options.verifyModel !== false && !(await supportsGeneration(model, headers))) {
    throw new SmokeError("Gemini model metadata did not confirm generateContent support. Check the selected model.");
  }
  return request("Gemini", "text generation", `${geminiBase}/${model}:generateContent`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      systemInstruction: options.system ? { parts: [{ text: options.system }] } : undefined,
      generationConfig: {
        maxOutputTokens: options.maxTokens ?? 512,
        ...(options.schema ? { responseMimeType: "application/json", responseJsonSchema: options.schema } : {}),
      },
    }),
  }, async (response) => {
    const result = await response.json();
    const candidate = result?.candidates?.[0];
    const parts = candidate?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.flatMap((part: { text?: string; thought?: boolean } | null) =>
        !part?.thought && typeof part?.text === "string" ? [part.text] : []).join("").trim()
      : "";
    if (candidate?.finishReason !== "STOP" || !text) {
      throw new SmokeError("Gemini did not return a complete text answer. Check content filters and model availability.");
    }
    return text;
  });
}

export function cartesiaHeaders() {
  return {
    Authorization: `Bearer ${requireSetting("CARTESIA_API_KEY")}`,
    "Cartesia-Version": "2026-08-14",
  };
}

export function cartesiaVoice(): string {
  const voice = requireSetting("CARTESIA_VOICE_ID");
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(voice)) {
    throw new SmokeError("CARTESIA_VOICE_ID must be the voice UUID from the Cartesia dashboard.");
  }
  return voice;
}

function hasWavAudio(wav: Buffer): boolean {
  if (wav.length < 44 || wav.toString("ascii", 0, 4) !== "RIFF" ||
      wav.toString("ascii", 8, 12) !== "WAVE") return false;
  const end = wav.readUInt32LE(4) + 8;
  if (end > wav.length) return false;

  let hasFormat = false;
  for (let offset = 12; offset + 8 <= end;) {
    const chunk = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const next = offset + 8 + size;
    if (next > end) return false;
    if (chunk === "fmt " && size >= 16) hasFormat = true;
    if (chunk === "data" && hasFormat && size > 0) return true;
    offset = next + (size % 2);
  }
  return false;
}

export async function readFixture(): Promise<Buffer> {
  const fixture = await readFile(new URL("../fixtures/classroom-question.wav", import.meta.url))
    .catch(() => { throw new SmokeError("Could not read the bundled synthetic classroom WAV fixture."); });
  if (!hasWavAudio(fixture)) throw new SmokeError("The bundled fixture does not contain valid WAV audio.");
  return fixture;
}

export async function transcribe(headers: HeadersInit, audio: Buffer): Promise<string> {
  const transcript = await transcribeRecording(headers, audio, "audio/wav", "classroom-question.wav");
  if (!/\bfractions?\b/i.test(transcript) || !/\bhalf\b/i.test(transcript)) {
    throw new SmokeError("Cartesia transcript missed expected words from the synthetic fixture.");
  }
  return transcript;
}

export async function transcribeRecording(headers: HeadersInit, audio: Buffer, mime: string, filename: string, language: "en" | "te" | "hi" = "en"): Promise<string> {
  return (await transcribeSource(headers,audio,mime,filename,language,false)).transcript;
}

export function transcribeClassroomRecording(headers:HeadersInit,audio:Buffer,mime:string,filename:string,language:"en"|"te"|"hi") {
  return transcribeSource(headers,audio,mime,filename,language,true);
}

async function transcribeSource(headers:HeadersInit,audio:Buffer,mime:string,filename:string,language:"en"|"te"|"hi",timed:boolean) {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(audio)], { type: mime }), filename);
  form.set("model", sttModel);
  form.set("language", language);
  if(timed)form.set("timestamp_granularities[]","word");
  return request("Cartesia", "speech-to-text", `${cartesiaBase}/stt`, {
    method: "POST", headers, body: form,
  }, async (response) => {
    const result = await response.json();
    const transcript = typeof result?.text === "string" ? result.text.trim() : "";
    if (!transcript) throw new SmokeError("No speech was detected. Try recording again closer to the microphone.");
    const words=timed&&Array.isArray(result?.words)?result.words.slice(0,5000).flatMap((row:unknown)=>{
      if(!row||typeof row!=="object")return [];
      const {word,start,end}=row as Record<string,unknown>;
      return typeof word==="string"&&word.length>0&&word.length<=80&&typeof start==="number"&&typeof end==="number"&&
        Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>=start?[{word,start,end}]:[];
    }):[];
    return {transcript,words:words as {word:string;start:number;end:number}[]};
  });
}

export async function synthesize(
  headers: ReturnType<typeof cartesiaHeaders>,
  voice: string,
  transcript: string,
  speed?: number,
  language: "en" | "te" | "hi" = "en",
): Promise<Buffer> {
  return request("Cartesia", "text-to-speech", `${cartesiaBase}/tts/bytes`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      model_id: ttsModel,
      transcript,
      voice,
      language,
      ...(speed === undefined ? {} : { generation_config: { speed } }),
      output_format: { container: "wav", encoding: "pcm_s16le", sample_rate: 44100 },
    }),
  }, async (response) => {
    const wav = Buffer.from(await response.arrayBuffer());
    // Finalize unknown-length streaming WAV headers after the complete download.
    if (wav.length >= 44 && wav.toString("ascii", 0, 4) === "RIFF" &&
        wav.toString("ascii", 8, 12) === "WAVE" && wav.readUInt32LE(4) === 0xffffffff) {
      wav.writeUInt32LE(wav.length - 8, 4);
      for (let offset = 12; offset + 8 <= wav.length;) {
        const size = wav.readUInt32LE(offset + 4);
        if (wav.toString("ascii", offset, offset + 4) === "data" && size === 0xffffffff) {
          wav.writeUInt32LE(wav.length - offset - 8, offset + 4);
          break;
        }
        offset += 8 + size + (size % 2);
      }
    }
    if (!hasWavAudio(wav)) throw new SmokeError("Cartesia returned an incomplete or invalid WAV response.");
    return wav;
  });
}
