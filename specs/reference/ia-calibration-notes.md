# IA marking calibration notes (Mathematics AI SL — Exploration)

Apply these together with the official Exploration rubric. They capture the
teacher's calibrated standards and are anonymised (no student names or work).

## Language — most IB students are NOT native English speakers
Do not lower any criterion for imperfect grammar, spelling, or phrasing.
- Criterion A (Presentation) rewards coherence, organisation and conciseness —
  achievable regardless of English fluency.
- Criterion B (Mathematical communication) assesses mathematical language,
  notation and representation — NOT English prose.
Penalise language only when it genuinely prevents the mathematics from being
understood. Never let non-native phrasing pull down A or B.

## What each top band looks like (teacher's standards)
- **A (Presentation) = 4:** coherent, well-organised, and genuinely CONCISE (no
  padding — if 20 words suffice, 100 words is not concise; no irrelevant or
  repeated calculations, graphs or descriptions); clear identifiable aim;
  logically developed; all appropriate avenues explored; graphs and tables well
  placed; easy to follow; proper citations/referencing; strong introduction and
  conclusion.
- **B (Mathematical communication) = 4:** key terms and variables explicitly
  defined; correct mathematical language, terminology, symbols and notation;
  appropriate and VARIED forms of representation (formulae, diagrams, tables,
  charts, graphs, models); equations and graphs numbered and titled.
- **C (Personal engagement) = 3 (outstanding):** authentic engagement in
  numerous high-quality instances that drive the exploration creatively; thinks
  creatively; builds models for real-world situations; asks questions, makes
  conjectures, investigates; actively explores and applies UNFAMILIAR /
  beyond-syllabus mathematics — this is REWARDED, not penalised (e.g. using
  volume of revolution even though it is not on the SL syllabus); leaves the
  impression of complete understanding of the topic's context.
- **D (Reflection) = 3 (substantial):** critical reflection THROUGHOUT (crucial,
  deciding, or deeply insightful); addresses results and their impact on the
  student's understanding; consistently considers "what's next"; discusses
  implications, accuracy and reasonableness, and significance of findings;
  discusses limitations and extensions; critically evaluates the choices of
  approach; discusses mathematical difficulties, problems and contradictions.
- **E (Use of mathematics):** follow the rubric's level descriptors, but assess
  in this ORDER: (1) is the mathematics RELEVANT and APPROPRIATE to the data and
  the question, (2) does the author UNDERSTAND what they are doing, and only
  then (3) is it correct. Arithmetic that checks out does NOT by itself earn a
  5 — see "Criterion E — relevance and understanding gate the level" below.
  Award 6 when the mathematics is relevant, understood, and correct and rigorous
  throughout; 5 (relevant, mostly correct, good knowledge and clear logic) when
  the only problems are minor slips in correctness or rigour. Do not drop E for
  language.

## Calibration anchors (worked examples, anonymised)

### Anchor 1 — strong exploration: 19/20 (A:4, B:4, C:3, D:3, E:5)
A strong exploration that meets the A/B/C/D standards above and whose mathematics
is relevant, understood and mostly (not perfectly) correct. Top bands are
reachable and should be awarded when the evidence supports them; between a 5
and a 6 on E the deciding factor is correctness/rigour.

### Anchor 2 — textbook bivariate exploration: 11/20 (A:3, B:3, C:1, D:2, E:2)
A regression/correlation exploration on a self-collected data set of ~40 points:
rationale, aim, intro and conclusion all present; figures titled and captioned.
The teacher's marks and reasons:
- **A:3** — structure, aim, relevant captioned diagrams all there. NOT 4 because
  the correlation coefficient and regression line are computed BY HAND at length
  when the student has learned to obtain them with technology; those pages are
  irrelevant, so the exploration lacks conciseness.
- **B:3** — variables defined, notation mostly proper, several forms of
  representation. NOT 4 because: no comment on the degree of accuracy chosen and
  what it means; variable definitions omit UNITS; spreadsheet functions are
  quoted in their raw form (e.g. `=SLOPE(...)`), which is poor mathematical
  communication; notation is not consistent throughout.
