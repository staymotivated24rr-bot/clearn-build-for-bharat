import { mkdir, writeFile } from "node:fs/promises";
import { setting, SmokeError } from "./http.ts";
import {
  cartesiaHeaders, cartesiaVoice, geminiConfig, geminiModels, generateText,
  readFixture, sttModel, supportsGeneration, synthesize, transcribe, ttsModel,
} from "./providers.ts";

const lesson = "In a fictional classroom, explain why two fourths equal one half in two short, plain-English sentences for a ten-year-old. Include the words 'one half'.";

async function saveAudio(name: "cartesia-tts.wav" | "voice-reply.wav", wav: Buffer): Promise<void> {
  const directory = new URL("../artifacts/", import.meta.url);
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(new URL(name, directory), wav);
  } catch {
    throw new SmokeError("Could not save the WAV. Check write permissions for CLEARN's artifacts folder.");
  }
  console.log(`Saved artifacts/${name} (${wav.length} bytes).`);
}

function checkLesson(answer: string): void {
  if (!/\bone[ -]half\b/i.test(answer)) {
    throw new SmokeError("Gemini returned text but missed the expected phrase 'one half'.");
  }
}

async function main(mode: string): Promise<void> {
  switch (mode) {
    case "status": {
      const gemini = setting("GEMINI_API_KEY") ? "key set" : "disabled (missing GEMINI_API_KEY)";
      const cartesia = setting("CARTESIA_API_KEY") ? "key set" : "disabled (missing CARTESIA_API_KEY)";
      const voice = setting("CARTESIA_VOICE_ID") ? "voice set" : "missing CARTESIA_VOICE_ID";
      console.log("CLEARN Phase 1 is ready. Start runs a local configuration check.");
      console.log(`Gemini: ${gemini}. Cartesia: ${cartesia}, ${voice}.`);
      break;
    }
    case "models": {
      const { model, headers } = geminiConfig();
      for (const id of [model, ...geminiModels.filter((id) => id !== model)]) {
        try {
          if (!(await supportsGeneration(id, headers))) {
            throw new SmokeError("Model metadata did not advertise generateContent.");
          }
          console.log(`PASS Gemini model ${id}: advertises generateContent.`);
        } catch (error) {
          if (!(error instanceof SmokeError)) throw error;
          console.error(`FAIL Gemini model ${id}: ${error.message}`);
          process.exitCode = 1;
        }
      }
      break;
    }
    case "gemini": {
      const config = geminiConfig();
      const answer = await generateText(config, lesson);
      checkLesson(answer);
      console.log(`PASS Gemini ${config.model}: complete lesson reply (${answer.length} characters).`);
      break;
    }
    case "stt": {
      const transcript = await transcribe(cartesiaHeaders(), await readFixture());
      console.log(`PASS Cartesia STT ${sttModel}: expected words found (${transcript.length} characters).`);
      break;
    }
    case "tts": {
      const wav = await synthesize(cartesiaHeaders(), cartesiaVoice(), "Two fourths equal one half. Try folding a sheet of paper to see why.");
      await saveAudio("cartesia-tts.wav", wav);
      console.log(`PASS Cartesia TTS ${ttsModel}: WAV contains audio data.`);
      break;
    }
    case "voice": {
      const config = geminiConfig();
      const headers = cartesiaHeaders();
      const voice = cartesiaVoice();
      const transcript = await transcribe(headers, await readFixture());
      console.log(`PASS voice STT: expected words found (${transcript.length} characters).`);
      const answer = await generateText(config, `Answer this fictional classroom question in two short, plain-English sentences for a ten-year-old. Include the words 'one half'.\n\nQuestion: ${transcript}`);
      checkLesson(answer);
      console.log(`PASS voice Gemini: complete lesson reply (${answer.length} characters).`);
      const wav = await synthesize(headers, voice, answer);
      await saveAudio("voice-reply.wav", wav);
      console.log("PASS voice TTS: WAV contains audio data.");
      console.log("PASS voice integration: synthetic question → transcript → Gemini reply → Cartesia WAV.");
      break;
    }
    default:
      throw new SmokeError("Unknown command. See the README for available npm scripts.");
  }
}

main(process.argv[2] ?? "status").catch((error: unknown) => {
  // Never print raw provider errors, response text, headers, or configuration values.
  console.error(`FAIL: ${error instanceof SmokeError ? error.message : "Unexpected error while running the check."}`);
  process.exitCode = 1;
});
