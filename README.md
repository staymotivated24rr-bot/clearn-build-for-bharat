# CLEARN

**One Lesson. Four Voices. Learning That Lasts.**

CLEARN is a voice-first inclusive education prototype for the Wispr Flow × Scaler School of Technology Build for Bharat hackathon.

## The classroom problem

When a learner misses class or needs to hear an explanation again, a worksheet can leave out how the teacher explained the idea. A correct quiz answer also gives limited evidence about the learner's reasoning. CLEARN turns a teacher's spoken lesson into a reviewed transcript that students can revisit, question, and use to practise explaining a concept in their own words.

| Role | What they can do |
| --- | --- |
| Teacher | Record and publish lessons, manage attendance, reply to families, and inspect private teaching evidence. |
| Student | Recover a missed class, search by voice or text, ask for a transcript-grounded explanation, and submit a spoken or typed conceptual answer for formative feedback. |
| Parent | See the linked child's missed lessons and formative feedback, and exchange voice messages with the teacher. |
| Education officer | Review school-level catch-up needs, curriculum evidence, and provisional Teaching Intelligence reports and notifications. |

Parent–teacher conversations support English, Telugu and Hindi recording, translation and playback when the corresponding providers are configured. The existing classroom transcription, tutoring and voice-query routes use English. Teaching Intelligence adds private, provisional reports with evidence and human review. AI feedback on student answers is formative.

## Start the judge demo

From the repository root, run this with Docker and Compose 2.24 or later installed. This version supports the optional environment file used by the project. [Docker Compose environment files](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/)

```powershell
docker compose up
```

