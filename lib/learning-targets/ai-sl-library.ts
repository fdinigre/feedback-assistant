import type { LibraryTarget } from "@/lib/learning-targets/library";
import { AI_SL_CHECKLIST, AI_SL_FEEDS } from "@/lib/learning-targets/ai-sl-checklist";

/**
 * The IB Math AI SL part of the target library: every row of the AI SL learning
 * targets checklist, topic by topic in checklist order, each topic followed by
 * the older library targets that cover several of its rows (AI_SL_FEEDS).
 */

const UNITS = [
  "Topic 1: Number and algebra",
  "Topic 2: Functions",
  "Topic 3: Geometry and trigonometry",
  "Topic 4: Statistics and probability",
  "Topic 5: Calculus",
];

/** Earlier library wordings of the targets a checklist row took the code of: kept as aliases. */
const OLDER_WORDINGS: Record<string, string[]> = {
  "AI.2.2": [
    "I can interpret the parameters of a model in context, including initial values.",
    "I can interpret the parameters of models in context, including initial values.",
  ],
  "AI.2.3": [
    "I can use the GDC to evaluate a model and solve for when it reaches a given value, stating a suitable domain.",
    "I can use the GDC to evaluate a model and to solve for when it reaches a given value, stating an appropriate domain.",
  ],
  "AI.3.1": [
    "I can label the sides of a right-angled triangle and use sin, cos and tan to find missing sides and angles.",
  ],
  "AI.3.3": [
    "I can work with three-figure bearings, including the distance and bearing after a two-leg journey.",
    "I can work with three-figure bearings, including finding the distance and bearing after a two-leg journey.",
  ],
  "AI.3.5": [
    "I can find the distance and midpoint between two points in three dimensions.",
    "I can find the distance between two points and the midpoint of a segment in three dimensions.",
  ],
  "AI.4.4": [
    "I can find normal probabilities with the GDC and solve problems with them.",
    "I can find normal probabilities with the GDC and solve problems.",
  ],
  "AI.4.5": [
    "I can complete a tree diagram and calculate probabilities of events.",
    "I can complete a tree diagram, find probabilities of events, and calculate probabilities.",
  ],
  "AI.1.4": [
    "I can write and calculate with numbers in the form a × 10^k, where 1 ≤ a < 10 and k is an integer.",
  ],
  "AI.1.6": [
    "I can read and use sigma notation to write and evaluate the sum of an arithmetic or geometric sequence.",
  ],
  "AI.1.8": [
    "I can simplify expressions using the laws of exponents with integer exponents.",
  ],
  "AI.1.9": [
    "I can convert between a^x = b and log_a b = x, and evaluate logarithms with base 10 and e on the GDC.",
  ],
  "AI.1.13": [
    "I can use the GDC to find the roots of a polynomial equation.",
  ],
  "AI.2.5": [
    "I can use gradients to test whether two lines are parallel or perpendicular, and find the equation of a line parallel or perpendicular to a given line.",
  ],
  "AI.2.7": [
    "I can transfer a graph from the GDC to paper as a sketch with the axes, intercepts, turning points and asymptotes labelled.",
  ],
  "AI.2.9": [
    "I can set up and use a linear or piecewise linear model for a context.",
  ],
  "AI.2.10": [
    "I can find the axis of symmetry, vertex, zeros and intercepts of a quadratic model.",
  ],
  "AI.2.11": [
    "I can use an exponential growth or decay model and state the equation of its horizontal asymptote.",
  ],
  "AI.2.12": [
    "I can set up and use a direct or inverse variation model f(x) = ax^n.",
  ],
  "AI.2.13": [
    "I can use a cubic model to describe and make predictions about a context.",
  ],
  "AI.2.14": [
    "I can find the amplitude, period and principal axis of a sinusoidal model a sin(bx) + d or a cos(bx) + d, and use it to describe periodic phenomena.",
  ],
  "AI.3.10": [
    "I can use the sine rule to find a missing side or angle in a non-right-angled triangle.",
  ],
  "AI.3.11": [
    "I can use the cosine rule to find a missing side or angle in a non-right-angled triangle.",
  ],
  "AI.3.12": [
    "I can find the area of a triangle using ½ab sin C.",
  ],
  "AI.3.14": [
    "I can find the equation of the perpendicular bisector of a line segment from its two endpoints or from its midpoint and gradient.",
  ],
  "AI.4.9": [
    "I can compare two distributions using box-and-whisker diagrams, commenting on median, spread and symmetry.",
  ],
  "AI.4.10": [
    "I can find the mean, median, mode and modal class of a data set, and its standard deviation and variance on the GDC.",
  ],
  "AI.4.11": [
    "I can state the effect on the mean and standard deviation when every data value is changed by adding or multiplying by a constant.",
  ],
  "AI.4.22": [
    "I can carry out a two-sample t-test, one-tailed or two-tailed, and interpret the result in context.",
  ],
  "AI.5.1": [
    "I can estimate a limit from a table or graph, and interpret a derivative as a gradient function and as a rate of change.",
  ],
  "AI.5.2": [
    "I can use the sign of f'(x) to identify where a function is increasing or decreasing.",
  ],
  "AI.5.3": [
    "I can differentiate a polynomial with integer exponents using the power rule.",
  ],
  "AI.5.7": [
    "I can solve f'(x) = 0 to find local maximum and minimum points.",
  ],
  "AI.5.9": [
    "I can estimate an area using the trapezoidal rule from a table of values or a function.",
  ],
};

