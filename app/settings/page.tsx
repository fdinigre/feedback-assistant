import { HideNamesSection } from "./_components/HideNamesSection";
import { NewLookSection } from "./_components/NewLookSection";
import { cookies } from "next/headers";
import { LOOK_COOKIE, isNewLook } from "@/lib/look";
import { PreviewSection } from "./_components/PreviewSection";
import { previewOn } from "@/lib/db/preview";
import {
  namesHidden,
  getClassesByProgramme,
} from "@/lib/db/queries";
import {
  getAppSetting,
  getIaChecklist,
  getIaCriterionNotes,
  getIaItemMeanings,
  listAiRequests,
  listAllMarkingInstructions,
  listAssessments,
  listStyleExamples,
} from "@/lib/db/queries";
import { StyleExamplesSection } from "./_components/StyleExamplesSection";
import { MarkingInstructionsSection } from "./_components/MarkingInstructionsSection";
import { ReportCommentSection } from "./_components/ReportCommentSection";
import { getCommentStyle, listCommentModels } from "@/lib/report-comments/style";
import { DEFAULT_STYLE, FIXED_RULES, MODELS_IN_PROMPT } from "@/lib/report-comments/prompt";
import { IaChecklistSection } from "./_components/IaChecklistSection";
import { IaCriterionNotesSection } from "./_components/IaCriterionNotesSection";
import { IaItemMeaningsSection } from "./_components/IaItemMeaningsSection";
import { parseRubricItems } from "@/lib/ia/rubric-items";
import fs from "node:fs";
import path from "node:path";
import { AiRequestLog } from "./_components/AiRequestLog";
import { aiAtOnce, aiProvider } from "@/lib/ai/provider";
import { EffortSection } from "./_components/EffortSection";
import { ClaudeSpeedSection } from "./_components/ClaudeSpeedSection";
import {
  CLAUDE_EFFORT_KEY,
  CLAUDE_KINDS,
  CLAUDE_MODEL_DEFAULT,
  CLAUDE_MODEL_KEY,
  parseClaudeEffort,
  parseClaudeModel,
  type ClaudeEffort,
  type ClaudeKind,
  type ClaudeModel,
} from "@/lib/ai/claude-choice";
import { AT_ONCE_DEFAULT } from "@/lib/ai/queue";
import { AiProviderSection } from "./_components/AiProviderSection";
import { EFFORT_DEFAULTS, EFFORT_SETTING_KEY, parseEffort } from "@/lib/ai/effort";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const newLook = isNewLook((await cookies()).get(LOOK_COOKIE)?.value);
  const aiName = aiProvider() === "gemini" ? "Gemini" : "Claude";
  const commentExamples = listStyleExamples("comment");
  const reportExamples = listStyleExamples("report");
  const aiRequests = listAiRequests().slice(0, 50);
  const markingInstructions = listAllMarkingInstructions();
  const assessmentTitles = Object.fromEntries(listAssessments().map((a) => [a.id, a.title]));
  const iaChecklist = getIaChecklist();
  const iaCriterionNotes = getIaCriterionNotes();
  let rubricText = "";
  try {
    rubricText = fs.readFileSync(path.join(process.cwd(), "specs", "reference", "exploration-rubric-sl-v1.4.txt"), "utf-8");
  } catch {
    // no rubric file: the meanings section doesn't show
  }
  const effort = {
    studentWork: parseEffort(getAppSetting(EFFORT_SETTING_KEY.studentWork)) ?? EFFORT_DEFAULTS.studentWork,
    setup: parseEffort(getAppSetting(EFFORT_SETTING_KEY.setup)) ?? EFFORT_DEFAULTS.setup,
  };
  const claudeModels = Object.fromEntries(
    CLAUDE_KINDS.map((k) => [k, parseClaudeModel(getAppSetting(CLAUDE_MODEL_KEY(k))) ?? CLAUDE_MODEL_DEFAULT[k]])
  ) as Record<ClaudeKind, ClaudeModel>;
  const claudeEfforts = Object.fromEntries(
    CLAUDE_KINDS.map((k) => [k, parseClaudeEffort(getAppSetting(CLAUDE_EFFORT_KEY(k))) ?? "default"])
  ) as Record<ClaudeKind, ClaudeEffort>;

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-2 text-slate-600">
          Configure the assistant&apos;s feedback voice and review exactly what it sends to the AI.
        </p>
      </div>

      <StyleExamplesSection commentExamples={commentExamples} reportExamples={reportExamples} />

      <MarkingInstructionsSection rows={markingInstructions} assessmentTitles={assessmentTitles} />

      {(() => {
        const style = getCommentStyle();
        return (
          <ReportCommentSection
            rules={style.rules}
            example={style.example}
            fixedRules={FIXED_RULES}
            defaultRules={DEFAULT_STYLE.rules}
            defaultExample={DEFAULT_STYLE.example}
            models={listCommentModels().map((m) => ({ id: m.id, text: m.text, before: m.before, className: m.className, semester: m.semester }))}
            modelsInPrompt={MODELS_IN_PROMPT}
            lessons={style.lessons ?? ""}
          />
        );
      })()}

      <HideNamesSection hidden={namesHidden()} />

      <NewLookSection on={newLook} />

      <PreviewSection on={previewOn()} />

      <AiProviderSection current={aiProvider()} />

      {/* The IA settings are only for a teacher with a DP class. */}
      {getClassesByProgramme("DP").length > 0 && (
        <>
          <IaCriterionNotesSection notes={iaCriterionNotes} />

          <IaItemMeaningsSection rubric={parseRubricItems(rubricText)} meanings={getIaItemMeanings()} />

          <IaChecklistSection checklist={iaChecklist} />
        </>
      )}

      {/* Rarely changed, and long: kept one click away. */}
      <details className="rounded-lg border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer text-lg font-medium">
          Advanced: speed and AI effort, the log of what was sent, where your data lives
        </summary>
        <div className="mt-6 space-y-10">
      <ClaudeSpeedSection
        models={claudeModels}
        efforts={claudeEfforts}
        atOnce={aiAtOnce()}
        atOnceDefault={AT_ONCE_DEFAULT[aiProvider()]}
        onClaude={aiProvider() === "claude"}
      />

      <EffortSection current={effort} onGemini={aiProvider() === "gemini"} />

      <section className="look-panel">
        <h2 className="text-lg font-medium">AI request log</h2>
        <p className="mt-1 text-sm text-slate-600">
          Your data is stored only on this computer. AI steps do send text and scan images to
          {" "}{aiName} to be read — but names are replaced with pseudonyms and page 1&rsquo;s name area is
          masked first, and every outbound request is logged here before sending so you can open any
          prompt file and check. Note: only the pages you mask are hidden in the scan images (page 1
          always, plus any page you add — unless you set an assessment&rsquo;s papers as carrying no
          names, when a typed PDF is checked for class-list names instead), and the guard checks
          text, not the pixels of unmasked pages. Showing the last {aiRequests.length} request
          {aiRequests.length === 1 ? "" : "s"}.
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 px-4">
          {aiRequests.length === 0 ? (
            <p className="py-4 text-sm text-slate-500">No AI requests logged yet.</p>
          ) : (
            <AiRequestLog requests={aiRequests} />
          )}
        </div>
      </section>

      <section className="look-panel">
        <h2 className="text-lg font-medium">About this data</h2>
        <div className="mt-3 space-y-2 rounded-lg border border-slate-200 p-4 text-sm text-slate-700">
          <p>
            Everything this app knows lives locally, in this project&apos;s <code>data/</code>{" "}
            directory: the SQLite database (<code>data/app.db</code>), uploaded submission PDFs,
            extracted pages, and every logged AI prompt/response pair. Nothing is stored in the
            cloud.
          </p>
          <p>
            Student identity is protected before anything reaches the AI: page-1 name masking
            blacks out the handwritten name on the scan, and every student is referred to by a
            generated pseudonym (e.g. <code>S-0421</code>) instead of their real name in prompts.
            Per school policy, both first and last names are removed — a hard guard refuses to send
            (and logs nothing) if any roster name, first name included, is still present in the text.
          </p>
        </div>
      </section>
        </div>
      </details>
    </div>
  );
}
