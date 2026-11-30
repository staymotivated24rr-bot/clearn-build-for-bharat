# NCERT Class 7 Science curriculum import

Reviewed the supplied publisher PDFs for *Curiosity — Textbook of Science for Grade 7*. The masthead identifies NCERT, ISBN `978-93-5729-039-5`, first edition April 2025, and a January 2026 reprint. The pages carry the `2026–27` reprint label. The front matter reserves reproduction and retrieval rights. CLEARN stores independently written concept notes, objectives and citation metadata. It claims no NCERT endorsement. [NCERT textbook portal](https://ncert.nic.in/textbook.php)

The ZIP was allow-listed to `gecu1ps.pdf` and `gecu101.pdf`–`gecu112.pdf`. The extracted files stay in a Git-ignored workspace folder. `gecu1ps.pdf` provided the edition data and contents and is excluded from the chapter count. The app imports from `src/ncert-curriculum.ts`; Docker startup has no textbook-file dependency. Provider requests contain only the selected original metadata and the submitted lesson.

| Chapter | Verified printed range | Objectives |
| --- | --- | ---: |
| 1. The Ever-Evolving World of Science | 1–6 | 2 |
| 2. Exploring Substances: Acidic, Basic, and Neutral | 7–22 | 6 |
| 3. Electricity: Circuits and their Components | 23–40 | 10 |
| 4. The World of Metals and Non-metals | 41–56 | 10 |
| 5. Changes Around Us: Physical and Chemical | 57–72 | 11 |
| 6. Adolescence: A Stage of Growth and Change | 73–88 | 10 |
| 7. Heat Transfer in Nature | 89–104 | 6 |
| 8. Measurement of Time and Motion | 105–120 | 7 |
| 9. Life Processes in Animals | 121–136 | 6 |
| 10. Life Processes in Plants | 137–152 | 10 |
| 11. Light: Shadows and Reflections | 153–168 | 10 |
| 12. Earth, Moon, and the Sun | 169–186 | 7 |
| **Total** | **12 chapters** | **95** |

**Import result.** The version `ncert-curiosity-7-2026-27-v1` created 95 section/concept/objective records. Re-import inserted zero duplicates. The contents page verified chapter start pages, and each subsequent numbered page was located inside the expected chapter PDF. Every objective range passed the chapter-bound checks. No missing entries were found in the selected concept index. The index is a concise aid and does not reproduce every exercise, illustration, sidebar or reading in the book.

**Electricity pilot.** Cell terminals are cited to p. 25. Lamp operation uses pp. 27–30. Open and closed circuits use pp. 30–31. The switch uses pp. 32–33. Fictional transcripts and rating anchors are independently authored and stored separately from textbook concept notes.

**Final reference audit.** Reference revision 2 includes the opening section pages for combustion (pp. 62–64) and kaleidoscopes (pp. 164–165). The existing edition key is retained. Re-import refreshes metadata for the same objective IDs without creating duplicates. A token-normalized check comparing all authored descriptions, objectives, activities, safety notes and misconception notes to the chapter PDFs found zero matching 12-word spans. This is a scoped overlap check. The original archive, chapter PDFs, full extracted text and images stay outside the release inventory.