Open [http://localhost:3000](http://localhost:3000). Choose a role on the sign-in page. Your first run seeds a fictional school with published lessons, attendance and sample videos. The judge walkthrough works without API keys, an environment file or registration.

To run directly, use Node.js 24.12 or later in the 24.x release line.

```powershell
npm start
```

The status indicator shows which services are available. The app has no third-party runtime dependencies.

| Role | Fictional ID | Demo password |
| --- | --- | --- |
| Student | STU1001 | Demo1234 |
| Teacher | TCH1001 | Demo1234 |
| Parent | PAR1001 | Demo1234 |
| Education Officer | EDO1001 | Demo1234 |

These public demonstration credentials open a shared local fictional school. Use only fictional classroom material. Select **Profile → Sign out** to change roles.

## Three-minute walkthrough without keys

1. Choose **Student → Missed Classes** and open the sample fractions lesson. Select **Ask for an explanation**. Type “Why are two fourths and one half equal?” and choose **Find transcript excerpts**. Open **Video Library** and play **Two fourths and one half**.
2. Switch to **Teacher → Lesson Studio**. Choose **Class 6** and **Mathematics**, add a title and topic, and paste the fictional script below into **Lesson transcript**. Publish it. Open **Attendance**, select the lesson, and mark Asha absent. The student’s **Missed Classes** and the parent’s linked-child view now show the new lesson.
3. Switch to **Education Officer → School Insights**. Ask “Show me mathematics transcript evidence” and expand **Show transcript evidence**. Ask “Show me Hindi transcript evidence” to see how CLEARN handles a lack of sources. The counts, attendance and curriculum examples are fictional.

With the optional providers enabled, **Test My Understanding** asks learners to explain their reasoning and saves provisional feedback for review. A student can review and correct their transcription before submitting it.

## Voice-enabled walkthrough

1. Sign in as **Teacher**. In **Lesson Studio**, select Class 6 and Mathematics. Enter a title, the topic Fractions, and a date. Read the fictional script below into the microphone. Stop, play or discard the clip, and select **Transcribe recording**. Correct the transcript, generate a summary, and publish. In **Attendance**, select the new session, mark Asha absent, and save. Transcription runs on the completed clip after you select **Transcribe recording**.
2. Sign in as **Student**. Open **Missed Classes** and check that the new lesson appears. The preloaded sample absence is labelled. On **Home**, record “Show me a video about fractions” and transcribe it. Play **Two fourths and one half** in the video library. Open your class lesson and record “Why are two fourths and one half equal?” Review the question, submit it, and inspect the transcript excerpts next to the answer.
3. In **Test My Understanding**, choose the lesson and prepare the questions. Listen to a prompt, record a response, correct the transcription, and submit. Read the feedback and move to the next item or retry. **My Progress** shows saved attempts. In **My Lessons**, record feedback under **How did this lesson go?**.
4. Return as **Teacher**, open **Class Insights**, and inspect the learning indicators and feedback themes. In **Manage Videos**, you can add a permitted direct HTTPS video link and review it before approval. To create a narrated lesson, select the published fractions transcript and generate it. Play the scenes, check their source passages, and approve the resource after review. Students can then open it in **Video Library**.
5. Sign in as **Parent** to view the linked student’s progress, attempts and missed lessons. Select **Message Meera**, record a question, review its transcript and send. As **Teacher**, open **Parent Inbox** to record a reply and optionally resolve the conversation. Back as **Parent**, play the actual teacher recording.
6. Sign in as **Education Officer**. Try “Show me the mathematics transcript evidence” or “How many students need help catching up?” by voice or text. Inspect the supporting passages and sample sizes. The initial curriculum plan is illustrative. You can add a class concept and evidence terms from the same dashboard.

### Parent–teacher translation

1. In **Conversations**, save a **Preferred message language**. CLEARN remembers it for this account and uses it when opening a conversation. Each recording and each translation can use a different language.
2. As **Parent**, open a conversation with the assigned teacher, select **Telugu** under **Recording language**, and record a fictional classroom question. Select **Transcribe recording**, review names, dates and lesson details, and send. For a recording with mixed languages, select **Mixed languages** and type the transcript.
3. As **Teacher**, open **Parent Inbox** and play the **Original recording**. Choose **English** under **Translation language** and select **Translate message**. Select **Generate translated audio** to hear the result. Record and send an English reply. Back as **Parent**, translate that reply into Telugu. Hindi works through the same controls.

Cartesia transcribes selected single-language recordings. Gemini translates the reviewed text when requested. Cartesia generates the separately labelled AI-translated audio when requested. Previously generated translations and audio can be reopened by the same conversation participants without another provider call. Check important details against the original recording. Live language accuracy and pronunciation need native-speaker review.

The write-enabled key-free demo can still record, send and play original messages by using a typed transcript. The restricted read-only demo disables conversation changes and all provider calls.

**Fictional teacher script.** Today we are learning equivalent fractions. A fraction describes equal parts of a whole. The denominator tells us how many equal parts make the whole. The numerator tells us how many parts we have. Fold a sheet of paper into four equal parts and shade two. Fold an identical sheet into two equal parts and shade one. The shaded amounts are equal, so two fourths and one half are equivalent.

Record only fictional material and only with consent. Cartesia receives recordings for transcription. Classroom audio and ordinary student-question recordings are discarded after transcription. Voice messages keep the original recording for conversation participants.

## Optional API configuration

Copy `.env.example` to `.env.local` and fill in the values privately. The browser receives only service capability flags. Docker Compose reads `.env.local` at runtime if it exists.

| Setting | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server access to Gemini text generation |
| `GEMINI_MODEL` | Defaults to `gemini-3.5-flash-lite`. The optional `gemini-3.1-flash-lite` is selected explicitly. |
| `CARTESIA_API_KEY` | Server access to transcription and speech synthesis |
| `CARTESIA_VOICE_ID` | Cartesia stock voice UUID for English narration |

Compose binds to `127.0.0.1:3000` and stores SQLite in its project-scoped `classroom` volume. For a key-free run alongside a local configuration, set `CLEARN_ENV_FILE` to a filename that does not exist and choose an unused `CLEARN_PORT`. Use `docker compose down` to stop the project and retain its data.

The first Phase 3 startup creates a consistent SQLite backup at `data/clearn.sqlite.phase2.bak` for an existing Phase 2 database. Lesson and question rows stay in place. Legacy Phase 2 lessons are assigned to the fictional school and teacher. Legacy anonymous questions are assigned to the fictional demo student and remain subject to class checks. Runtime data and backup files are ignored by Git and Docker.

## Restricted read-only preview

Start a separate preview on port 3001. From PowerShell, run the following commands.

```powershell
$env:CLEARN_ENV_FILE='.env.demo-absent'
$env:CLEARN_PORT='3001'
docker compose -p clearn-preview run --rm --service-ports -e CLEARN_READ_ONLY=1 clearn
```

From a POSIX shell, run the following command.

```sh
CLEARN_ENV_FILE=.env.demo-absent CLEARN_PORT=3001 docker compose -p clearn-preview run --rm --service-ports -e CLEARN_READ_ONLY=1 clearn
```

Stop the foreground preview with Ctrl+C. Use `docker compose -p clearn-preview down` to remove its network. In PowerShell, clear the temporary variables before a write-enabled run.

```powershell
Remove-Item Env:CLEARN_ENV_FILE, Env:CLEARN_PORT
```

For a direct Node.js start, use the same read-only switch and set `PORT` for the application.

```powershell
$env:CLEARN_READ_ONLY='1'
$env:PORT='3001'
npm start
```

Open [http://localhost:3001](http://localhost:3001). The server uses a fresh in-memory set of fictional samples and a separate session cookie per browser context. Sessions expire within one hour and disappear on restart. Browse roles, play the sample videos and run text searches. Questions stay on the current page. Provider calls, recordings, uploads and classroom changes are disabled by the server. Use separate browser profiles when viewing both ports concurrently because localhost cookies are shared across ports.

The write-enabled local demo uses one school across all four accounts and stays on loopback.

### Public read-only hosting on Render

Use the repository `Dockerfile` and configure these environment variables on the Render web service.

```dotenv
HOST=0.0.0.0
CLEARN_READ_ONLY=1
CLEARN_PUBLIC_HOST=clearn-build-for-bharat.onrender.com
```

Use Render’s assigned `PORT`. Set `CLEARN_PUBLIC_HOST` to the exact bare hostname of the HTTPS URL. Schemes, ports, paths, wildcards and multiple hosts are invalid. Leave provider keys and persistent disks unconfigured for this fictional preview. For the assigned `onrender.com` hostname, `/` can serve as the HTTP health-check path. [Render web services](https://render.com/docs/web-services#port-binding) · [Render health checks](https://render.com/docs/health-checks#http-health-checks-web-services-only)

CLEARN accepts the public hostname only in read-only mode. It checks the request’s actual `Host` header. Render handles HTTPS, and public sign-in, sign-out and other POST or PUT actions require the matching HTTPS `Origin`. Public session cookies are host-only and use `Secure`, `HttpOnly` and `SameSite=Strict`. The preview seeds fictional in-memory data, disables provider calls and blocks recordings, uploads and classroom changes.

After deploying, open the HTTPS URL directly and try all four demo shortcuts. In **Education Officer → NCERT Evaluation**, open a fictional report and its supporting evidence. Verify the status shows read-only capabilities and that classroom writes are unavailable. Local `docker compose up` continues to bind to loopback.

### Judge walkthrough for the fictional previews

1. Open **Parent → Family Learning** or **Teacher → Parent Inbox**. Choose **Understanding equivalent fractions**, **Catching up after an absence**, or **Following learning progress**. Each conversation pairs an original-language message with a prepared, reviewed translation. English, Telugu and Hindi clips were synthesized offline with eSpeak NG and bundled as WAV files. The player labels original-language and translated playback separately. All participants and outcomes are fictional. [eSpeak NG language support](https://github.com/espeak-ng/espeak-ng/blob/master/docs/languages.md)
2. In **Teacher → Attendance**, switch between the fractions and water-cycle sessions. The totals and status badges come from the selected session’s stored roster. Attendance percentages use present students divided by the number of students with a recorded mark. The **Student → Missed Classes**, **Parent → Family Learning** and **Education Officer → School Insights** views use those same sample absence records.
3. In **Education Officer → NCERT Evaluation**, open **Lesson Rubric and Thresholds**. Review the configured weights, school policy target, alert thresholds and evidence requirements. Open a fictional report to compare academic quality, reviewed language evidence and combined ratings. Estimates use transcript words, and reviewed results use eligible speaking time. All ratings are provisional.

The demo clips illustrate playback and translation labels. Listening quality and native-speaker pronunciation vary by synthetic voice. Message creation, recording, uploads, live translation and attendance or rubric edits require the local workflow.

## Teaching Intelligence

In the **read-only preview**, sign in as **Education Officer → Teaching Intelligence**. Choose **Class 6 → Mathematics**, retain the default dates, and inspect a teacher report, language distribution, scheduled curriculum, private comparisons and notifications. The view uses a separate in-memory database of fictional lessons and stored attempts. Language intervals and rubric inputs are synthetic. CLEARN calculates the resulting ratings, gaps and notifications. In the teacher role, **My Teaching Insights** displays only that teacher's report.

In the write-enabled app, use fictional classroom materials and follow this review flow.

1. In **Scheduled Curriculum**, save concepts with a chapter, topic, expected date and evidence cues. Reuse the same chapter, topic and concept to update an entry. Scope the report to the relevant class, subject and period. Exact excerpts show the cue matches. No evidence can mean the transcript is incomplete.
2. Publish a fictional lesson. In **My Teaching Insights → Inspect lesson evidence**, attach a consented original WAV of up to two minutes. Enter non-overlapping `start,end,label` intervals such as `0,30,en`. Use `te`, `hi`, `other`, `student`, `noise`, or `uncertain` as needed. An officer listens to the WAV and confirms the intervals. The language report calculates shares from those reviewed clips.
3. With Gemini configured, select **Suggest rubric observations**. CLEARN accepts only known rubric checks with exact quotes from the current transcript. Review the quoted context and the AI's suggested interpretation. Teachers can correct the report transcript, add context, or ask for a human review. Report corrections keep the student-facing publication intact and invalidate older rubric evidence.
4. As **Education Officer**, configure the proposed school policy and factor weights. Enter an educational exception when confirming a recording to omit it from the English target calculation. Review repeated support or recognition notifications, then acknowledge, investigate, dismiss or resolve them. Record a human review against the current report. Changes to evidence or policy invalidate that review.
5. Enter an academic question or use the officer's microphone with Cartesia configured. The assistant searches the authorised reports for the currently selected class, subject and period. Try “Which teachers meet our English usage target?” or “Which planned curriculum concepts are not evidenced?”

**How the ratings work.** The default weights are conceptual clarity 25%, syllabus coverage 25%, English usage 15%, real-world examples 15%, student understanding 15%, and lesson structure 5%. Qualitative ratings use supported checks divided by evidenced checks, on a 0–10 scale. CLEARN needs observations for at least half the checks on each of at least two lessons. Curriculum rating uses full cue matches and half credit for partial matches against scheduled concepts when there is positive evidence. The English factor compares classified English duration with the configured target across at least two qualifying non-exempt recordings. Student understanding uses the latest rated response per learner, lesson and question, with at least five learners across two lessons. Attendance and participation affect interpretation. A weighted overall rating requires evidence for the essential factors and the enabled weights. A private comparison requires at least five fully analysed lessons and sufficiently similar lesson and learner sample sizes.

**How language percentages work.** The numerator is classified teacher speech in the chosen language. The denominator is classified teacher speech across all languages. The report lists student speech, silence and noise separately from uncertain or unlabelled time. It shows a percentage only with at least 15 seconds of classified teacher speech and at least 80% coverage of potentially relevant audio. The English target defaults to 60% as a proposed school policy. The demo uses synthetic timestamps. Automatic mixed-language measurement, live classroom classification accuracy and inter-reviewer reliability are unverified. [Cartesia batch transcription](https://docs.cartesia.ai/api-reference/stt/transcribe) · [Gemini audio](https://ai.google.dev/gemini-api/docs/audio)

**How the pieces fit together.** The browser sends a consented recording, correction or selected report filters to the server. The server checks who is signed in and what they can access, then reads scoped SQLite records. Gemini may suggest transcript observations. TypeScript validates the quotes and computes the report. The browser simply displays the result and linked evidence. Ratings stay provisional and never trigger employment, pay, promotion or disciplinary actions.

## NCERT Class 7 Science lesson evaluation

Open **Teacher → NCERT Evaluation** beside Lesson Studio, or **Education Officer → NCERT Evaluation**. The library imports 95 independently written objectives and printed page references across all 12 chapters. CLEARN has no official NCERT endorsement. See the [curriculum import report](CURRICULUM_IMPORT.md).

1. Choose Chapter 3 and select the objectives for one scheduled class. Give the lesson a date and mark short clips as excerpts. Save a new plan for each later session. The report shows earlier evidence and other scheduled objectives separately.
2. Paste a reviewed English, Telugu, Hindi or mixed-language original transcript, or choose a UTF-8 `.txt` file. To use audio, first save the plan, then record or upload a consented WAV, WebM, Ogg or MP4 under 8 MB. Save the original. Select the spoken language and request transcription from Cartesia. Review the draft and its word timestamps before saving. For mixed speech, listen and enter the corrected original wording manually. Automated code-switch recognition is unverified.
3. For a lesson with attached audio, compare the transcript with the original recording and confirm it before selecting **Generate lesson evaluation**. Flag material uncertainty about negation, terms or numbers to withhold academic scoring and request officer review. Gemini reviews numbered original transcript segments and the selected curriculum notes. CLEARN retrieves exact quotations by segment ID and shows English renditions alongside them. Editing the transcript requires another confirmation for audio-backed lessons and supersedes earlier notifications.
4. As **Education Officer**, open the individual report or its notification. With no usable reviewed audio result, the report shows a transcript word estimate when enough words can be classified. For a reviewed measurement of speaking time, listen to a consented original WAV and enter intervals as `start,end,label`. The WAV can be up to two minutes for review. Use `en`, `te`, `hi`, `student`, `noise`, or `uncertain`. Confirm the original before recording an educational exception or a human review.
5. Filter by teacher, chapter, date, topic, rating or review status. The school comes from the signed-in account and the view is scoped to Class 7 Science. Ask “Which lessons require academic review?” by text or voice. The reply uses scoped stored records and links back to reports.

The lesson rubric defaults to **30% scheduled coverage, 30% scientific accuracy and clarity, 15% English policy, 15% practical applications, and 10% structure**. Officers can configure weights and review thresholds. Full objectives earn 1 point, partial objectives 0.5, and not-evidenced or contradicted objectives zero. The denominator is the number of applicable scheduled objectives, with uncertain objectives listed separately. A share above 20% uncertain withholds the coverage factor. Academic quality has its own score from the non-language factors. Lack of student attempts has no effect on individual lesson quality.

The proposed 60% school English target is configurable. **Generate lesson evaluation** also classifies words from the original transcript when a usable reviewed audio result is absent. Gemini labels numbered English, Telugu, Hindi or unknown words in context, including identifiable Romanised speech. CLEARN validates word indices and calculates percentages from all words, including the unknown words. It requires at least 20 words and 80% classified coverage before estimating policy. If the unknown words could swing the result across the target, the outcome is **Estimated uncertain**. Without usable Gemini labels, the Unicode fallback shows a Telugu-script hint and leaves other scripts unknown for policy purposes. Select **Generate lesson evaluation** on an existing report to add the estimate without replacing its academic assessment.

The **estimated combined rating** uses the same rubric and a word-based policy score. The report shows it separately from the reviewed policy and combined rating. A below-target estimate requests verification. A below-target reviewed measurement requests policy review. Reviewed audio measures eligible teacher speech and excludes intervals marked student speech or noise. Educational exceptions suppress language-policy scoring and alerts. Academic, curriculum and scientific review requests have independent triggers. No employment action is automated. [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output)

For a quick manual check, open the read-only preview and inspect the fictional excellent lesson, poor English-only lesson, and strong bilingual lesson. Compare academic quality with the English-policy result and open an alert's exact evidence. The preview uses synthetic time intervals, runs without keys, and can be reset by restarting. See [Phase 4.3 verification](VERIFICATION.md) for the controlled and live comparisons.

### Final judge walkthrough

1. In the key-free main app, sign in as **Teacher** and publish the fictional fractions transcript. Mark a fictional absence in **Attendance**. As **Student**, open it under **Missed Classes**, use transcript search to see the quoted explanation, and play the bundled sample in **Video Library**.
2. With configured providers, record a question in **Ask a Doubt**, listen to the grounded response, then try **Test My Understanding**. Review and correct transcriptions before submission. The language model suggestions are formative and require review.
3. In **Parent** and **Teacher → Parent Inbox**, exchange an original message. Choose a saved receiving language and request the translated text or separately labelled AI audio with providers configured. Mixed-language recordings support a typed original transcript.
4. Start the [key-free read-only preview](#restricted-read-only-preview). Open **Education Officer → NCERT Evaluation** and compare the fictional excellent English, strong bilingual and poor English-only reports. Open the exact transcript and printed-page references from a notification. The fixture scores use controlled judgments and synthetic reviewed intervals.
5. With Gemini configured, use **Teacher → NCERT Evaluation → Generate lesson evaluation** on a fictional Class 7 Science transcript. In the officer report, inspect the **Transcript language estimate**. A below-target word estimate requests human verification. Reviewed policy results remain withheld without sufficient reviewed audio evidence.

Automatic mixed-language speaking-duration measurement remains unverified. Live speech spot checks missed scientific terminology, and one English-to-Telugu translation probe was rejected. Native-speaker speech and translation accuracy are incompletely verified. The multilingual fairness comparison used a small set of fictional lessons. [Release verification](VERIFICATION.md) · [Publication inventory](PUBLICATION_MANIFEST.md)

## How it works

```mermaid
flowchart LR
    Browser["Four role dashboards<br/>Microphone, text and playback"]
    Server["Node.js and TypeScript<br/>Sessions, role checks and HTTP API"]
    Store[("SQLite<br/>Lessons, attendance, attempts and media")]
    Cartesia["Cartesia<br/>Speech-to-text and narration"]
    Gemini["Gemini<br/>Summaries, answers, rubrics and scene plans"]
    Browser -->|Reviewed recordings and role requests| Server
    Server -->|Scoped lessons, feedback and audio| Browser
    Server <-->|Fictional samples and scoped records| Store
    Server -.->|Optional server-side requests| Cartesia
    Server -.->|Optional server-side requests| Gemini
```

- **Voice and transcripts.** The HTML, CSS and JavaScript client uses the browser's MediaRecorder and native playback controls. Transcription starts after the user reviews a completed recording and asks Cartesia to transcribe it. Users can edit the result before publishing or submitting it.
- **Catch-up and assessment.** The TypeScript HTTP server uses Node.js 24 and built-in `node:sqlite`. CLEARN connects class attendance to a teacher's published lesson and retrieves passages for questions. It checks citation IDs and verbatim answer excerpts. Gemini can prepare three rubric-backed questions per lesson revision and evaluate the learner's reviewed answer. The resulting indicators are formative.
- **School evidence.** School insights use fixed queries for authorised classes, attendance, curriculum terms and aggregate feedback. Missing evidence can reflect limited transcript or assessment coverage.
- **Narrated resources.** The generated fractions example is a 76-second browser lesson with four timed scenes, stored WAV narration, diagrams, scene transcripts and source passages. A teacher reviews a generated resource before class access. The release bundles two separate prerecorded MP4s for fractions and the water cycle. A clean database can play those samples. It can generate and cache new narrated resources when both optional providers are configured.

## Security and privacy

- The server checks roles, school and class membership, and family links. It uses parameterised SQLite queries, an HttpOnly SameSite session cookie, and hashed passwords and session tokens. Local sessions expire after eight hours, or within one hour in read-only mode.
- Provider keys stay in the ignored local environment file or the server environment. The Docker build context allows only the copied application files and the synthetic fixture. The read-only preview uses in-memory fictional data and disables provider calls even when keys are configured.
- Use fictional material and obtain consent before recording. Cartesia receives audio when a participant asks to transcribe it and translated text when they request speech. Gemini receives the reviewed text when a participant asks for translation. Voice messages keep the original audio and reviewed text, plus any requested translations, for scoped conversation participants. SQLite and its backups are local and excluded from Git and Docker build inputs.
- The write-enabled app is designed for loopback use with shared demo credentials and process-local quotas. Public hosting requires the restricted read-only settings and an HTTPS endpoint. [Public read-only hosting](#public-read-only-hosting-on-render)

## Development checks

```powershell
npm ci
npm run check
npm test
```

The local automated suite covers authentication, record scope, lesson persistence, media access, citation validation and the read-only preview. The following commands send fictional inputs to the configured providers and may consume quota.

```powershell
npm run test:gemini:models
npm run test:gemini
npm run test:stt
npm run test:tts
npm run test:voice
```

See the [final verification report](VERIFICATION.md) for the release scope, browser and provider results, and manual checks. The [submission checklist](HACKATHON_READINESS.md) records what is ready for judging.

## Design system

The local premium UI uses dark surfaces, purple navigation and lesson markers, and green raised controls for primary actions. [The shared stylesheet](public/styles.css) defines colours, radii, spacing, focus rings and touch targets as reusable CSS variables. The app serves DM Sans and IBM Plex Mono locally with system fallbacks, so it can render offline.

The four demo shortcuts work from the sign-in page. The dashboards reuse the same navigation, voice controls and evidence styling. Practice progress shows the current question or scene. Officer charts show counts from existing assessment records. Parent revision topics come from the linked learner’s recent feedback.

## Prototype limits

- Parent–teacher messaging supports English, Telugu and Hindi. Mixed-language recordings use a manually reviewed transcript. Classroom voice workflows use English. Physical microphone quality, pronunciation and accent handling require manual testing.
- Keyword retrieval and coverage checks can miss paraphrases. Valid references do not establish that every generated sentence is correct. Teachers should review generated lessons and consequential learning decisions.
- Browser recording has time limits. The server validates container markers and file sizes and measures the WAV duration. The server does not independently measure every WebM, Ogg and MP4 recording’s duration.
- The video library supports local MP4 samples and teacher-approved direct HTTPS videos. An external video may be blocked by its host.
- Playback completion, questions and assessment attempts are activity signals. Assessment indicators are provisional. An answer with insufficient evidence does not count as a misconception.
- The live local demo uses process-local sign-in, session and provider request limits. The read-only preview makes zero provider calls and supports the configured HTTPS hostname.
- The release demonstrates fictional learning activities. It has no measured educational outcomes. The generated lesson player shows scene transcripts. Word-timed captions are unavailable.

## Credits

- The fractions and water-cycle lessons, diagrams and bundled MP4s were prepared for the CLEARN demo. The bundled WAV is a synthetic English classroom question used for tests. The classroom banner was created with OpenAI ImageGen.
- The two font files are distributed under the SIL Open Font License 1.1. [DM Sans license](public/fonts/dm-sans-OFL.txt) and [IBM Plex Mono license](public/fonts/ibm-plex-mono-OFL.txt).
- The runtime uses Node.js and its bundled SQLite bindings. Development packages are TypeScript (Apache-2.0), `@types/node` (MIT), and its transitive `undici-types` package (MIT). The versions and declared licenses are recorded in [package-lock.json](package-lock.json).

## API documentation

- [Node.js SQLite](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html)
- [Gemini structured output](https://aistudio.google.com/docs/structured-output)
- [Cartesia batch transcription](https://docs.cartesia.ai/api-reference/stt/transcribe) and [speech synthesis](https://docs.cartesia.ai/api-reference/tts/bytes)
