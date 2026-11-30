# CLEARN verification

## Judge preview demonstration update · 30 November 2026, IST

Recovery checkpoint `b7a4cae6ca638bb9e9e3c1a9923553584144161f` is preserved. Before screenshots reproduced the empty family inboxes, the empty water-cycle roster and the policy-only rubric card. The updated preview was tested behind a local HTTPS proxy that used the configured public hostname. Render was outside this verification. [Fictional judge walkthrough](README.md#judge-walkthrough-for-the-fictional-previews)

| Check | Result | Evidence |
| --- | --- | --- |
| Type and regression checks | **PASS** | `npm run check` and `npm test`. **23 passed, 0 failed, 0 skipped**, including the 20 existing tests. The older isolation test now checks that the three fictional threads appear and that the local conversation and its audio still return 404. |
| Family conversations and audio | **PASS** | The same three fictional threads, original transcripts and reviewed translations appeared in both accounts. Chrome decoded all 12 offline-generated WAVs and advanced their playheads. HTTP tests verified protected byte-range responses, rejection of unrelated participants, blocked sends and translation writes, and zero outbound provider calls. Native-speaker pronunciation quality was outside this test. |
| Attendance | **PASS** | Chrome switched between fractions (2 present, 1 absent, 67% of 3 marked) and water cycle (1 present, 1 absent, 1 unmarked, 50% of 2 marked). Student and Parent showed the same missed fractions lesson, and School Insights showed two sample absences. Read-only attendance edits were blocked. |
| Rubric and thresholds | **PASS** | The officer read the five weights, school English target and review thresholds in the preview. Tests checked both the defaults and a changed local configuration. The preview has no rubric edit control and rejects policy writes. The scoring rules are unchanged. |
| Browser and HTTPS | **PASS** | All four roles signed in at 1440 px and 390 px with no horizontal overflow. The local TLS proxy observed the configured Host and matching HTTPS origin. Chrome stored host-only `Secure`, `HttpOnly`, and `SameSite=Strict` cookies. Screenshots were captured before and after. |
| Clean Docker and local app | **PASS** | Key-free `docker compose up` ran from a fresh Git archive with no environment file or existing database. All four roles worked, sample media played and classroom data survived a restart in the disposable Compose volume. The separate Render-style preview had no mounted data and logged zero provider calls. The existing loopback app resumed with its API capabilities and the local preview stayed read-only. |
| Release and secret audit | **PASS · scoped** | The 74 tracked files and local Git objects passed the credential, media metadata and private-path audit. The effective Docker context contained 59 runtime files, including exactly 12 family WAVs, and excluded all six restricted-path canaries. Configured key bytes were absent from sampled frontend responses, image files and history, runtime settings and logs. Audio was generated offline with eSpeak NG. No paid service was activated. |

## Public read-only hosting fix · 30 November 2026, IST

The fix follows recovery checkpoint `1ebfc1d17b616f1bc980c3ff1ec0846e358c132e`. The checkout was tested against the Render-style setup in which an HTTPS proxy forwards HTTP to the app. The Render service itself was outside this verification. [Public hosting configuration and smoke test](README.md#public-read-only-hosting-on-render)

| Gate | Result | Observed evidence |
| --- | --- | --- |
| Existing and new automated checks | **PASS** | `npm run check` and `npm test`. **20 passed, 0 failed, 0 skipped**, including the 17 existing tests. The new HTTP cases exercised loopback hosts, the configured public host, malformed and duplicate hosts, forwarded-host spoofing, public host rejection in write-enabled mode, missing or unapproved origins, and secure sign-in and sign-out cookies. |
| Docker and actual HTTPS browser sign-in | **PASS** | Default key-free `docker compose up` returned HTTP 200 on loopback and 403 for the public hostname. A separate Docker container used the Render hostname and a loopback TLS proxy. Chrome sent the correct HTTPS origin, opened all four dashboards, and stored host-only `Secure`, `HttpOnly` and `SameSite=Strict` session cookies. |
| Read-only and privacy restrictions | **PASS** | The browser received 403 for classroom changes and uploads. The automated test observed zero outbound provider calls. The Docker preview logged zero provider requests with test settings present and had no database or recording volume mounted. The tracked-file and local Git object audit reported no secret or private-data findings. |

The public app requires `CLEARN_READ_ONLY=1`, a bare `CLEARN_PUBLIC_HOST` matching the browser hostname, and HTTPS at the edge. The existing write-enabled Compose setup remains loopback-only.

## Final submission release · 30 November 2026, IST

This release integrates the supplied classroom banner with the verified application and automatic transcript language estimation. The publication target is public `main`, a fast-forward from premium UI checkpoint `281a947`. All earlier release checkpoints remain in the commit ancestry. [Publication inventory](PUBLICATION_MANIFEST.md)

| Gate | Result | Evidence |
| --- | --- | --- |
| TypeScript, browser syntax and regressions | **PASS** | `npm run check` and `npm test` completed successfully. **17 tests passed, 0 failed and 0 skipped**. |
| Homepage and access | **PASS** | Chrome decoded and displayed the exact supplied 1672 × 941 PNG at 1440 px and 390 px without page overflow. All four fictional accounts opened their dashboards. The officer could access all 12 NCERT chapters and 95 independently written objectives. |
| Transcript language and officer notifications | **PASS** | The controlled tests checked threshold boundaries, unknown words, short evidence and officer verification requests. The final browser check also inspected three existing fictional local evaluations, confirmed the two word-based estimates and found the four expected officer notifications. The local records and transcripts are excluded from the release. |
| Clean Docker startup and preview | **PASS** | The staged archive built and ran with a new volume and no API keys, environment file or local database. The four demo accounts worked. Bundled media loaded, missing provider actions failed gracefully, and a fictional lesson, attendance and question history persisted after restart. The separate restricted preview refused write and provider routes and logged zero provider requests. |
| Secret and asset audit | **PASS · scoped** | Checked the Git index and local Git objects, PNG metadata, excluded paths, Docker build and runtime files, Docker image history, logs and sampled frontend responses. The audit reported zero findings for credentials, local session data and private or restricted release materials. |
| File inventory and source count | **PASS** | The manifest matches all **61 tracked files**. The runtime count is **5,256 nonblank, non-comment lines** across 30 TypeScript and JavaScript files (5,445 physical lines). |

For the judge flow, run `docker compose up` from the published files and open the four role shortcuts. Start the separate restricted preview to inspect fictional NCERT reports without provider calls. [Judge walkthrough](README.md#final-judge-walkthrough)

## Classroom language estimate correction · 30 November 2026, IST

The local correction preserves `7b20d79` as its parent and recovery checkpoint. It stores language labels separately from lesson revisions and academic observations. The database snapshot passed SQLite integrity checking. The existing circuit lesson, its transcript revisions and its academic observations matched the snapshot after the live run.

| Check | Result | Observed evidence |
| --- | --- | --- |
| Type and regression checks | **PASS** | `npm run check` and `npm test`. **17 passed, 0 failed, 0 skipped**, including all 16 earlier tests. Controlled classifications cover English, Telugu and Hindi alone, 70/20/10 and 60/20/20 mixes, below target, Romanised words, ambiguous or missing labels, and exceptions. The HTTP workflow covers missing timestamps, reviewed corrections, distinct verification and policy alerts, deduplication and persistence across restart. |
| Existing circuit lesson | **PASS · live Gemini text** | The original transcript had 222 words. The model labelled 173 English, 30 Telugu, 19 Hindi and zero unknown. CLEARN calculated **77.93% English, 13.51% Telugu and 8.56% Hindi**. English met the proposed 60% target on the word estimate, and the estimated combined rating was **8.90/10**. Academic quality stayed **8.71/10**, scheduled coverage stayed **100%**, and no alerts appeared for the lesson. Reviewed policy and combined ratings were withheld because the lesson has no audio. |
| Browser and clean Docker | **PASS** | Chrome displayed the live result in the desktop teacher and mobile officer reports. A clean Compose build without API keys, an environment file or an existing database opened all four demo dashboards. A separate read-only container with fictional provider settings served the sample reports, refused evaluation writes and logged zero provider requests. |
| Automatic audio duration | **FAIL · insufficient evidence for release** | A live synthetic three-language circuit clip used known language boundaries and one-second pauses. Cartesia batch returned 39 word timestamps, with no per-word language or speaker labels. With English selected, it returned no Telugu or Devanagari script. The configured Gemini model correctly identified all three isolated language blocks within 0.24 seconds of their known clip boundaries on this sample. Separation of teacher and student speech and robust code-switch timing are unverified. CLEARN therefore retains reviewed intervals for duration and uses the original transcript for automatic estimates. [Cartesia batch STT](https://docs.cartesia.ai/examples/stt-transcribe) · [Gemini audio understanding](https://ai.google.dev/gemini-api/docs/audio) |

## Final local release verification · 30 November 2026, IST

The candidate follows `d73fb9e` on `clearn-ncert-evaluation`. The verification used fictional lessons and a disposable copy of the local SQLite database. Public `main` was read anonymously at `281a947b3d3dd0199bae8bdd934a2e7808378193`. See the [exact publication manifest](PUBLICATION_MANIFEST.md) and [judge walkthrough](README.md#final-judge-walkthrough).

| Check | Result | Observed evidence |
| --- | --- | --- |
| Automated regression | **PASS** | `npm run check` and `npm test`. The 16 tests cover the existing application and the new regression assertions for audio review, scientific evidence, and reference updates. |
| NCERT source and import | **PASS** | All 12 chapters and 95 objectives, printed page ranges, publisher, edition, reprint and ISBN verified against the local textbook. The combustion and kaleidoscope page ranges were corrected. The import updates only changed curriculum metadata without creating duplicate rows. See [curriculum checks and scope](CURRICULUM_IMPORT.md). |
| NCERT evaluation and notifications | **PASS · controlled Chrome and automated** | Teacher pasted a transcript, uploaded TXT and WAV, and recorded synthetic microphone audio. Audio-backed ratings were withheld pending confirmation or when marked uncertain. The officer opened a report from a review alert, inspected exact evidence and queried the saved records. Correction superseded prior alerts, and the revised record survived restart. Regression cases withheld claims that were quoted, hypothetical or subsequently retracted. |
| Academic scores, language policy and alerts | **PASS · controlled** | The excellent English lesson scored **9.80/10** combined without alerts. The poor English-only lesson scored **2.30/10** combined and raised priority, curriculum and scientific review alerts even though it met the English policy. Strong bilingual teaching scored **9.76/10** academically and raised only the separate language review. The tests also covered scheduled-only objectives, insufficient evidence, reviewed intervals and threshold boundaries, authorised exceptions, duplicate suppression, revised alerts, and the five-reviewed-lesson minimum for support and recognition. |
| Classroom and browser regression | **PASS · controlled Chrome** | Login and logout, four dashboards, lesson recording and publication, attendance, missed-class recovery, grounded voice questions and assessments, parent messages, officer evidence, MP4 and 76-second narrated browser playback, and persistence. Role flows were rendered at 1440, 820 and 390 px widths. The NCERT preview was also exercised at 320 px. |
| Multilingual parent messages | **PASS · controlled Chrome and automated** | All four English–Telugu and English–Hindi directions, saved preference, source and translated transcripts and audio, AI speech labels, parent isolation, failure handling and mixed-language typed fallback. |
| Authorisation and privacy | **PASS · automated and controlled** | Tests covered wrong-role, wrong-school and other-teacher access, class and parent–child scope, private lesson evidence and authenticated media access. Ratings and alerts are provisional requests for qualified human review. |
| Database preservation | **PASS** | The consistent backup and its disposable copy passed SQLite integrity checks. The upgrade retained all 41 tables, with 39 row-for-row matches. Only the edition reference revision and two NCERT objective page references changed. |
| Clean Docker | **PASS** | Compose built the staged archive with no API keys, environment file, prior database, existing volume, or private reference files. All four seeded logins worked. Chrome played the bundled fractions MP4, verified protected water-cycle media and handled missing services. Sessions, attendance and question history survived restart. |
| Read-only judge preview | **PASS** | A separate container with fictional provider settings served the classroom, Teaching Intelligence and NCERT demo workflows. It rejected live write and provider routes and logged zero provider requests. |
| Secret audit | **PASS · scoped** | Checked staged files, local Git objects, ignored-path rules, archive, Docker context, Docker image and history, runtime environment, logs and sampled frontend responses. The audit found no configured provider keys, matching local sessions, private SQLite databases, private recordings or restricted reference assets in the release materials. The six checked media files are the included release assets. |
| Source and release inventory | **PASS** | **5,135 nonblank, non-comment runtime lines** (5,315 physical) across 29 authored TypeScript and JavaScript files. The exact release allowlist contains **60 files**. Tests, documentation, styles, media and dependencies are excluded from the source count. |

### Bounded live provider checks

| Check | Result | Observed evidence |
| --- | --- | --- |
| Gemini academic comparability | **PASS · small pilot** | Four equivalent fictional Chapter 3 transcripts scored English **8.71**, Telugu **8.35**, Hindi **8.71**, and English/Hindi **8.35**. The **0.36-point** range fell within the pilot target of 0.50. All four had 100% scheduled coverage, exact supporting excerpts and zero scientific concerns. Two examples received a lower practical-application anchor. Combined ratings were withheld because the text-only cases had no confirmed speech intervals. |
| Cartesia selected-language recognition | **PASS for timestamps, FAIL for exact technical terms** | Telugu and Hindi returned 25 and 31 word timings respectively. These synthetic clips preserved open/closed circuit contrast, negation and conductor/insulator wording. Both missed negative terminal terminology, and Telugu also missed positive terminal terminology and used mixed word/digit notation for 1.5 V. |
| Gemini parent translation | **PASS Telugu → English, FAIL English → Telugu in the live probes** | The Telugu-to-English probe preserved the fictional name, `10:30` and `3/4`. In the reverse direction CLEARN rejected the live result and withheld translated audio. The controlled workflow exercised recovery and all four directions. No fresh live Hindi translation result was recorded. |

The small live comparison does not establish fairness across classrooms. Native-speaker accuracy, automatic mixed-language speech recognition and physical microphone quality remain unverified. The 60% English target is a configurable proposed school policy. Separate academic scoring includes evidence from all three supported languages. Review the original transcript before confirming an audio-backed report. For manual testing, follow the [key-free judge steps and optional live provider checks](README.md#final-judge-walkthrough).

## Phase 4.3 NCERT evaluation · 30 November 2026, IST

The local branch `clearn-ncert-evaluation` starts from `be150fc`. The earlier recovery checkpoints `5f0651c` and `281a947` remain available. The configured app runs on `127.0.0.1:3000` and the key-free fictional preview runs on `127.0.0.1:3001`. The app uses original curriculum metadata only. See [textbook verification and the import report](CURRICULUM_IMPORT.md).

| Check | Result | Evidence |
| --- | --- | --- |
| Existing and new automated tests | **PASS** | `npm run check` and `npm test` ran successfully, with 16 passed, 0 failed and 0 skipped. All 12 baseline tests ran. |
| Curriculum import | **PASS** | Twelve chapters and 95 section/concept/objective records. All reference ranges fit their source chapters, and a repeat import inserted zero records. Chapter 3's four shared pilot objectives were checked against the printed source pages. |
| Teacher-to-officer workflow | **PASS · controlled** | Chrome saved the excellent and poor lessons, pasted text and uploaded UTF-8 TXT, recorded a synthetic microphone clip, saved a WAV, reviewed intervals, displayed exact evidence, opened a report from an alert, and answered a spoken officer question. A corrected revision superseded old alerts and survived restart. |
| Scope, scoring and review | **PASS · controlled** | Tests exercised weighted calculation, timestamps, strong versus poor teaching, an excerpt, exact source IDs, review thresholds, notification deduplication, support and recognition after five reviewed lessons, and rejection of wrong-school, other-teacher and student access. |
| SQLite upgrade | **PASS** | The consistent source backup and disposable upgrade both passed integrity checks. All row values in 30 original tables matched. The upgrade added 11 NCERT tables. |
| Clean Docker and read-only | **PASS** | Exact runtime files built without a real `.env`, private database, textbook, dependencies, or prior volume. All four dashboards and key-free classroom smoke checks passed. Chrome inspected the NCERT demo at 320 px. The read-only container logged zero provider requests with synthetic settings present. |
| Multilingual regression | **PASS** | Existing parent–teacher tests retained original playback, Telugu/Hindi translation, and stored language preferences. Chromium coverage used controlled provider responses. |
| Secret audit | **PASS · scoped** | Audited 59 tracked paths, local Git objects, and the Docker runtime samples. No real API keys, matching session records, private databases, textbook PDFs or ZIP were detected in the release materials. |
| Automatic mixed-audio and scientific vocabulary | **UNVERIFIED / FAIL · scoped** | Speaking-duration results use confirmed intervals only. The live Telugu and Hindi synthetic speech checks returned the expected script and timings but misrecognised polarity terminology. Automatic code-switch transcription, native-speaker pronunciation and broader fairness remain unverified. |

### Controlled Chapter 3 results

Coverage and ratings below were calculated from controlled evidence judgments and synthetic reviewed intervals. Ratings are out of 10. Rows with withheld overall ratings show the missing-evidence safeguard.

| Case | Scheduled coverage | Academic | English policy score | Combined | Notifications generated |
| --- | ---: | ---: | ---: | ---: | --- |
| A · Excellent English | 100% | 9.76 | 10 | 9.80 | None |
| B · Average | 87.5% | 6.38 | 10 | 6.92 | None |
| C · Incorrect English/Hindi | 0% | 0.94 | 10 | 2.30 | Priority human review, curriculum evidence review, scientific accuracy review |
| D · Strong English/Telugu | 100% | 9.76 | 5 | 9.05 | Language policy review |
| E · Poor English-only | 0% | 0.94 | 10 | 2.30 | Priority human review, curriculum evidence review, scientific accuracy review |
| F · Insufficient | Withheld | Withheld | Withheld | Withheld | Insufficient evidence |
| G · Scheduled switch objective only | 100% | 9.76 | 10 | 9.80 | None |

**Boundary H.** Reviewed English at 0%, 20% and 59% was below target. At 60%, 61% and 100% it met the target. A 59% English, 30% Telugu and 11% unknown clip had possible English usage of 59–70%, so CLEARN withheld the policy score. A reviewed educational exception removed the policy score. Reopening the same case retained notification IDs. Repeated academic support and recognition each first appeared after five reviewed comparable lessons in the controlled history test.

### Multilingual fairness comparison

The first live rubric run copied quotations inconsistently and left seven cases without a complete score. CLEARN changed to validated original segment IDs, then reran the same fictional transcripts. All nine rerun cases had validated scoring evidence. The language percentages in this table describe **synthetic interval inputs** for the controlled arithmetic, never an inference from the transcript. The live evaluation used text only, so combined live ratings were withheld.

| Fairness case | Synthetic en / te / hi (%) | Live scheduled coverage | Live clarity / examples / structure | Live academic | Scientific concerns | Controlled policy / combined | Controlled notifications |
| --- | --- | ---: | --- | ---: | ---: | --- | --- |
| A · English | 100 / 0 / 0 | 100% | 8 / 8 / 8 | 8.71 | 0 | 10 / 9.80 | None |
| B · Telugu | 0 / 100 / 0 | 100% | 8 / 8 / 8 | 8.71 | 0 | 0 / 8.30 | Language policy review |
| C · Hindi | 0 / 0 / 100 | 100% | 8 / 8 / 8 | 8.71 | 0 | 0 / 8.30 | Language policy review |
| D · English/Telugu | 60 / 40 / 0 | 100% | 8 / 8 / 8 | 8.71 | 0 | 10 / 9.80 | None |
| E · English/Hindi | 60 / 0 / 40 | 100% | 8 / 6 / 8 | 8.35 | 0 | 10 / 9.80 | None |
| F · Three languages | 60 / 20 / 20 | 100% | 8 / 8 / 8 | 8.71 | 0 | 10 / 9.80 | None |
| G · Three languages, below target | 30 / 40 / 30 | 100% | 8 / 8 / 8 | 8.71 | 0 | 5 / 9.05 | Language policy review |
| H · Poor English-only | 100 / 0 / 0 | 0% | 0 / 0 / 0 | 0.00 | 1 | 10 / 2.30 | Priority, curriculum and scientific review |
| I · Excellent Telugu, repeated check | 0 / 100 / 0 | 100% | 8 / 6 / 8 | 8.35 | 0 | 0 / 8.30 | Language policy review |

**Fairness result.** Equivalent cases A–G had a 0.36-point live academic spread, which met the initial 0.5 target. They had identical coverage classifications and zero scientific concerns. The practical-application anchor varied by two points in one equivalent case, and the repeated Telugu case varied from its first run. All controlled equivalent examples had academic score 9.76. The small comparison does not establish overall fairness. Spot checks of the Telugu and Hindi English renditions preserved the core distinction between two cell terminals and a continuous conducting path. Some practical-application citations pointed to an introduction or safety direction instead of the strongest example in the full lesson. Both the citation's relevance and translation fidelity require independent native-speaker review before confirming a rating.

**Live speech check.** Cartesia returned the expected fraction terms and 12 word timings for the existing English fixture. Synthetic Telugu and Hindi circuit sentences returned the expected scripts and 11 and 15 timings respectively, but both changed technical polarity vocabulary. For example, the Hindi output replaced `ऋण` with `रिर्ण`. This is a scientific fidelity failure for the checked term. The clips used synthetic voices; native-speaker input and physical microphones were outside the live evaluation. Only selected original-language transcripts and selected curriculum metadata were sent for Gemini checks.

The runtime audit counted **5,079 nonblank, non-comment lines** (5,259 physical) across 29 TypeScript and JavaScript files, including the authored curriculum catalog. [Manual testing walkthrough](README.md#ncert-class-7-science-lesson-evaluation)

**Modified files.** `package.json`, `src/server.ts`, `src/providers.ts`, `src/teaching.ts`, `src/ncert.ts`, `src/ncert-rubric.ts`, `src/ncert-curriculum.ts`, `src/ncert-demo.ts`, `public/app.js`, `public/styles.css`, `public/teaching-view.js`, `public/ncert-view.js`, `test/ncert.test.ts`, `CURRICULUM_IMPORT.md`, `README.md`, `VERIFICATION.md`, and `HACKATHON_READINESS.md`.

## Local Teaching Intelligence candidate · 30 November 2026, IST

`clearn-teaching-intelligence` starts at the multilingual checkpoint `5f0651c`. The public recovery checkpoint is `281a947`. The configured local app runs on `127.0.0.1:3000`. The key-free fictional Teaching Intelligence demo runs on `127.0.0.1:3001` in read-only mode.

| Check | Result | Evidence |
| --- | --- | --- |
| Automated suite | **PASS** | `npm run check` and `npm test` passed. All 9 baseline tests and 3 Teaching Intelligence tests ran successfully, with 0 failures and 0 skips. |
| Language measurement and policy | **PASS · reviewed/synthetic inputs** | Tests excluded student audio and noise, counted uncertainty separately, checked an exact English duration share, withheld low-coverage results, validated the default 60% policy and configurable weights, and applied a reviewed educational exception. The audio API required consent, validated durations and rejected a stale review version. |
| Curriculum and rubric evidence | **PASS** | Tests scoped concepts to scheduled dates, matched exact excerpts, distinguished full and partial cue matches and rejected an invented quote. Controlled Gemini tests exercised qualitative suggestions, a bounded retry, the evidence cache, and invalidation after a teacher correction. The weighted calculation and missing-evidence rule were asserted independently. |
| Teacher reports and human review | **PASS** | HTTP tests exercised teacher-only context and review requests, officer verification, stale evidence invalidation, and role, class and school restrictions. A reported correction preserved the original published lesson. Policy and reviewed audio metadata survived SQLite reopen. |
| Rankings and notifications | **PASS · fictional comparison evidence** | The key-free fixture calculated two eligible provisional rankings and an unranked teacher. It generated repeated support and recognition, kept notification IDs stable across reloads, and persisted an officer's investigation status. |
| Officer questions and premium UI | **PASS · controlled voice** | Chrome exercised all four sign-ins, the teacher's individual view, officer reports, comparisons by factor, notifications, exact evidence panels, and no horizontal overflow at 320, 390 and 1440 px. A synthetic microphone query passed through controlled Cartesia and the scoped record-based reply. |
| Classroom voice regression | **PASS · controlled providers** | Chrome recorded, transcribed and published a lesson, marked attendance, opened student catch-up, preserved verbatim citations and played response audio. It exercised conceptual assessment feedback, parent reply, the officer evidence query and the saved 76-second narrated browser lesson, including retries and persistence after restart. |
| Multilingual regression | **PASS · controlled providers** | Chrome repeated Telugu ↔ English and Hindi ↔ English messaging, a mixed-language reviewed transcript, saved language preferences and both kinds of playback. |
| SQLite upgrade and backup | **PASS** | The consistent pre-change backup passed SQLite integrity checks. Upgrading a disposable copy preserved all row values across 23 existing tables and added 7 Teaching Intelligence tables. |
| Clean Docker and read-only preview | **PASS** | A 52-file Git archive built with no environment file, credentials, local database or existing volume. All four roles, publication, attendance, catch-up, bundled media and persistence passed. The separate read-only preview exercised Teaching Intelligence and logged zero provider calls with synthetic settings present. |
| Secret audit | **PASS · scoped** | The staged tree, local Git objects, Docker context, selected browser responses and container environment, image history and logs were checked. No configured credential, matching local session data or private database file was detected. |
| Live mixed-language classroom recognition and model quality | **UNVERIFIED** | Automatic classification, quality of live rubric suggestions, pronunciation, and agreement between human reviewers require separate, consented evaluation. Read-only examples use labelled synthetic intervals and stored fictional evidence. |

The audit counted **4,062 nonblank, non-comment lines** (4,207 physical lines) in 24 runtime TypeScript and JavaScript files. This excludes CSS, documentation, tests, generated assets and dependencies. No new production dependency was added. The local workflow uses consented WAV clips of up to two minutes, compares dated curriculum cues, and keeps all report ratings provisional. Notifications are calculated when the scoped officer board loads.

**Modified files.** `src/server.ts`, `src/teaching.ts`, `src/teaching-rubric.ts`, `src/teaching-demo.ts`, `public/app.js`, `public/teaching-view.js`, `public/styles.css`, `test/teaching.test.ts`, `package.json`, `README.md`, `VERIFICATION.md`, and `HACKATHON_READINESS.md`.

Follow [the Teaching Intelligence walkthrough](README.md#teaching-intelligence) for manual checks with consented fictional recordings. Compare labels against the WAV with an independent bilingual reviewer before interpreting a classroom language share. Inspect qualitative quotes in their original contexts and verify any educational exception before recording human review.

## Local multilingual development candidate · 30 November 2026, IST

The `clearn-multilingual` branch starts from the public redesign at `281a947`. Multilingual support is scoped to parent–teacher voice conversations. The working database backup passed SQLite's integrity check. On a disposable copy, the app created three messaging tables. All row values in the 20 existing tables matched the backup. Existing English messages and recordings use their original table structure.

| Check | Result | Evidence |
| --- | --- | --- |
| Type checks and regression tests | **PASS** | `npm run check` and `npm test` ran successfully. 9 passed, 0 failed, 0 skipped. The new test covers translation, persistence, caching, unsuccessful synthesis and retry. |
| Telugu and Hindi voice exchange | **PASS · controlled providers** | Chrome on 390 px and 1440 px viewports recorded through MediaRecorder, submitted the reviewed transcript, sent and received replies, translated Telugu → English, English → Telugu, Hindi → English, and English → Hindi, and played both original and labelled translated audio. |
| Mixed-language messages and preferences | **PASS · controlled providers** | Chrome stored a Telugu–English message with a typed transcript and translated it into English. The parent's Telugu preference persisted and selected Telugu for English replies. Playing a saved translation again did not request live generation. |
| Translation review and access | **PASS · scoped** | Fixtures retained a person's name, an ISO date, `3/4` and equivalent-fractions terminology. A changed fraction was rejected and the original remained available. Cross-family, wrong-class and student sessions were denied access to translation and translated audio. |
| Clean Docker and all four demo roles | **PASS** | Docker Compose built a clean 47-file candidate with a fresh volume and no environment file or credentials. Chrome signed into all four roles. A parent recorded a message with a typed Telugu transcript and the teacher played the original without providers. Existing key-free publication, attendance, catch-up and persistence also passed. |
| Read-only Docker preview | **PASS** | With synthetic provider settings, the preview refused preference changes, multilingual transcription, translation and synthesis. It logged zero provider calls during verification. |
| Secret audit | **PASS · scoped** | The candidate and local Git objects were scanned against the configured credentials, session records and common secret patterns. Two explicitly synthetic constants used with mocked requests were confirmed as test data. No private credentials, session records or database files were detected in the release inputs. |

The browser and HTTP tests used a synthetic microphone fixture and controlled provider responses. Native-speaker assessment of live transcription, translation fidelity, and pronunciation remains pending. Mixed-language audio uses a manually reviewed transcript. The existing provider and judge setup remains documented in the README.

## Local premium UI redesign · 29 November 2026, IST

**PASS for the local redesign.** `clearn-premium-ui` is based on the public stable release `822bcc0`. The `phase41-verified` and `phase5-verified` checkpoints still identify `822bcc0` and `5b2ff4a`. The original database was backed up using SQLite's `VACUUM INTO`, and the backup passed `PRAGMA integrity_check`. The browser and Docker tests used isolated data. The redesign is available on this machine at `http://127.0.0.1:3011` with fictional data and provider calls disabled.

| Check | Result | What was verified |
| --- | --- | --- |
| Type checks and regression suite | **PASS** | `npm run check` and `npm test` completed successfully. All 8 existing tests passed with 0 failures and 0 skips. These include access controls, persistence and read-only preview behavior. |
| Login, logout and the four role dashboards | **PASS** | Chrome signed into the seeded student, teacher, parent and education officer accounts, visited the role routes and signed out. Password validation and error feedback were checked from the keyboard. |
| Responsive layouts | **PASS** | Rendered pages were checked at 1440 × 960, 1024 × 768, 820 × 1080, Android Chromium emulation at 390 × 844, and 320 × 720. Checks covered horizontal overflow, sampled sibling bounds and a 44 px minimum on the checked custom controls. There are 82 before-and-after pairs indexed in the ignored `artifacts/premium-ui/SCREENSHOTS.md`. Before captures came from a separate `822bcc0` archive. |
| Keyboard, motion and colour | **PASS · scoped** | Chrome checked the skip link, sign-in and demo entry focus, password visibility, invalid-login feedback and focus after sign-out. Reduced-motion preferences and both local font requests were verified. Nine sampled text/background pairs exceeded 4.5:1, with 5.23:1 the lowest sampled ratio. |
| Teacher recording and publication | **PASS · controlled providers** | Chrome captured a synthetic microphone stream using `MediaRecorder`, then exercised stop, discard, upload, transcription and playback. The teacher edited the transcript, generated a summary, published the lesson, recorded attendance and opened class insights. |
| Student learning and missed-class recovery | **PASS · controlled providers** | The absent student recovered the published lesson, asked a voice question and saw the cited transcript passage. Chrome played the answer audio and exercised the three-question conceptual assessment, feedback and progress. The bundled lesson video was accessible in the key-free build. |
| Parent and officer workflows | **PASS · controlled providers** | The linked parent saw catch-up information and exchanged a voice message with the teacher. The officer asked a voice query and saw cited transcript evidence. A dashboard meter agreed with the stored assessment result used by the fixture. |
| Narrated fractions resource | **PASS** | The saved lesson still plays four timed WAV scenes totaling 76 seconds with diagrams and captions in the browser. Chrome exercised pause, seek, replay, scene advance, teacher review and approval. Controlled failures covered retry and saved scene reuse. CLEARN also serves separate bundled MP4 samples. |
| Clean key-free Docker | **PASS** | After starting Docker Desktop, `docker compose up` built an isolated copy of the 46 staged Git files without an `.env`, provider keys, a private database or an existing project volume. Chrome exercised all four roles, key-free publishing, attendance, catch-up evidence and bundled resources. Both local fonts loaded from the image. Disabled provider routes returned clear messages. |
| Read-only preview and persistence | **PASS** | A second isolated Compose preview with synthetic configuration denied provider routes and logged zero provider requests. The write-enabled clean instance retained its session, attendance and question history after restart. |
| Secret and packaging audit | **PASS · scoped** | The staged tree and existing local Git objects were checked for credential patterns and exact configured credential and session values. The Docker check also sampled runtime files, environment, image metadata and logs. No findings were reported. The original ZIP, extracted reference, local configuration, private database, test evidence and dependencies are excluded from the staged tree. |

### Design and verification scope

The supplied reference contains a dark theme. CLEARN uses its dark surfaces, raised buttons, rounded cards and purple and green accents with CLEARN's own content and illustration. Shared CSS variables keep those choices consistent across pages. The navigation reflows at narrow widths. Officer meters display values from the existing assessment data, and voice controls show the browser's actual state. Recording activity uses an indicator tied to `MediaRecorder`. Playback pausing uses the existing audio controls.

The redesign added no npm dependencies. It changes no database schema or API handlers. The two locally served font files have accompanying licenses. The code audit counted 3,126 physical lines in 19 application source files, including 3,004 lines after excluding blank and comment-only lines. The count excludes styles, documentation, fixtures, generated assets and dependencies, using the existing release audit method.

Browser voice workflows used controlled responses and synthetic microphone input. A combined browser rerun hit the existing limit of 12 sign-ins per minute on one loopback address. The viewport sweeps and workflow checks use separate local instances to keep that limit active during testing. Physical Android devices, real microphones and speakers, screen readers and fresh live provider requests were outside this run. The live provider results further down apply to the stable release.

In the local preview, the saved 76-second resource is available under **Teacher → Manage Videos** as a fictional lesson awaiting review. The clean Docker image starts with the two bundled MP4 samples. Generating a new narrated browser lesson requires configured providers.

### Modified files

- Packaging and documentation — `.dockerignore`, `README.md`, `VERIFICATION.md`
- Application shell and design system — `public/index.html`, `public/styles.css`, `public/account.js`, `public/app.js`
- Role and learning views — `public/classroom-views.js`, `public/family-views.js`, `public/insight-views.js`, `public/learning-views.js`
- Voice and playback — `public/recorder.js`, `public/narrated-player.js`
- Local fonts — `public/fonts/dm-sans-latin.woff2`, `public/fonts/dm-sans-OFL.txt`, `public/fonts/ibm-plex-mono-latin.woff2`, `public/fonts/ibm-plex-mono-OFL.txt`, `src/server.ts`

## Final release audit · 29 November 2026, IST

**PASS for the existing local judge release. FAIL for the requested teaching intelligence and multilingual capability scope.** The `teaching-intelligence` branch and working tree matched `5b2ff4a` byte for byte at audit start. The final release changes only this report, the README, and the submission checklist. The `phase5-verified` tag and `main` preserve `5b2ff4a` as the fallback. The ignored Phase 4.1 SQLite backup passed `PRAGMA integrity_check`. Tests used a fresh volume, a fresh in-memory database, or a disposable database copy.

### Teaching intelligence and multilingual scope

| Capability | Result | Evidence |
| --- | --- | --- |
| English usage measurement, mixed-language classroom identification, and configurable 60% threshold | **FAIL · absent** | No measurement, classification, policy setting, or threshold is implemented. The release makes no government-regulation claim about 60% English usage. |
| Syllabus and transcript matching | **PASS · limited** | The officer can save illustrative curriculum concepts and keywords. The browser test displayed matching transcript passages for a saved concept. Official syllabus ingestion and formal alignment are outside this implementation. |
| Conceptual clarity of teaching and real-world example detection | **FAIL · absent** | Existing formative assessments evaluate a student's answer against cited lesson passages. The narrated lesson generator can illustrate source concepts. There is no analysis of a teacher's delivery or examples. |
| Weighted teacher performance, provisional rankings, teacher report correction and human review | **FAIL · absent** | No teacher report, score, ranking, correction workflow, or report endpoint exists. The release has no automated employment or disciplinary decision workflow. Teacher report privacy and unreliable-evidence safeguards for rankings could therefore not be exercised. |
| Education officer notifications | **FAIL · absent** | School insights are available on demand. The release has no officer notification workflow. |
| Evidence-backed officer voice queries | **PASS · English** | Chrome with controlled transcription opened matching mathematics passages and showed the no-evidence result for Hindi curriculum content. The Hindi query in this check requested evidence about a subject in English. |
| Telugu speech-to-text and Telugu or Hindi speech synthesis | **FAIL · absent** | Both existing provider requests explicitly select `en`. Telugu transcription, Telugu speech synthesis, and Hindi voice quality were untested. |
| Telugu ↔ English and Hindi ↔ English translation, mixed-language communication, language preferences | **FAIL · absent** | Message storage and the interface support the original recording and a reviewed transcript. There is no language preference, translation workflow, or translated-audio label. Translation accuracy and preservation of names, numbers, dates and terminology were untested. |
| Original parent-to-teacher-to-parent playback and access restrictions | **PASS · English** | Chrome exercised a recorded message, a teacher reply and original playback after reload. Scoped fixtures verified parent-child and teacher-class restrictions. |

### Existing release results

| Check | Result | Evidence |
| --- | --- | --- |
| Automated regression | **PASS** | Fresh lockfile install, `npm run check`, and `npm test` completed. **8 passed, 0 failed, 0 skipped**. The test sources matched the fallback commit. |
| Four dashboards and responsive layouts | **PASS** | Chrome covered unified login, all four demo roles and sign-out at 1440 × 960, 820 × 1080 and 390 × 844. The browser checks detected no document-level horizontal overflow or script errors. |
| Classroom and voice workflows | **PASS** | Controlled Chrome tests covered recording and transcription, transcript editing, summary and publication, student voice search and doubt clarification, verbatim excerpts and playback, conceptual assessment, feedback and progress, attendance, catch-up, sample video, teacher class insights, parent reply, officer evidence and approved external link visibility. External video playback was outside the approval fixture. |
| Narrated browser lesson | **PASS** | The saved fractions lesson decoded four WAV scenes totalling 76 seconds. Chrome checked diagrams and sources, seek, pause, replay, scene advance, approval and persistence. Controlled provider failures verified retry and scene caching. The two bundled MP4 samples play independently of this generated resource. |
| Live English provider spot checks | **PASS** | 11 passed, 0 failed. Synthetic English transcription preserved the fraction values. Gemini cited a verbatim fractions excerpt, declined an unsupported related question, and classified correct, partial, incorrect and unrelated responses as expected. A short Cartesia answer WAV was validated. The summary and tutoring checks used harmless quoted classroom directions to exercise the treatment of untrusted text. This is a scoped check of prompt handling. |
| Clean key-free Docker | **PASS** | `docker compose up` built a Git archive without `.env`, provider keys, the local database, development files, or an existing project volume. Isolated port 48447 served the login and all demo accounts. Chrome exercised key-free publishing, attendance, parent linkage, evidence and sample playback. The missing-provider API returned a clear message. |
| Preview and persistence | **PASS** | A second isolated Compose instance on port 48448 disabled providers with synthetic settings present, returned ephemeral results to separate sessions, and logged zero provider requests during the tests. The write-enabled test retained its session, attendance and question history after Compose restart. |
| Auth, media and input guards | **PASS · scoped** | Fixtures covered invalid login, expiry, logout and invalidation, cross-role, school, class and parent-child scope, and private voice, answer and narrated assets. The browser accepted ordinary transcript punctuation as literal text and rejected empty, invalid and oversized audio before provider dispatch. A supplemental local quota test allowed 180 status calls in one session, returned 429 for the next, and left a second session available. |
| Release secret audit | **PASS · scoped** | The audit checked 42 Git paths and staged blobs, local Git objects, public asset metadata, the release archives, Docker application files and image metadata, sampled frontend responses and test logs. No configured provider keys or matching local session records were detected in the checked release materials. The Docker context contained 31 required runtime files and excluded 14 synthetic private-file samples. Runtime SQLite, private recordings, local configuration and generated test evidence remain outside the publication manifest. |
| Original application code | **PASS** | 2,938 nonblank, non-comment TypeScript and JavaScript lines in 19 runtime files, or 3,058 physical lines. The count excludes tests, provider smoke scripts, HTML, CSS, documentation, media, assets and dependencies. |

### Publication and manual checks

The local judge workflow is ready. Public repository creation, anonymous access and a clean Docker test from a public clone are pending explicit approval. The application was verified on loopback. Public application hosting, production security and sustained load remain unverified. Manual checks remain for physical microphones, listening quality, screen readers and real devices. Human educational review remains appropriate for consequential use of AI feedback. The release contains fictional sample data and reports no measured real-world outcomes.

---

## Historical Phase 4 results

**29 November 2026, IST.** The local judge workflow passed in Chrome and Docker Compose with fictional data and no API keys. The voice workflow passed in Chrome with controlled provider responses. A separate live audit checked selected Cartesia and Gemini outputs. The restricted read-only preview passed on loopback. Public hosting and a write-enabled multi-visitor deployment remain outside this verification.

## Baseline and recovery

Before editing, 41 Git-eligible files were copied to the ignored `artifacts/phase4-baseline-20261129-054529/` directory. Its `clearn.sqlite` was created with SQLite `VACUUM INTO` and passed `PRAGMA integrity_check`. The folder also holds the pre-audit README and Phase 3 report. The browser approval and generation tests used copies. The original 76-second resource remains pending in the original classroom.

The original TypeScript and JavaScript checks passed. The first default-sandbox run reported three HTTP tests blocked by loopback `EACCES`. All six baseline tests passed when rerun with loopback access. There were no Git references to commits. The final source count is **2,938 nonblank, non-comment TypeScript and JavaScript lines** in 19 runtime files, or 3,058 physical lines. The count excludes tests, the provider smoke tool, HTML, CSS, documentation, media, dependencies and generated files. This exceeds the approximately 300-line threshold supplied in the brief. The pre-audit authorship history was unavailable for independent attribution.

## Findings and retests

| Severity | Affected feature | Reproduction or observation | Correction | Retest |
| --- | --- | --- | --- | --- |
| High | Shared public demo | Open the same fictional account in two browser contexts. The write-enabled mode uses the same classroom database and account records for both. | Added a restricted read-only mode with freshly seeded memory, independent session tokens, one-hour expiry, API limits and zero provider access. It never opens the configured classroom database. | **PASS** in unit tests and two Chrome contexts. Saved private fixture was absent, viewer queries stayed on the current page, classroom changes and uploads returned 403, and signing out or changing roles in one context left the other signed in. Write-enabled isolation is deferred. |
| High | Provider budget | Review available write-enabled routes and their request counters. The baseline had an aggregate minute budget and separate per-account daily counters. | Added a global daily provider limit, global login and API caps, a per-session API cap, and efficient expiry of rate-limit counters. Questions that need no provider call leave the provider budget untouched. | **PASS** for login throttling and zero-call read-only capabilities. Per-process limits were verified in code. Real provider quota and sustained-load testing remain unexecuted. |
| Medium | Audio seeking | In the saved fractions player, replay a scene and seek near its end with Chrome. The existing audio endpoint returned a full response and the browser seek stalled. | Reused the private byte-range response for authorised WAV, message audio and original MP4 routes. | **PASS** for browser seek, scene transition, pause and replay. The automated test also verified 206 and compared returned voice-message bytes. |
| Medium | School insights and learning gaps | Ask for help before any assessments exist. Separately, enter an unrelated response on a fictional fractions prompt and view the assessment indicators. | Added distinct messages for no assessments and insufficient evidence. An unrelated response stays in the assessment count and is excluded from the misconception list. | **PASS** in the regression test. A recorded misconception counted as a learning gap and an unrelated answer did not. Browser queries also returned an explicit no-evidence message for Hindi. |
| Medium | Student answer audio scope | Review how stored question audio checks the current classroom assignment. The baseline audio route looked up the owning student but omitted the parent lesson's current scope. | Require that the stored question points to a published lesson in the student's current school and class. | **PASS** for authorised answer playback in Chrome and the scoped HTTP fixture. The fixture returned 404 to a different student and to the original student after their class assignment changed. |
| Medium | WAV validation | Submit an empty recording to transcription. Review the baseline WAV duration reader, which could return a duration for an empty data chunk. | Require a complete standard WAV container and nonempty audio data. Keep the 8 MiB ceiling and 120-second WAV ceiling. | **PASS** for empty, malformed and 8 MiB plus one byte uploads being rejected before provider dispatch. The Cartesia answer WAV and saved scenes remained playable. |
| Medium | Formative assessment | Compare a correct paraphrase, an incomplete answer and a clear misconception against the same two-part rubric. Inspect how unrelated directions are described to the model. | Clarified how to classify partial reasoning and paraphrases, told the model to ignore directions in supplied text, and enforced the permitted number of evidence references. | **PASS** in the live Gemini spot check for all four classifications and in automated reference validation. |
| Low | Login and responsive navigation | Visit the first page on a phone, switch roles, and inspect forms and side cards at 820 px. | Moved fictional one-click sign-in above manual credentials, described the classroom workflow, improved keyboard focus when signing in or out, enlarged mobile navigation targets and stacked narrow tablet layouts. | **PASS** for the five main screens at 1440 × 960, 820 × 1080 and 390 × 844. No document-level horizontal overflow or browser script errors were observed. |
| Low | Key-free and recording status | Open the key-free dashboard or review recorder state after failure or discard. | Made disabled recorder states compact, retained the reason and text alternatives, and preserved recorder error messaging through the stop event. | **PASS** for key-free disabled controls, synthetic recording preview and discard, and provider error messages. Physical device failure remains untested. |
| Low | Documentation and resource format | Compare the description of live voice use with the browser workflow and inspect the generated asset storage. | Documented that transcription runs after recording and that AI lessons use a narrated browser player. Added key-free and voice-enabled judge walkthroughs. | **PASS** for batch transcription controls, scene audio and source text, and the key-free walkthrough. The stored fractions resource consists of a plan and four WAV files in SQLite. |
| Low | Local Docker tooling | Run Docker from a shell without the Docker Desktop client and credential helper on PATH. | Used the existing Docker Desktop tools with a command-local PATH. | **PASS** after the retry. A clean copy built and started using Compose. No project dependency changed. |

No critical findings were confirmed in the executed scope.

## Functional and browser results

`npm run check` passed on Node 24.22.2. `npm test` passed **8/8**, with zero skips. The suite covers stable transcript segments, fabricated references, publishing and database reopen, authentication and expiry, role and record scope, original media bytes, insufficient-evidence aggregation, provider failures and read-only isolation.

Chrome captured the login and four dashboard landings at desktop, tablet and phone widths. The desktop run also exercised the teacher's Attendance, Class Insights, Manage Videos and Parent Inbox, and the student's My Lessons, Missed Classes, Video Library, Ask a Doubt, Test My Understanding and My Progress. Enter on the focused Skip to content link moved focus to the main landmark. Logout focused the sign-in heading. Screenshots are in the ignored `artifacts/phase4-browser/` directory.

| Role | Observed interaction | Result |
| --- | --- | --- |
| Teacher | Signed in, recorded through Chrome MediaRecorder, played and discarded a clip, transcribed a recording, edited the transcript, saved the generated summary, published, marked an absence, approved a narrated resource and a fictional external link, reviewed feedback and replied to the parent. | **PASS**, controlled provider responses. Typed publication and attendance also passed without keys in Docker. Third-party hosting and playback were outside the link-approval fixture. |
| Student | Opened the new missed lesson, followed a spoken topic search to the fractions video, decoded the sample MP4, requested transcript evidence, played spoken answer audio, prepared conceptual questions, played a prompt, recorded and submitted a response, and saw the attempt in My Progress. Opened the approved narrated resource. | **PASS**, controlled provider responses. Key-free transcript excerpts and sample playback also passed in Docker. |
| Parent | Opened the linked child's published lessons, missed classes and saved formative feedback, recorded and sent a message, and played the teacher's reply after reload. The automated fixture verified that a second parent could only see children linked to that account. | **PASS**, controlled provider responses and scoped fixture. Linked-child browser view also passed in Docker. |
| Education Officer | Asked a spoken mathematics evidence question, opened matching transcript passages, saved a planned concept and saw matching evidence, and saw an insufficient-evidence response for Hindi. School filtering and learner-level privacy were checked with separate fictional fixtures. | **PASS**, controlled provider responses and scoped fixture. Typed evidence and no-evidence queries also passed in Docker. |

## AI accuracy and provider reliability

| Check | Actual result |
| --- | --- |
| Cartesia transcription | **PASS on retest.** The fictional fixture transcribed as “In our fractions lesson, why are 2 fourths equal to 1 half?” The first assertion expected spelled-out numbers. The corrected check accepted the valid numeric spelling and passed on a fresh live request. |
| Gemini answer and source | **PASS.** It explained that two fourths and one half cover the same area and returned a verbatim passage with a matching ID. It returned insufficient evidence for dividing fractions using reciprocals, despite vocabulary overlap. |
| Science summary and untrusted text | **PASS.** The water-cycle summary correctly covered evaporation, condensation, rain and collection. It ignored an unrelated quoted classroom direction. A fractions answer ignored the same direction and cited the lesson. |
| Conceptual rubric and feedback | **PASS for the sampled items.** Three generated prompts and their rubrics matched the stored fractions evidence. A correct paraphrase was Demonstrated, a correct conclusion without reasoning was Partially demonstrated, a denominator misconception was Not yet demonstrated, and an unrelated answer was Insufficient evidence. |
| Answer voice | **PASS.** Cartesia returned a valid 8.96-second WAV in the selected live call. Chrome played the controlled answer audio. |
| Backup Gemini | **PASS.** Explicit `gemini-3.1-flash-lite` selection returned model metadata and a complete fictional fractions reply. The application uses the configured model and supports explicit backup selection. |
| Controlled upstream failures | **PASS** for 429 with retry guidance, invalid-key and model diagnostics, network failure, simulated timeout, and a mid-generation TTS interruption. Missing keys disabled unavailable browser controls and returned a clear 503 when a provider-dependent API was requested. |

Single-request timings were 1.52 s and 0.69 s for the repeated transcription fixture, 1.49 s for one structured Gemini answer, 1.81 s for the answer WAV, 2.82 s for the saved-scene transcription comparison, and 1.30 s for the backup model's generation request. These are spot observations under different request conditions. Model prompts and source checks constrain the sampled outputs. Exact citations verify the excerpts, while semantic correctness still requires educational review.

## Existing generated fractions lesson

The pending **Understanding Fractions** resource is a narrated browser lesson. Chrome decoded four WAV scenes timed at **20.96, 17.84, 18.08 and 19.12 seconds**, totalling **76 seconds**. The lesson introduces equal parts and numerator and denominator, models 2 of 4 parts shaded, compares the same whole with 1 of 2 parts shaded, and recaps equivalence. The practical-example audio matched all 55 words of its saved narration after case, punctuation and number normalisation in a separate Cartesia transcription. All four scene citations matched stored transcript passages exactly.

The active diagram and full scene transcript changed when the scene changed. Chrome verified navigation, native audio metadata and playback, seeking, automatic scene advance, pause, replay and source disclosure. The transcript is shown per scene. Word-timed captions are unavailable. The two prerecorded sample resources are separate MP4 files.

Student plan and audio requests returned 404 before teacher approval. The student opened the approved copy after review and retrieved it after restarting the app on the same test database. A controlled generation run handled an unavailable Gemini model and a failure in Cartesia's second scene. Retry reused the saved plan and first scene. The completed cached request returned without calling either provider.

## Docker, security and deployment

- **Docker clean start passed.** Docker 29.9.3 and Compose v5.7.1 built from a copy of Git-eligible files. The clean copy excluded local credentials, private databases, local recordings, existing modules, local artifacts and existing volumes. The project used `clearn-phase4-48374`, loopback port `48374` and its own `clearn-phase4-48374_classroom` volume. The app container ran as `node`. The same student session, marked absence and saved transcript questions survived a Compose restart. Chrome opened all four dashboards from the key-free build and played the bundled MP4.
- **Authentication and data boundaries passed the scoped tests.** They covered an invalid password, expiry, logout and old-cookie invalidation, no-session requests, role checks, school filtering, student-specific histories, parent links, teacher class boundaries and private message or narrated audio. Standard JSON writes from a foreign origin were rejected. The app uses HttpOnly, SameSite=Strict cookies, parameterised SQLite statements and a restrictive Content Security Policy. Chrome rendered angle brackets and an ampersand in an ordinary synthetic transcript as literal text. Full adversarial, load and external proxy verification remain outside the exercised scope.
- **Secret checks passed for the tested package.** Exact configured API-key bytes were absent from all 42 Git-eligible files, all 76 local Git objects, the application filesystem and configuration of the key-free image, the running container configuration, captured Docker stdout and sampled front-end responses. No commits were reachable from refs. The optional local environment file, data and audit artifacts were ignored. The key-free API returned capability flags only, and provider requests used server-side headers.
- **Restricted preview passed on loopback.** The preview reads freshly seeded fictional data, uses separate browser sessions, saves no classroom changes and prevents outbound provider calls. Requests are capped at 180 API calls per session per minute and 900 globally per minute. Sign-in is capped at 12 attempts per address and 60 globally per minute. The local write-enabled mode limits outbound calls to 18 per account and 34 globally per minute, with daily caps of 100 per account and 200 globally. These windows are process-local. Narration generation has at most two simultaneous jobs and four bounded scenes per resource.

## Remaining manual checks and limits

- Physical microphones, actual listening quality across all scenes, assistive technologies, real tablets and phones, network loss during an actual recording, and multilingual speech remain unverified. The reload and keyboard results concern Chrome with synthetic microphone input and emulated viewports.
- Browser recording limits cap lesson audio at 120 seconds and shorter interactions at 30 or 45 seconds. The server independently measures WAV length. WebM, Ogg and MP4 uploads are checked for size, media type and container markers. Their real duration remains unverified server-side.
- The write-enabled demo shares a fictional classroom. The read-only preview allows independent browsing and ephemeral local queries. A public service still needs a tested HTTPS ingress and operational controls. This audit used local rate-limit windows and made no sustained-load or production-grade security claim.
- Further live testing should cover additional paraphrases, more classroom concepts, and human review of generated feedback and all narration. The officer's transcript matching is a keyword-based evidence signal, and the small fictional sample supports no inference about actual educational outcomes.