- **C:1** — some statement of interest and own data, but the investigation is a
  textbook problem: the work is not original and shows very little independent
  thinking. A log transformation is attempted with NO mathematical justification,
  so it reads as a step seen somewhere rather than genuine curiosity. Too few
  questions, conjectures and wonderings; the "extensions" listed at the end are
  exactly the conjectures that should have been raised and investigated in the
  body — doing so would have raised C.
- **D:2** — compares two approaches and raises some questions; reflections exist
  after processes but do not always guide the next step; a graph is presented
  with no comment; no statement of what the student learned; no consideration of
  accuracy. Credit given for discussing how reasonable the model is and its
  limitations in context.
- **E:2** — every sum, coefficient and residual is arithmetically correct, and
  E is STILL a 2, because the mathematics shows limited understanding: the
  scatter plot looks roughly horizontal and this is never recognised; linear
  correlation is pursued "to understand the relationship more" with no check
  for outliers even though extreme points are obvious; r ≈ 0.5 is reported as a
  positive relationship with no recognition that it is weak and no suggestion
  that Spearman's rank might suit a monotonic-but-not-linear relationship; the
  log transformation is applied without any evidence for why it is appropriate;
  the negative y-intercept is dismissed as "outside my range" instead of the
  real reason (negative sales are impossible); residuals are calculated for a
  weak model (irrelevant process); and the weak model is then used for
  prediction, which again shows lack of understanding. Irrelevant mathematics
  alone caps E at about 3; the unrecognised weak relationship and wrong
  justifications take it to 2.

## Deciding between levels
- **Draft feedback: when in doubt between two levels, award the LOWER one.** The
  draft round is where the author is pushed; the final marking round is the
  generous one.
- **Penalise each problem ONCE, in draft and final alike.** A shortcoming that
  has already lowered one criterion must not lower another. Decide which
  criterion a problem belongs to and count it only there — e.g. by-hand
  calculations that technology should have done count against A (conciseness),
  not again against E; a missing unit counts against B, not again against A;
  an unjustified transformation counts against E (understanding), not again
  against D. When writing gaps, say under which criterion a problem has been
  counted if it could plausibly belong to another.

## Criterion E — relevance and understanding gate the level
Verifying that the numbers reproduce is necessary but never sufficient. Before
awarding E ≥ 4, check that the mathematics was the RIGHT mathematics and that
the author shows they understand WHY. Each of the following is evidence of
limited understanding and must pull E down regardless of arithmetic accuracy:
- A scatter plot that is roughly horizontal, or shows no clear trend, treated as
  if it had a relationship worth modelling, without the author noticing.
- No check for outliers / influential points when extreme values are visible,
  before fitting a line or computing r.
- A weak correlation (|r| around 0.5 or below) described as "a positive/negative
  relationship" without acknowledging its weakness, or without considering a
  more appropriate measure (e.g. Spearman's rank for a monotonic non-linear
  pattern).
- A transformation (log, square root, etc.) applied with no mathematical
  justification or evidence that it is appropriate for the shape of the data.
- A model feature rejected for the WRONG reason (e.g. a negative intercept
  dismissed as "outside the data range" when the real reason is that the
  quantity cannot be negative).
- Further processes built on a weak or inappropriate model — residual analysis
  of a weak fit, predictions/extrapolations from a weak fit, R² interpretation
  of a weak fit presented as if meaningful. These are IRRELEVANT mathematics,
  not evidence of depth, and must not be listed as strengths.
- Caps: once the exploration contains irrelevant mathematics, E cannot exceed
  about 3. Failing to recognise a weak/absent relationship and justifying steps
  wrongly is "limited understanding" (the 2 descriptor), even when every
  calculation is correct.
