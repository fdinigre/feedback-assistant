/**
 * The fixed list of prior-knowledge learning targets.
 *
 * A core skill (lib/errors/core-skills.ts) says WHAT broke down ("Fractions");
 * a target says exactly which habit to build ("I can find the negative
 * reciprocal of a number..."). Every marking comment is matched to one of these,
 * never to a fresh sentence, so the same slip is the same target for every
 * student and can be counted, charted and followed over a year.
 *
 * The ids are stored in the database, so they are stable: reword a `statement`
 * freely, never an `id`. A slip that fits nothing here is not forced into the
 * nearest target; it goes to the teacher as a suggestion (lib/db/skill-targets.ts).
 */

export type SkillTargetDef = {
  id: string;
  /** A core-skill id from core-skills.ts. */
  skill: string;
  /** Written for the student: an "I can" statement in proper mathematical language. */
  statement: string;
  /** What the marking sounds like when this is the slip. Read by the classifier, not shown. */
  hint: string;
  /** Few or no examples on file yet; kept because the skill's definition covers it. */
  provisional?: boolean;
};

export const SKILL_TARGETS: SkillTargetDef[] = [
  // ---- Integers and signs ------------------------------------------------
  {
    id: "integers-signs.keep-sign",
    skill: "integers-signs",
    statement: "I can keep a negative sign attached to its number on every line of working.",
    hint: "a minus sign dropped, missing, flipped or lost between lines; the sign of an answer is wrong",
  },
  {
    id: "integers-signs.subtract-negative",
    skill: "integers-signs",
    statement: "I can subtract a negative number by adding its opposite, so 2 − (−4) = 6.",
    hint: "evaluates 2 - (-4) or a - (-b) wrongly; subtracting a negative treated as subtracting",
  },
  {
    id: "integers-signs.product-quotient",
    skill: "integers-signs",
    statement:
      "I can decide the sign of a product or quotient: two negatives give a positive, and a negative with a positive gives a negative.",
    hint: "-3(-2) = -6; a negative divided by a negative given as negative; sign of a product or quotient wrong",
  },
  {
    id: "integers-signs.cash-flow-signs",
    skill: "integers-signs",
    statement:
      "I can enter money paid out as a negative value and money received as a positive value in the finance solver.",
    hint: "PV and FV with the same sign in the TVM/finance solver; a payment entered with the wrong sign",
    provisional: true,
  },

  // ---- Fractions ---------------------------------------------------------
  {
    id: "fractions.evaluate-division",
    skill: "fractions",
    statement:
      "I can evaluate a division and write the result as a fraction or decimal, so 1 ÷ 2 = ½ and 6 ÷ 4 = 3/2.",
    hint: "1 ÷ 2 given as 2 or 1; 6/4 or 5/2 converted wrongly; a fraction turned into a whole number; mis-evaluated division",
  },
  {
    id: "fractions.simplify",
    skill: "fractions",
    statement:
      "I can simplify a fraction fully by dividing the numerator and denominator by a common factor.",
    hint: "mis-simplifies a numerator or denominator; wrong denominator left after simplifying; a fraction not fully simplified",
  },
  {
    id: "fractions.negative-reciprocal",
    skill: "fractions",
    statement:
      "I can find the negative reciprocal of a number by flipping the fraction and changing its sign.",
    hint: "perpendicular gradient: the negative reciprocal is not taken, or only flipped, or only negated",
  },
  {
    id: "fractions.multiply-by-whole",
    skill: "fractions",
    statement:
      "I can multiply a fraction by a whole number by multiplying the numerator and keeping the denominator.",
    hint: "(1/3)(-2) evaluated as -2; a fraction times a whole number loses its denominator",
  },
  {
    id: "fractions.common-denominator",
    skill: "fractions",
    statement: "I can add and subtract fractions by first writing them over a common denominator.",
    hint: "-3/3 + 2/3 wrong; denominators added; no common denominator found",
  },
  {
    id: "fractions.clear-fractions",
    skill: "fractions",
    statement: "I can clear the fractions in an equation by multiplying every term by the denominator.",
    hint: "clears the fraction incorrectly, leaving the wrong denominator; not every term multiplied",
  },

  // ---- Order of operations ----------------------------------------------
  {
    id: "order-of-operations.keep-brackets",
    skill: "order-of-operations",
    statement: "I can keep the brackets an expression needs, so 2(x + 5) is not written as 2x + 5.",
    hint: "brackets dropped so only part of an expression is multiplied; an expression entered without its brackets",
  },
  {
    id: "order-of-operations.order",
    skill: "order-of-operations",
    statement:
      "I can follow the order of operations, including working out a whole numerator and denominator before dividing.",
    hint: "operations done in the wrong order; adds before multiplying; a numerator evaluated without its denominator",
  },

  // ---- Algebraic manipulation -------------------------------------------
  {
    id: "algebraic-manipulation.expand-bracket",
    skill: "algebraic-manipulation",
    statement: "I can expand a bracket by multiplying every term inside it and keeping each sign.",
    hint: "2(x - 1) expanded as 2x + 1; the bracket not distributed across both terms; a term inside the bracket left out",
  },
  {
    id: "algebraic-manipulation.square-bracket",
    skill: "algebraic-manipulation",
    statement:
      "I can expand a squared bracket by multiplying it by itself, so (a + b)² = a² + 2ab + b².",
    hint: "(a+b)^2 written as a^2 + b^2; each term of a bracket squared separately; a squared bracket expanded term by term",
  },
  {
    id: "algebraic-manipulation.like-terms",
    skill: "algebraic-manipulation",
    statement: "I can collect like terms by adding only terms with the same letters and powers.",
    hint: "two equal terms added as if they were one; unlike terms combined; a sum of like terms simplified wrongly",
  },
  {
    id: "algebraic-manipulation.valid-steps",
    skill: "algebraic-manipulation",
    statement:
      "I can check that each line of working follows from the one before, cancelling common factors but never terms.",
    hint: "invalid manipulation; terms cancelled illegally; a rearrangement that does not follow; muddled algebra",
  },
  {
    id: "algebraic-manipulation.algebraic-fractions",
    skill: "algebraic-manipulation",
    statement:
      "I can simplify an algebraic fraction by using a common denominator or cancelling common factors.",
    hint: "an algebraic or complex fraction inverted or combined wrongly; a wrong denominator when combining fractions",
  },

  // ---- Solving equations -------------------------------------------------
  {
    id: "solving-equations.inverse-operation",
    skill: "solving-equations",
    statement:
      "I can use inverse operations to undo each step: subtract to undo adding, divide to undo multiplying.",
    hint: "adds when it should subtract; multiplies when it should divide; the wrong inverse operation used",
  },
  {
    id: "solving-equations.both-sides",
    skill: "solving-equations",
    statement: "I can do the same operation to every term on both sides of an equation.",
    hint: "adds to one side only; divides only some terms; one equation multiplied but not every term",
  },
  {
    id: "solving-equations.isolate",
    skill: "solving-equations",
    statement:
      "I can keep rearranging until the unknown is on its own, collecting all its terms first.",
    hint: "stops before the letter is isolated; x terms not collected; divides each side instead of collecting",
  },
  {
    id: "solving-equations.inequality-flip",
    skill: "solving-equations",
    statement:
      "I can reverse the inequality sign when I multiply or divide both sides by a negative number.",
    hint: "divides by a negative without reversing the inequality; flips the sign when not dividing by a negative",
  },
  {
    id: "solving-equations.inequality-boundary",
    skill: "solving-equations",
    statement:
      "I can write the boundary values of an inequality correctly, using < or ≤ as the question needs.",
    hint: "strict versus non-strict sign wrong (< instead of ≤); an endpoint wrong; a boundary value missing",
  },
  {
    id: "solving-equations.form-equation",
    skill: "solving-equations",
    statement:
      "I can write an equation from the information given, with the correct expression on each side.",
    hint: "an equation set up the wrong way round; the two expressions never equated; no equation formed",
  },
  {
    id: "solving-equations.eliminate",
    skill: "solving-equations",
    statement:
      "I can solve simultaneous equations by eliminating a variable, multiplying every term of an equation when needed.",
    hint: "neither equation multiplied to eliminate a variable; a variable not eliminated; elimination done wrongly",
  },
  {
    id: "solving-equations.use-restriction",
    skill: "solving-equations",
    statement:
      "I can use a restriction in the question to reject a solution that does not fit.",
    hint: "a negative root or an out-of-range solution kept although the question restricts the value",
  },

  // ---- Substitution ------------------------------------------------------
  {
    id: "substitution.pair-coordinates",
    skill: "substitution",
    statement:
      "I can substitute coordinates by pairing each x-value with the x-position and each y-value with the y-position.",
    hint: "x and y values mixed up in the midpoint, gradient or distance formula; coordinates swapped or paired wrongly",
  },
  {
    id: "substitution.show-substitution",
    skill: "substitution",
    statement:
      "I can show the substitution step, such as putting a point into an equation to find the constant.",
    hint: "no substitution shown; a point never put into the equation; no attempt to substitute the values",
  },
  {
    id: "substitution.right-value",
    skill: "substitution",
    statement:
      "I can substitute the value that each part of a formula stands for, such as half the base rather than the whole base.",
    hint: "the wrong length or value placed in a formula, e.g. half-base versus base, or the wrong figure number",
  },
  {
    id: "substitution.copy-values",
    skill: "substitution",
    statement: "I can copy values from the question exactly when I substitute them.",
    hint: "a value miscopied (16 as 6); a number changed between lines; the wrong value entered",
  },

  // ---- Powers, roots and surds ------------------------------------------
  {
    id: "powers-roots.square-number",
    skill: "powers-roots",
    statement: "I can square a number by multiplying it by itself, so 4² = 16, not 8.",
    hint: "squares by doubling; 5^2 as 10; (-5)^2 wrong; a square left unevaluated",
  },
  {
    id: "powers-roots.keep-square-root",
    skill: "powers-roots",
    statement:
      "I can keep the square or root sign in my working until I deliberately take the root.",
    hint: "the square dropped; the square root dropped; a root split over a sum; a bare radical left",
  },
  {
    id: "powers-roots.plus-minus",
    skill: "powers-roots",
    statement: "I can give both the positive and negative root when I solve x² = k.",
    hint: "only the positive root; no ± ; the negative root never taken or written backwards",
  },
  {
    id: "powers-roots.conjugate",
    skill: "powers-roots",
    statement:
      "I can rationalise a denominator by multiplying the numerator and denominator by the conjugate.",
    hint: "multiplies by the surd instead of the conjugate; the wrong sign in the conjugate; does not rationalise",
  },
  {
    id: "powers-roots.simplify-surds",
    skill: "powers-roots",
    statement: "I can simplify surds and add like surds, so 5√3 + 5√3 = 10√3.",
    hint: "a surd simplified or added wrongly; radicals added incorrectly; 1 + √5 turned into 1 + 25",
  },
  {
    id: "powers-roots.square-surd",
    skill: "powers-roots",
    statement: "I can square a term that contains a root, so (6√2)² = 36 × 2 = 72.",
    hint: "(6√2)^2 evaluated as 12, 6×2 or 6+2; (√3)^2 wrong",
  },
  {
    id: "powers-roots.power-of-product",
    skill: "powers-roots",
    statement: "I can apply a power to the whole term, including its coefficient, so (2y)² = 4y².",
    hint: "a power applied to the letter only and not the coefficient; (y√2)^2 given as y^2",
  },
  {
    id: "powers-roots.exponentials",
    skill: "powers-roots",
    statement: "I can write an exponential expression with its base, such as 120e^(−2.42).",
    hint: "the base e missing; an exponential written or evaluated without its base",
  },

  // ---- Percentages and ratio --------------------------------------------
  {
    id: "percentages-ratio.times-100",
    skill: "percentages-ratio",
    statement: "I can convert a decimal or fraction to a percentage by multiplying by 100.",
    hint: "never multiplies by 100; a percentage error left as a decimal",
  },
  {
    id: "percentages-ratio.common-ratio",
    skill: "percentages-ratio",
    statement:
      "I can find a common ratio by dividing a term by the term before it, the right way round.",
    hint: "multiplies consecutive terms instead of dividing; a ratio written upside down (9 instead of one-ninth)",
  },

  // ---- Applying maths in context ----------------------------------------
  {
    id: "applied-context.add-or-subtract",
    skill: "applied-context",
    statement:
      "I can decide from the situation whether to add or subtract a quantity, such as a fee that reduces a balance.",
    hint: "a fee or expense ADDED to a flow or balance instead of subtracted; the direction of a change misread",
  },
  {
    id: "applied-context.choose-quantity",
    skill: "applied-context",
    statement:
      "I can pick out the quantity each step needs from the information given, such as a rate (gradient) rather than a speed.",
    hint: "divides by the speeds instead of the litres-per-km gradients; the fuel price mixed into coordinates; side lengths used instead of areas; the wrong bank's fee used",
  },
  {
    id: "applied-context.include-every-amount",
    skill: "applied-context",
    statement:
      "I can include every given amount in my model, such as the starting balance, a monthly fee or a constant.",
    hint: "the starting balance omitted; a monthly fee never subtracted; the intercept changed; a constant term left out of a model",
  },
  {
    id: "applied-context.interpret-gradient-intercept",
    skill: "applied-context",
    statement:
      "I can interpret the gradient as a rate of change and the y-intercept as the starting value, using the units of the problem.",
    hint: "the slope read as the y-intercept; the slope labelled as the number of months; a gradient not interpreted in context",
  },
  {
    id: "applied-context.define-variables",
    skill: "applied-context",
    statement:
      "I can state what each variable represents, with its units, before I use it.",
    hint: "letters used that were never defined; variables defined inconsistently between steps",
    provisional: true,
  },
];

export const SKILL_TARGET_BY_ID = new Map(SKILL_TARGETS.map((t) => [t.id, t]));

export function isSkillTargetId(value: unknown): value is string {
  return typeof value === "string" && SKILL_TARGET_BY_ID.has(value);
}

/** Cheap check that one list entry can be written as a closed-list line for the classifier. */
export function targetPromptLine(t: Pick<SkillTargetDef, "id" | "statement" | "hint">): string {
  return `  ${t.id}\n    ${t.statement}\n    sounds like: ${t.hint}`;
}

/** The closed list as the classifier sees it, grouped by core skill. */
export function targetPromptBlock(
  targets: Pick<SkillTargetDef, "id" | "skill" | "statement" | "hint">[] = SKILL_TARGETS
): string {
  const skills: string[] = [];
  for (const t of targets) if (!skills.includes(t.skill)) skills.push(t.skill);
  return skills
    .map(
      (skill) =>
        `[${skill}]\n` +
        targets
          .filter((t) => t.skill === skill)
          .map(targetPromptLine)
          .join("\n")
    )
    .join("\n\n");
}