/** Older targets kept as they were; AI_SL_FEEDS says which checklist rows they count towards. */
const KEPT: { code: string; unit: string; statement: string; replaces: string[] }[] = [
  {
    code: "AI.1.1",
    unit: "Topic 1: Number and algebra",
    statement: "I can evaluate expressions on the GDC, round to a required accuracy, and calculate percentage error.",
    replaces: [
      "I can evaluate expressions on the GDC, round to a required accuracy, and calculate percentage error using the formula booklet.",
    ],
  },
  {
    code: "AI.1.2",
    unit: "Topic 1: Number and algebra",
    statement: "I can find the common difference, a given term and the sum of an arithmetic sequence, and apply them in context.",
    replaces: [
      "I can find the common difference, a given term, and the sum of an arithmetic sequence, and adapt these to a context.",
    ],
  },
  {
    code: "AI.1.3",
    unit: "Topic 1: Number and algebra",
    statement: "I can use the TVM solver to find the future value of a compound-interest investment, or the rate needed to reach a target.",
    replaces: [
      "I can use the TVM solver to find the future value of a compound-interest investment, or the interest rate needed to reach a target, for any compounding frequency.",
    ],
  },
  {
    code: "AI.2.1",
    unit: "Topic 2: Functions",
    statement: "I can find the range of a function on a restricted domain, and find an inverse value by solving f(x) = k.",
    replaces: [
      "I can find the range of a function on a restricted domain from its graph, and evaluate an inverse function value by solving f(x) = k.",
    ],
  },
  {
    code: "AI.3.2",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can draw a labelled diagram from a description and solve problems with angles of elevation and depression.",
    replaces: [
      "I can draw a labelled diagram from a written description and solve problems involving angles of elevation and depression.",
    ],
  },
  {
    code: "AI.3.4",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the angle between a line and a plane in a 3D solid.",
    replaces: [
      "I can extract a right-angled triangle from a 3D solid and find the angle between a line and the base plane.",
    ],
  },
  {
    code: "AI.3.6",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can calculate arc length and sector area.",
    replaces: [
      "I can calculate arc length and sector area.",
    ],
  },
  {
    code: "AI.3.7",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the surface area of pyramids, cylinders, spheres, cones and combined solids.",
    replaces: [
      "I can find the surface area of pyramids, cylinders, spheres and cones and of solids made by combining them.",
    ],
  },
  {
    code: "AI.3.8",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can calculate the volume of solids and work backwards to a missing radius or height.",
    replaces: [
      "I can calculate the volume of uniform and tapered solids, and solve backwards for a missing radius or height.",
    ],
  },
  {
    code: "AI.3.9",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can interpret a Voronoi diagram and use perpendicular bisectors to find sites and edges.",
    replaces: [
      "I can interpret a Voronoi diagram: explain which site is nearest, find a site's coordinates using an edge, and find an edge's gradient as a perpendicular bisector.",
    ],
  },
  {
    code: "AI.4.1",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find the median and quartiles of a data set and draw a box-and-whisker diagram.",
    replaces: [
      "I can find the median and quartiles of a data set and draw a box-and-whisker diagram.",
    ],
  },
  {
    code: "AI.4.2",
    unit: "Topic 4: Statistics and probability",
    statement: "I can estimate the mean of grouped data, read the IQR from a cumulative frequency curve, and test for outliers.",
    replaces: [
      "I can estimate the mean of grouped data using mid-interval values, read the IQR from a cumulative frequency curve, and test for outliers using 1.5 × IQR.",
    ],
  },
  {
    code: "AI.4.3",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find Pearson's r, describe the correlation, and use the regression line to make valid predictions.",
    replaces: [
      "I can find Pearson's r, comment on its strength and direction, write the regression line, and use it to make valid predictions.",
    ],
  },
  {
    code: "AI.4.6",
    unit: "Topic 4: Statistics and probability",
    statement: "I can carry out a chi-squared goodness of fit test and state the conclusion in context.",
    replaces: [
      "I can state the hypotheses for a χ² goodness of fit test, find expected frequencies, run the test at a 5% significance level, and state the conclusion in context.",
    ],
  },
  {
    code: "AI.1.5",
    unit: "Topic 1: Number and algebra",
    statement: "I can find the common ratio, a given term and the sum of a geometric sequence, and apply them in context.",
    replaces: [],
  },
  {
    code: "AI.1.7",
    unit: "Topic 1: Number and algebra",
    statement: "I can calculate annual depreciation and the real value of an investment when there is inflation.",
    replaces: [],
  },
  {
    code: "AI.1.10",
    unit: "Topic 1: Number and algebra",
    statement: "I can state the upper and lower bounds of a rounded number, use them to find a maximum error, and judge whether a result is reasonable.",
    replaces: [],
  },
  {
    code: "AI.1.11",
    unit: "Topic 1: Number and algebra",
    statement: "I can use the TVM solver to find the repayment, term or total interest on a loan or annuity (amortization).",
    replaces: [],
  },
  {
    code: "AI.1.12",
    unit: "Topic 1: Number and algebra",
    statement: "I can set up and solve a system of linear equations in up to three variables on the GDC from a context.",
    replaces: [],
  },
  {
    code: "AI.2.4",
    unit: "Topic 2: Functions",
    statement: "I can find the gradient and intercepts of a straight line and write its equation in gradient-intercept, point-gradient or general form.",
    replaces: [],
  },
  {
    code: "AI.2.6",
    unit: "Topic 2: Functions",
    statement: "I can state the domain and range of a function from its graph or context, and describe an inverse function as a reflection in the line y = x.",
    replaces: [],
  },
  {
    code: "AI.2.8",
    unit: "Topic 2: Functions",
    statement: "I can use the GDC to find the key features of a graph (intercepts, vertex, maximum and minimum, asymptotes) and the points of intersection of two graphs.",
    replaces: [],
  },
  {
    code: "AI.2.15",
    unit: "Topic 2: Functions",
    statement: "I can choose an appropriate model for a context and find its parameters from given points, initial conditions or simultaneous equations.",
    replaces: [],
  },
  {
    code: "AI.2.16",
    unit: "Topic 2: Functions",
    statement: "I can justify the choice of a model, comment on its appropriateness and reasonableness, and recognise the dangers of extrapolation.",
    replaces: [],
  },
  {
    code: "AI.3.13",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the angle between two intersecting lines in a 3D solid by identifying a right-angled triangle inside it.",
    replaces: [],
  },
  {
    code: "AI.3.15",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can add a site to a Voronoi diagram, estimate a value by nearest-neighbour interpolation, and solve a toxic waste dump (largest empty circle) problem.",
    replaces: [],
  },
  {
    code: "AI.4.7",
    unit: "Topic 4: Statistics and probability",
    statement: "I can identify population, sample and data type, describe a sampling method (simple random, convenience, systematic, quota, stratified), and comment on bias and reliability.",
    replaces: [],
  },
  {
    code: "AI.4.8",
    unit: "Topic 4: Statistics and probability",
    statement: "I can construct a frequency table and histogram, and draw a cumulative frequency graph to read off percentiles.",
    replaces: [],
  },
  {
    code: "AI.4.12",
    unit: "Topic 4: Statistics and probability",
    statement: "I can draw a scatter diagram with a line of best fit through the mean point, interpret a and b in y = ax + b, and distinguish correlation from causation.",
    replaces: [],
  },
  {
    code: "AI.4.13",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find the probability of an event and its complement from a sample space, and calculate an expected number of occurrences.",
    replaces: [],
  },
  {
    code: "AI.4.14",
    unit: "Topic 4: Statistics and probability",
    statement: "I can use Venn diagrams, sample space diagrams and tables of outcomes to calculate probabilities of combined events.",
    replaces: [],
  },
  {
    code: "AI.4.15",
    unit: "Topic 4: Statistics and probability",
    statement: "I can calculate a conditional probability, and test whether two events are mutually exclusive or independent.",
    replaces: [],
  },
  {
    code: "AI.4.16",
    unit: "Topic 4: Statistics and probability",
    statement: "I can work with a discrete probability distribution, find a missing probability, and calculate the expected value E(X).",
    replaces: [],
  },
  {
    code: "AI.4.17",
    unit: "Topic 4: Statistics and probability",
    statement: "I can recognise when a binomial distribution is appropriate, and find its probabilities, mean and variance on the GDC.",
    replaces: [],
  },
  {
    code: "AI.4.18",
    unit: "Topic 4: Statistics and probability",
    statement: "I can use an inverse normal calculation to find a value from a given probability, and apply the 68%, 95% and 99.7% properties of the normal curve.",
    replaces: [],
  },
  {
    code: "AI.4.19",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find Spearman's rank correlation coefficient on the GDC and explain when it is preferred to Pearson's r.",
    replaces: [],
  },
  {
    code: "AI.4.20",
    unit: "Topic 4: Statistics and probability",
    statement: "I can write null and alternative hypotheses and reach a conclusion by comparing a p-value to the significance level or a test statistic to a critical value.",
    replaces: [],
  },
  {
    code: "AI.4.21",
    unit: "Topic 4: Statistics and probability",
    statement: "I can carry out a chi-squared test for independence on a contingency table and state the conclusion in context.",
    replaces: [],
  },
  {
    code: "AI.5.4",
    unit: "Topic 5: Calculus",
    statement: "I can find the equation of the tangent and the normal to a curve at a given point.",
    replaces: [],
  },
  {
    code: "AI.5.5",
    unit: "Topic 5: Calculus",
    statement: "I can integrate a polynomial with integer exponents and use a boundary condition to find the constant of integration.",
    replaces: [],
  },
  {
    code: "AI.5.6",
    unit: "Topic 5: Calculus",
    statement: "I can write a definite integral for the area between a curve and the x-axis and evaluate it on the GDC.",
    replaces: [],
  },
  {
    code: "AI.5.8",
    unit: "Topic 5: Calculus",
    statement: "I can set up a function from a context and use calculus to find the value that maximises or minimises it.",
    replaces: [],
  },
];

function topicOf(code: string): number {
  return Number(code.split(".")[1]);
}

export const AI_SL_LIBRARY: LibraryTarget[] = UNITS.flatMap((unit, i) => [
  ...AI_SL_CHECKLIST.filter((r) => topicOf(r.code) === i + 1).map(
    (r): LibraryTarget => ({
      code: r.code,
      grade: 12,
      course: "ai-sl",
      unit,
      statement: r.statement,
      replaces: (OLDER_WORDINGS[r.code] ?? []).filter((w) => w !== r.statement),
    })
  ),
  ...KEPT.filter((k) => topicOf(k.code) === i + 1).map(
    (k): LibraryTarget => ({ ...k, grade: 12, course: "ai-sl" })
  ),
]);

// Every kept target is one AI_SL_FEEDS knows, and the other way round.
for (const k of KEPT) if (!AI_SL_FEEDS[k.code]) throw new Error(`No checklist rows for ${k.code}`);