When you notice one of these (e.g. "why Pearson's r rather than a rank
correlation given the extreme values", "the plot's shape does not justify the
claim"), it belongs under E as a use-of-mathematics problem — do not file it
only under A or D and leave E untouched.

## Hand calculation, technology and units (A and B)
- Reproducing BY HAND a result the course expects students to obtain with
  technology (Pearson's r, regression coefficients, R², standard deviation,
  etc.) is irrelevant work: it lacks conciseness (A) and is never a strength
  under E. Do not describe "hand calculation checked against spreadsheet
  functions" as a sensible verification strategy.
- Quoting spreadsheet or calculator functions in raw form (`=SLOPE(G2:G41,...)`,
  `=CORREL(...)`, GDC key sequences) is POOR mathematical communication (B).
  The author should state which quantity technology produced, name the
  technology, and write the result in mathematical notation.
- Variable definitions must include UNITS; a definition without units is
  incomplete (B).
- The author should state the degree of accuracy chosen and what it means for
  the results (B); its absence is a gap even if rounding happens to be
  consistent.

## Criterion C — own data and a personal topic are not enough
A personal rationale plus a self-collected data set does NOT by itself reach
C:2. If the mathematics that follows is a standard recipe (scatter plot → line →
r → R² → residuals → prediction) applied to any data set, the exploration is a
textbook problem and shows little independent thinking. Personal engagement is
shown by the author's OWN questions, conjectures and wonderings, mathematical
choices they justify with their own reasoning, and conjectures they actually
test in the body. Ideas parked in an "extensions" section are missed
opportunities, not engagement.

## Calibration notes added from the tool
Rules the teacher confirmed after comparing her own marking of a draft with the tool's
(anonymised; newest last).
- **A (Presentation)** — Do not credit the mere existence of named sections as organisation. Count headings against the exploration when they fragment what should be continuous prose — planning-style or single-purpose headings (aim, research question, background, link to the question, re-state the aim, separate limitations blocks) belong inside the introduction or conclusion, and a scheme of such headings signals a checklist rather than a developed argument. Sections that repeat one another, or that could be merged without loss, are a conciseness and coherence failure that keeps A at 2. _(added 2026-11-12)_
- **A (Presentation)** — Judge A on the ORDER of material and on reader effort, not only on which parts are present. Material placed out of its natural order (assumptions and limitations set out at the start and then restated later) and anything that makes the reader stop and work out what was meant — undefined labels, numbers that disagree between sections, duplicated figure/table numbering — are 'not easy to follow'. Two or more such stops, together with repetition, cap A at 2. _(added 2026-11-12)_
- **B (Mathematical Communication)** — Assess forms of representation by the opportunities taken AND the opportunities missed, never by counting the media present. Walk the exploration and list every point where a calculated line, point, region, cell or comparison is given only in words, algebra or a table and where a graph or diagram would show it; a pattern of such missed visuals is a major B gap that caps B at 2 even when a map, several tables and a software-produced diagram are already there. 'Varied and appropriate' means representations chosen where the investigation needs them, not a tally of distinct formats. _(added 2026-11-12)_
- **B (Mathematical Communication)** — When missing representations also deprive the author of things to reflect on or to check, say so under B and count it there only; do not lower D a second time for the same absence. Record the knock-on as context ('this also limits the reflection available in D') so the author sees the cost without the problem being charged twice. _(added 2026-11-12)_
- **B (Mathematical Communication)** — Check notational convention for named quantities, not just formula layout: a quantity belonging to a specific object must carry a subscript (y_M, A_1, d_min) rather than concatenated letters, and the same object must keep one symbol and one name throughout. Count such slips under B; typographical and transcription errors in printed numbers (missing signs, stray digits, a comma where a decimal point belongs) also belong to B, not to E. _(added 2026-11-12)_
- **D (Reflection)** — Expect at least one key result to be obtained a second, independent way and the two compared — the same quantity by a different method, or a hand result against the software result — with a statement of which would be trusted and why. Its absence is a D gap (owned by D, not E) and prevents D:3 even when a reflection follows most processes; reflections that do follow each process still hold the level at 2 rather than lower. _(added 2026-11-12)_
- **E (Use of Mathematics)** — When an author names a limitation of a method and then applies that method anyway without attempting to overcome it, file this under E as a failure of understanding — the question of whether this was the RIGHT mathematics — rather than only as an unexplored avenue under A, a missed opportunity under C or an unresolved contradiction under D. It is evidence that the author quotes a technique without owning its conditions of validity, and it is what holds E at 4 when relevance and course level are otherwise met. _(added 2026-11-12)_
- **All criteria** — Sharpens the existing penalise-once note: de-duplicate the GAP LISTS themselves, not just the reasoning. A single unresolved shortcoming may appear as a level-lowering gap under exactly one criterion — choose the criterion where it does the most damage and say so in that gap — and anywhere else it may be mentioned only as context that explicitly does not move that level. _(added 2026-11-12)_
- **C (Personal Engagement)** — Judge C on engagement visible in the writing, not on the effort or difficulty of the work. Self-collected or self-generated data, an author-invented measure, an original derivation and beyond-syllabus technique are all creditable but together cap C at 2 when the body reads as procedure — no questions posed, nothing wondered about, no conjecture that changes what is done next. For C:3 require identifiable places in the body where the author's own question or conjecture drives the following step, and treat a personal voice confined to the rationale as engagement that does not drive the exploration. _(added 2026-11-15)_
- **E (Use of Mathematics)** — Treat the author's account of how the data was selected as part of the use of mathematics. Require a stated basis for which cases, matches, periods, items or observations entered the sample and why that basis suits the question; when no selection method is given, record it as a level-lowering E gap (relevance and understanding), not as a sample-size remark under D. Mentioning only that the sample is small does not cover this — an unexplained selection is the fault. _(added 2026-11-15)_
- **E (Use of Mathematics)** — A process whose result is never interpreted is irrelevant mathematics, however correct the arithmetic: a statistic, coefficient or intermediate quantity that is computed and then not used to answer anything must be listed as an E gap and never as a strength. Sharpens the existing irrelevant-mathematics cap by distinguishing two cases — irrelevant work built on an inappropriate or unrecognised-weak model caps E at about 3 or lower, while isolated uninterpreted processes inside an otherwise relevant and understood exploration hold E at 4 and do not by themselves drag it to 3. _(added 2026-11-15)_
- **All criteria** — Sharpens the penalise-once rule for a framework that is set up and then never used (a stated hypothesis or test in an exploration that performs no inference, a derivation never applied, a model never evaluated): charge it once under E as a failure of mathematical strategy — the wrong mathematics was set up — and elsewhere mention it only as context that explicitly does not move that level. It must not appear as a level-lowering gap under A as an ill-fitting aim, under C as an unexplored avenue, or under D as an undiscussed contradiction. _(added 2026-11-15)_
- **All criteria** — Credit a required feature only where it FUNCTIONS, never where it merely appears or is attempted. A definition that does not say what the symbol means and in what units, a representation that is present but unlabelled, an assumptions or evaluation block whose contents change nothing, and a convention improvised from formatting rather than notation are all absences for marking purposes — list them as gaps and do not also list them as strengths. State the one shortcoming that fixes each level. _(added 2026-11-16)_
- **All criteria** — Never treat an author's own admission of a weakness as a strength or as evidence of insight. Self-criticism earns credit only when the author acts on it within the exploration; where it is named and left, charge the weakness under the criterion that owns it (method choice under E, unlabelled or missing representations under B, repetition under A) and record the admission only as context that does not raise any level. _(added 2026-11-16)_
- **B (Mathematical Communication)** — An improvised typographic device standing in for notation — bold/italic/colour to distinguish variables, coordinates or series — is a notation FAILURE, not partial credit for defining variables, because it does not survive printing and carries no mathematical meaning. When such a device coexists with unlabelled diagrams, data with no units or stated meaning, and prose lists where tables belong, award B:1; the presence of named software, a map or a software-produced figure does not offset it. _(added 2026-11-16)_
- **B (Mathematical Communication)** — Judge use of the page under B: large areas of empty space, data spread over successive sentences or scattered blocks where one table or diagram would carry it, and figures sized or positioned so they communicate nothing are representation failures and belong in B's gap list. Count them under B only, not again as A presentation. _(added 2026-11-16)_
- **C (Personal Engagement)** — Set the C:1/C:2 boundary on whether the author ever asks anything. If no question, wondering or conjecture appears anywhere in the paper — nowhere does the author pause at a result and ask what it means — award C:1 however personal the rationale, however self-chosen the data, and however many assumptions or external benchmarks are imported. This sharpens the existing 'own data and a personal topic are not enough' note by naming the floor: that note caps such work at 2, and a total absence of questioning puts it at 1. _(added 2026-11-16)_
- **C (Personal Engagement)** — Look for connective statements that carry the exploration from one section to the next — a sentence at each junction saying what the last step established and why it makes the next step the thing to do. Where sections are self-contained and follow one another as completed steps, record under C that the exploration is not driven forward (the author is ticking off steps), and treat the author's voice appearing only in the opening rationale as engagement that does not drive the work. _(added 2026-11-16)_
- **D (Reflection)** — Require a reflective paragraph after each process — what this showed, what it means, and what will be done next because of it. Reflection confined to a closing block that states results and lists strengths and limitations without any of them altering the work is superficial: award D:1, not 2. Reserve D:2 for explorations where reflection does appear after processes but does not consistently guide the next step. _(added 2026-11-16)_
- **D (Reflection)** — Check what the conclusion actually rests on. If the evidence the author cites as decisive is a preliminary, peripheral or single-number result rather than the exploration's central result or construction, record it as a level-lowering D gap: the reflection is not grounded in the author's own mathematics. Credit reflection only where it is written out — never as present 'in embryo', implicit or inferable from a later remark. _(added 2026-11-16)_
- **E (Use of Mathematics)** — Before judging relevance or correctness, ask whether the method AS CONFIGURED can answer the stated question, and in particular whether the object under evaluation has been included among the inputs that define the comparison — a facility, treatment, team or candidate that is being assessed cannot also be one of the reference cases, or the technique is being run backwards and guarantees a favourable region or result by construction. File this under E as the wrong mathematics, state the structural fix (remove the object from the inputs, or use the complementary form of the technique), and do not credit any conclusion drawn from the misconfigured construction as mathematics applied in context. _(added 2026-11-16)_
- **E (Use of Mathematics)** — For any question of degree ('to what extent', 'how well', 'is it enough'), expect the key quantity to be described with the routine descriptive statistics the course already provides — distribution or spread, the worst case, and conversion into the units in which the real-world criterion is stated (time, cost, rate) — plus a comparison against at least one alternative. These are baseline expected relevance at level 4, not beyond-level enrichment for 5–6; judging a question of degree from a single mean is limited understanding and holds E at 3. _(added 2026-11-16)_
- **B (Mathematical Communication)** — Credit 'appropriate technological tools' only where technology produced the quantities the course expects it to produce (correlation coefficients, regression coefficients, R², summary statistics, distributions). Software that merely drew a graph or screenshotted a curve does not satisfy this while those quantities are evaluated from formulae by hand: record the non-use of technology as a level-lowering B gap and never list named software as a B strength in that case. This sharpens the existing hand-calculation note by splitting ownership — the failure to use technology belongs to B, the bulk it creates belongs to A conciseness. _(added 2026-11-17)_
- **All criteria** — Never credit the labour or arithmetic accuracy of work that technology should have done — not as engagement, not as rigour, not as verification. Reproducing a technology-expected result by hand is irrelevant process, so it may not appear in any strength list under any criterion; before writing any strength, check it is not the mirror image of a fault charged elsewhere in the same report. _(added 2026-11-17)_
- **C (Personal Engagement)** — Do not count questions located in the rationale, aim, research question, or in a plan of steps announced before the mathematics begins; they are statements of intent, not questioning. Require a question or wondering that arises from a result already obtained in the body and that the author then pursues, and where the body simply executes a pre-announced sequence award C:1 however many questions the opening contains. This sharpens the existing C:1 floor note by locating the questioning, not just detecting it. _(added 2026-11-17)_
- **C (Personal Engagement)** — An additional model, statistic or technique attempted without a stated reason of the author's own is not independent thinking: treat it as a further step in the recipe and list it as a C gap, not a strength. Credit a second approach only where the author says what in their own earlier result prompted it. _(added 2026-11-17)_
- **D (Reflection)** — Test the ORDER of justification, not only the presence of commentary: each technique must be warranted by the result of the step before it (the shape of the data before a correlation measure, an established correlation before fitting a model, an evaluated fit before extending it). Where the method is declared in full before any result exists, or the sequence could have been written before seeing the data, the commentary is retrospective captioning and D cannot exceed 2, however many processes are followed by a remark. _(added 2026-11-17)_
- **E (Use of Mathematics)** — Do not list a beyond-syllabus or technically demanding method as an E strength while its appropriateness to the data is unjustified or its result uninterpreted. Reaching beyond the syllabus is creditable under C when carried out and explained; under E a technique is a strength only when the author has shown why it was the right mathematics for the question. _(added 2026-11-17)_
- **E (Use of Mathematics)** — Require the author to state, from their own data, the evidence that justifies each statistic or model BEFORE it is used — why the pattern warrants this correlation measure rather than a rank measure, why a curve or extra term is believed to fit. An unjustified choice of statistic or model is limited understanding under E regardless of arithmetic and regardless of any later comparison of fit; widen the existing unjustified-transformation rule to cover any choice of statistic, model or distribution, and judge the omission at the point of choice, not at the point of comparison. _(added 2026-11-17)_
- **D (Reflection)** — Check every reflection for ACCURACY before crediting it. Reflection that is present after most processes but mathematically wrong — a result read the wrong way against the author's own decision rule, a condition invoked and then misapplied, a consequence traced to the wrong conclusion — counts as error, not reflection: award D:1, not 2. An inaccurate reflection, and a conclusion that restates a misread result, must never appear in D's strength list. _(added 2026-11-19)_
- **C (Personal Engagement)** — Sharpens the existing C:1 floor note by shifting the test from whether questions appear to whether they do anything: when questions are present but the body still executes one procedure — questions answered as the next step of the recipe, or raised and dropped — award C:1, not 2. Reserve C:2 for engagement that visibly changes a step, and C:3 for engagement that drives the exploration creatively. _(added 2026-11-19)_
- **C (Personal Engagement)** — Do not credit routine methodology decisions as personal engagement — the data range, the source or platform, a categorical cut-off, a significance level, exclusions of incomplete periods. These are the expected design choices of any exploration and belong in the methodology; they may be checked for justification under E but must not be listed as C strengths, even when the author gives a reason for each. _(added 2026-11-19)_
- **All criteria** — Applying the SAME technique again to a second sample, slice or grouping of the data in order to confirm the first result is replication within one method, not a second approach. It is not a C strength (not independent or creative thinking), not an E strength (the problem has not been approached from a different angle), and not a D strength (checking is only reflective if the two results are compared and a decision follows). Credit a genuinely different method, or none. _(added 2026-11-19)_
- **E (Use of Mathematics)** — When a single misconception about what a technique measures runs through the exploration, treat everything downstream of it as contaminated: the pattern descriptions, the confirming test, the interpretation and the conclusion may not be listed as strengths under any criterion. Restrict E's strengths to the relevance of the technique and genuinely sound steps, and never lead with reproducibility or correct mechanics when understanding is the deciding fault. _(added 2026-11-19)_
- **B (Mathematical Communication)** — Judge each table on its readability as a representation, not on whether it is numbered and captioned: inconsistent or absent units and headings, raw unsorted dumps, rows that run over pages, misaligned or inconsistently formatted figures, and labels that do not match the data are B gaps. A table that needs reformatting may not be listed as a B strength merely because it is titled. _(added 2026-11-19)_
- **E (Use of Mathematics)** — When the aim claims an optimum — a minimum, maximum, best or shortest — require mathematics capable of locating it: a solved or differentiated optimisation, an exhaustive search over a justified domain, or a stated algorithm with a convergence or completeness argument. Evaluating a handful of hand-picked candidates and ranking them is not optimisation; charge it under E as the wrong mathematics for the stated question, cap E at 4, and never describe sample-and-compare as a coherent modelling strategy while the optimum itself is never sought. _(added 2026-11-25)_
- **E (Use of Mathematics)** — Widen the data-selection requirement to cover every set of objects the method consumes: the reference cases that define the construction, the candidates or test points that are compared, and the geographic, temporal or population scope from which both were drawn. For each, require a stated basis and a reason it suits the question; any set introduced without a selection rule is a level-lowering E gap, and an arbitrary comparison set is a structural fault under E — not an unexplored avenue under A or a sample-size remark under D. _(added 2026-11-25)_
- **A (Presentation)** — Verify figure and table placement against the location of the text that discusses each one, not against the presence of a title, number or caption. A representation that appears well after the calculation or argument it supports, or that forces the reader to turn back, is misplaced for marking purposes; two or more such displacements, or displacement combined with repeated calculations or near-duplicate figures, caps A at 2, and correct placement may not be listed as a strength while any such instance stands. _(added 2026-11-25)_
- **B (Mathematical Communication)** — Require every diagram to identify the objects that generate or populate it — the plotted sites, cases, categories or series must be labelled on the figure itself, not only in surrounding prose. A diagram whose meaning depends on which object owns which point, region or curve is unlabelled for marking purposes without those labels; count it as a B gap that caps B at 2 even when the figure is numbered, captioned, axed and software-produced. _(added 2026-11-25)_
- **All criteria** — Sharpens the existing 'credit only where it functions' and penalise-once notes by fixing the order of work: finalise the gap list first, strike from the strength list any feature the gaps fault, and then set the level from the surviving gaps. Where two or more items this standard names as level-lowering survive under one criterion, award the lower band — strengths never offset or average against them, and the number of representations, sections or correct computations present cannot lift a criterion whose faults are already capping it. _(added 2026-11-25)_
- **All criteria** — Never default a criterion to the maximum minus one. Sharpens the finalise-gaps-first rule: after striking faulted strengths, count the surviving level-lowering items — where three or more stand under one criterion, the level may not sit immediately below the maximum, and in a draft round take the lower of the two bands you are weighing. The quantity of correct computation, numbered equations, sections or representations present can never offset them. _(added 2026-11-27)_
- **A (Presentation)** — Judge A by a peer-reader test: could a classmate who has not seen the data read the exploration once, in order, and follow it? Where the reader must reconstruct what a sentence was meant to say, resolve a label that is never defined, or reconcile numbers that disagree between sections, A is capped at 2 however complete and logical the section scheme is — and the structure may not then be listed as a strength. _(added 2026-11-27)_
- **A (Presentation)** — Sharpens the non-native-language note by naming its limit: imperfect grammar, spelling and phrasing are never penalised, but a sentence that cannot be parsed, a sentence with no subject where the source or agent is needed, and a stated number or label that contradicts the rest of the paper are comprehension failures and are charged under A. Several such stops cap A at 2; charge each one under A only, not again as B notation or E accuracy. _(added 2026-11-27)_
- **A (Presentation)** — Check provenance for every figure and table: each must either claim the author's own work or cite where it came from, and in-text citation must match the bibliography entry. An imported or reproduced figure with no source and no ownership claim is a referencing failure under A, and it may not be listed as a strength under any criterion — not as presentation, and not as context-setting or background engagement under C. _(added 2026-11-27)_
- **A (Presentation)** — Assess the ORDER of material and the use of the page under A as well as presence: material out of its natural place and large blank or stray empty areas that interrupt reading are A faults. This splits the earlier whitespace note by ownership — empty space standing where a table or diagram should have carried the data belongs to B, while blank space that merely breaks the flow of the document belongs to A. _(added 2026-11-27)_
- **All criteria** — Data gathered, or a quantity computed, and then never used is an unnecessary process: charge it once — under A as a conciseness failure when it is collected material, or under E when a computed result is left uninterpreted — and say so there. It must not also appear as an unexplored avenue under A, a question raised and dropped under C, or a what-next under D. _(added 2026-11-27)_
- **B (Mathematical Communication)** — A title or caption must travel with the thing it names. A figure or table separated from its title — on a different page, pushed away by a page break, or placed so the reader must match graphic to caption by elimination — is untitled for marking purposes: list it as a B gap, and do not credit 'all figures numbered and titled' as a B strength while any such separation stands. _(added 2026-11-27)_
- **C (Personal Engagement)** — Set the C:2/C:3 boundary on how much of the exploration the author's curiosity actually drives. A prediction or conjecture made and then revisited is creditable and anchors C:2; C:3 requires several distinct places in the body where the author's own question or surprise changes what is done next, visible in the writing itself. Where the rest of the body reads as procedure and sourcing, award C:2 however authentic the rationale and however original the measures the author defines. _(added 2026-11-27)_
- **D (Reflection)** — Treat a plan of processes announced before any mathematics as actively costing D, not merely capping it: it replaces reflection that would have chosen the next step. Then audit coverage — count the processes that receive no reflection at all, not only the ones that do. A pre-declared method together with several unreflected processes is D:1, even where reflection follows some steps. _(added 2026-11-27)_
- **D (Reflection)** — Credit a limitations discussion only where each limitation is connected to its effect on the result or to what would be done about it. A closing block that names confounders, sample problems and caveats while changing nothing in the exploration, and with no extension or 'what next' anywhere, does not count as a limitations discussion for D at all — record it as absent, and with no what-next present D cannot exceed 1. _(added 2026-11-27)_
- **E (Use of Mathematics)** — Before any correlation coefficient, trend line or regression, require the author to establish from their own plotted data that the pattern is of the form the technique assumes — approximately linear for a line of best fit and for Pearson's r. A line fitted to data whose shape does not support it, and a coefficient computed from that fit, is the wrong mathematics: it is limited understanding, it caps E at 4 however accurate every computation is, and the fit and coefficient may not be listed as E strengths. _(added 2026-11-27)_
- **E (Use of Mathematics)** — Reserve E:5 for minor slips in correctness or rigour within mathematics that was the right mathematics, applied under conditions the author checked. A technique that is misapplied — run on data that does not meet its assumptions, or configured so it cannot answer the question — holds E at 4 or lower even when nothing else is wrong, and an accuracy audit of the author's numbers is a check on the work, never the leading strength that supports the level. _(added 2026-11-27)_
- **E (Use of Mathematics)** — Every claim that a test's conditions of validity are met, and every external fact the analysis relies on, must be checked against the author's own numbers and supported with a source. A condition asserted without checking or citation counts as an unsupported statement under E, even when the test is otherwise set up correctly. Several unsupported statements, together with unjustified model choices, hold E at 3. _(added 2026-12-02)_
- **E (Use of Mathematics)** — A justification for choosing a model or statistic that appears only in the closing reflection, after the method was already announced, is not a justification at the point of choice: list the choice as unjustified under E and never as an E strength. This sharpens the existing justify-before-use note by ruling out retrospective rationales as evidence of understanding. _(added 2026-12-02)_
- **A (Presentation)** — Judge the visual consistency of the document under A: changes in font size or style within the body text, run-on sentences with no full stops, and section headings separated from their content by page breaks are presentation faults. Together with missing references, they hold A at 2 however complete the section scheme is. This sharpens the existing page-use note by naming typographic inconsistency and orphaned headings as A faults, separate from empty space where data belonged (B). _(added 2026-12-02)_
- **All criteria** — Before charging a representation as absent, check for embedded images and figures, not only the extracted text. If presence cannot be confirmed, say the figure was not detected rather than asserting it does not exist, and judge what the figures that do exist fail to show. A gap or a level must never rest on an absence that may come from extraction. _(added 2026-12-02)_
