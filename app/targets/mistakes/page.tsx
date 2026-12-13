import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { listMistakeCategories } from "@/lib/db/mistake-categories";
import { CategoryCard, NewCategoryForm, SuggestButton } from "./CategoryForms";

export const dynamic = "force-dynamic";

/**
 * The teacher's own kinds of mistake: what a question that lost marks is sorted
 * into, for the class view of an assessment and each student's patterns.
 */
export default async function MistakeCategoriesPage() {
  const active = listMistakeCategories("active");
  const suggested = listMistakeCategories("suggested");
  const plain = (c: (typeof active)[number]) => ({
    id: c.id,
    name: c.name,
    about: c.about,
    definition: c.definition,
    notThis: c.notThis,
  });

  return (
    <div className="space-y-10">
      <div>
        <Breadcrumb items={[{ href: "/targets", label: "Targets" }, { label: "Kinds of mistake" }]} />
        <h1 className="mt-2 text-3xl font-semibold">Kinds of mistake</h1>
        <p className="mt-2 max-w-[68ch] text-[15px] text-slate-700">
          When a paper is marked, each question that lost marks is sorted into one of these, so you can see
          what a class or a student keeps getting wrong. The list is yours: write your own, or have the app
          read the marking already on file and suggest some. Nothing is sorted into a suggestion until you
          add it to your list.
        </p>
        <div className="mt-4">
          <SuggestButton />
        </div>
      </div>

      {suggested.length > 0 && (
        <section className="look-panel">
          <h2 className="text-2xl font-semibold">Suggested, waiting for you</h2>
          <p className="mt-1 text-sm text-slate-600">Reword any of them before adding it.</p>
          <ul className="mt-4 space-y-3">
            {suggested.map((c) => (
              <CategoryCard key={c.id} category={plain(c)} suggested />
            ))}
          </ul>
        </section>
      )}

      <section className="look-panel">
        <h2 className="text-2xl font-semibold">My list</h2>
        {active.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            No kinds of mistake yet, so lost marks are not being sorted. Add one below or use the button above.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {active.map((c) => (
              <CategoryCard key={c.id} category={plain(c)} />
            ))}
          </ul>
        )}
      </section>

      <section className="look-panel">
        <h2 className="text-2xl font-semibold">Add one of your own</h2>
        <div className="mt-4">
          <NewCategoryForm />
        </div>
      </section>
    </div>
  );
}
