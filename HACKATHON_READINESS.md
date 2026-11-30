# CLEARN submission readiness

## Final submission release · 30 November 2026, IST

- [x] Final classroom banner verified on desktop and mobile. All four demo roles work.
- [x] TypeScript, browser syntax and 17 automated tests passed. Verified all 12 NCERT chapters and 95 objectives.
- [x] Verified automatic English, Telugu and Hindi word estimates on fictional local lessons. Checked the officer workflow for four expected reviews, including a below-target transcript verification request. The local test records stay private.
- [x] Clean key-free Docker started from the staged app, and the independent read-only preview logged zero provider requests. The secret audit returned zero findings in the checked release materials.
- [x] The intended Git tree contains 61 files and 5,256 nonblank, non-comment runtime source lines. [Exact publication manifest](PUBLICATION_MANIFEST.md)
- [x] The user authorised publication to public `main` after the release checks. The previous public checkpoint is an ancestor of this release.
- [ ] Submit the GitHub link through the hackathon portal when authorised.

The school’s configurable 60% English target is a prototype policy. Transcript estimates describe proportions of words. Reviewed policy results require sufficient audio evidence, and automatic mixed-language speaking duration remains unverified. Ratings remain provisional and require human review. Live language and fairness findings are limited prototype checks. CLEARN has no official NCERT endorsement. [Verification](VERIFICATION.md#final-submission-release--30-november-2026-ist) · [Judge walkthrough](README.md#final-judge-walkthrough)

## Previous verified checkpoint · 30 November 2026, IST

The final local candidate follows `d73fb9e` on `clearn-ncert-evaluation`. It preserves `be150fc`, `5f0651c`, `281a947`, `822bcc0` and `5b2ff4a` as recovery points. Public `main` remains at `281a947` and is an ancestor of this candidate. [Exact publication manifest](PUBLICATION_MANIFEST.md)

- [x] Passed all 16 automated tests and rendered Chrome checks for the four roles, classroom workflows, multilingual communication, and NCERT evaluation and review.
- [x] Verified all 12 chapters and 95 independently written learning objectives, corrected two source reference ranges, and checked repeat import and database preservation.
- [x] Started clean Compose without keys or an environment file. All four seeded demo accounts worked, and the restricted judge preview logged zero provider requests.
- [x] Audited all 60 intended publication paths and local Git history. The original textbook and design files, local databases and development artifacts are excluded. The release contains 5,135 nonblank, non-comment runtime source lines.
- [x] Recorded the bounded live findings. The 0.36-point academic score spread met the small pilot target. Telugu and Hindi technical speech recognition missed some polarity terms, and one English-to-Telugu parent-translation probe was rejected. Review original audio and transcripts before relying on a rating. Automatic mixed-language speech recognition and native-speaker accuracy remain unverified.
- [x] Documented provisional ratings and officer review, the separation of academic quality and school language policy, and a walkthrough using fictional data. [Verification report](VERIFICATION.md#final-local-release-verification--30-november-2026-ist) · [Judge walkthrough](README.md#final-judge-walkthrough)
- [ ] Obtain explicit approval before publishing the final candidate. After approval, verify anonymous access to the published commit and clean startup from a fresh clone.
- [ ] Submit the hackathon entry only after separate authorisation.

## Phase 4.3 recovery checkpoint

**30 November 2026, IST.** The local Phase 4.3 branch adds the NCERT Class 7 Science library, lesson-level evidence and officer review. All 16 tests and the clean key-free Docker workflow passed. The first live comparison required exact segment-ID grounding. The rerun had a 0.36-point academic spread for equivalent language variants. Live Telugu and Hindi technical word recognition still requires human correction, and automatic mixed-audio recognition remains unverified. The `be150fc` Teaching Intelligence checkpoint is the local fallback, and `281a947` is the public fallback. [Phase 4.3 verification](VERIFICATION.md#phase-43-ncert-evaluation--30-november-2026-ist)

## Teaching Intelligence checkpoint

**30 November 2026, IST.** The local `clearn-teaching-intelligence` candidate builds from `5f0651c`, with `281a947` available as the public fallback. It adds dated syllabus evidence, reviewed-audio language calculations, a configurable English policy, private provisional reports, notifications, eligible comparisons and officer questions. The 12-test suite, clean Docker and zero-provider fictional preview passed. Automatic mixed-language classroom measurement and live model quality remain unverified. See [the Teaching Intelligence verification](VERIFICATION.md#local-teaching-intelligence-candidate--30-november-2026-ist).

## Multilingual development checkpoint

**30 November 2026, IST.** The public fallback is `281a947`. The unpublished `clearn-multilingual` candidate adds English, Telugu and Hindi voice translation to parent–teacher conversations. The local candidate passed the automated suite, controlled Chrome workflows and clean key-free Docker checks. Live-language quality still needs native-speaker review. Advanced Teaching Intelligence remains outside this candidate. See the [multilingual verification results](VERIFICATION.md#local-multilingual-development-candidate--30-november-2026-ist).

## Historical release checkpoint

**29 November 2026, IST.** The candidate passed the local, key-free judge simulation. Its application files matched `5b2ff4a`, preserved locally under `phase5-verified`. At this checkpoint, GitHub publication and verification from an anonymous clone were pending.

## Phase 5 historical release decision

| Gate | Status |
| --- | --- |
| Existing application | **PASS.** 8 automated tests passed with 0 failed and 0 skipped. 11 separate live English spot checks passed. Chrome verified the four role workflows and three viewport sizes. |
| Teaching intelligence and multilingual requests | **FAIL · absent from this candidate.** The release supports school-scoped curriculum keyword evidence, English evidence queries, and original English audio. Teacher rankings and evaluation reports, a configurable 60% English threshold, officer notifications, translation and Telugu or Hindi speech are outside the verified scope. |
| Docker and security | **PASS · scoped.** An isolated clean start opened all four demo accounts, played samples, handled missing providers, and preserved data over restart. The read-only preview used zero provider calls during the test. The secret audit found no configured provider keys or matching local session records in the checked release materials. |
| Original source count and walkthrough | **PASS.** 2,938 nonblank, non-comment TypeScript and JavaScript runtime lines across 19 files. The [README](README.md) gives a key-free judge walkthrough and an optional English voice walkthrough. |
| Public access and hosting | **PENDING.** The proposed GitHub repository is `staymotivated24rr-bot/clearn-build-for-bharat`. Anonymous repository access and clean startup from a public clone await approval. Public application hosting was untested. |

See the [final verification report](VERIFICATION.md) for the individual PASS/FAIL results and manual checks.

## Phase 5 release results

| Check | Observed result |
| --- | --- |
| Recovery checkpoint | Saved a copy of the 42 candidate files and an SQLite snapshot before making release changes. The snapshot passed SQLite integrity checking. The server, browser code, tests, sample assets, Dockerfile and Compose file matched the pre-release checkpoint. |
| Clean Compose startup | `docker compose up` built and launched the staged Git archive with Docker 29.9.3, Compose v5.7.1 and Node 24.22.3 in the container. The clean copy had no keys, `.env`, `.env.local`, private database, existing `node_modules` or existing volume. Port `3000` inside the container was published only on a separate loopback port for the test. |
| Judge workflow | Chrome signed in to all four seeded accounts. The teacher published a fictional lesson and marked an absence. The student saw the lesson, read verbatim transcript excerpts and played the bundled fractions MP4. The parent saw the linked learner's lesson and the officer retrieved transcript evidence. The water-cycle MP4 returned authorised partial content. Provider-dependent actions displayed a clear unavailable message. |
| Persistence | The isolated Compose restart retained the same student session, marked absence and saved question. The test used its own named SQLite volume. |
| Read-only preview | A separate container with synthetic settings kept all provider capabilities disabled. It rejected recording and assessment writes, kept local transcript questions ephemeral across two browser sessions, and logged zero provider requests during the walkthrough. |
| Automated checks | A clean install from `package-lock.json`, `npm run check`, and `npm test` passed. **8 tests passed, 0 failed, 0 skipped.** |
| Original source count | **2,938 nonblank, non-comment TypeScript and JavaScript lines** across 19 runtime files, with 3,058 physical lines. Tests, development scripts, HTML, CSS, templates, documentation, media, generated artifacts and dependencies are excluded. This exceeds the approximately 300 lines requested in the brief. |
| Secret and privacy audit | Checked the 42 release paths, staged Git blobs, all existing local Git objects, Git ignore rules and the Docker build context. At baseline, Git had no committed history and 99 local objects. No configured Gemini or Cartesia keys or matching session records were found in the candidate data. The checked image, container environment, frontend responses and logs were also clear of those keys. The Docker context contained only 31 required runtime files and blocked all 14 harmless samples of excluded files. |

The published package is intended to include the application, test code, Docker setup, documentation and fictional sample media. The placeholder-only `.env.example` documents optional configuration. Local configuration, SQLite, private recordings, installed modules and audit artifacts are excluded.

## Submission checklist

- [x] Inclusive education problem and the four roles are introduced on the sign-in page and in the [README](README.md).
- [x] One-command local startup with `docker compose up`. The staged Git archive ran with fictional accounts and no environment file.
- [x] Teacher publishing, attendance, student catch-up, topic video, transcript evidence, parent linkage, and officer insights were exercised in the key-free judge copy.
- [x] Voice recording, transcription controls, spoken search, learning feedback and parent–teacher messages were exercised with controlled providers. Live Cartesia and Gemini spot checks used fictional examples.
- [x] The generated 76-second fractions lesson was verified as a four-scene narrated browser lesson with teacher approval. Two original prerecorded samples are bundled as MP4 files.
- [x] The release meets the brief's approximate 300-line threshold.
- [x] Build, type check, eight automated tests, Chrome role workflows and Docker persistence were verified from clean release files. See the [Phase 4 report](VERIFICATION.md) for the earlier live-provider and desktop, tablet and phone checks.
- [x] API keys, private data and local recordings are excluded from the intended submission. The document and app identify demonstration data as fictional.
- [x] The restricted read-only preview was verified in a separate loopback container.
- [x] Final documentation identifies the absent teaching intelligence and multilingual features. The fallback commit remains available.
- [ ] Obtain explicit approval to create and publish the proposed public GitHub repository.
- [ ] Record the repository URL, verify anonymous access, and repeat `docker compose up` from a fresh public clone.
- [ ] Confirm the submission deadline and any additional deliverables in the entrant portal. The project brief lists **30 November 2026 at 11:59 PM IST**. The organiser's public Round 2 page lists **29 November** and gives no cutoff time on that schedule. [Scaler × Wispr Flow event page](https://hackos.scaler.com/wispr/)
- [ ] Complete device-based listening and accessibility checks if using a live microphone during judging. The browser audit used synthetic audio and emulated viewports.
- [ ] Submit the verified repository URL through the entrant portal when authorised.

## Remaining limits

The clean package includes two prerecorded MP4 samples. The audited 76-second example uses a browser player with timed scenes and WAV narration from the local generated-resource database. A clean copy can generate a similar resource with optional Cartesia and Gemini services. Physical listening and assistive technology checks, additional languages, and public application hosting remain unverified. The demo uses fictional data and reports no measured educational outcomes.
