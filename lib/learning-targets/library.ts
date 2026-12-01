/**
 * The fixed list of assessment learning targets: one wording per target, grouped
 * by course and unit, so the same skill reads the same on every paper and the
 * class and student views can group them. Codes never change; a reworded target
 * keeps its code and so its history.
 *
 * `replaces` are older wordings (from earlier papers, and cover-page wording).
 * On startup the database migration points any question still using one of them
 * at the library target and keeps the old wording as an alias, so the same cover
 * text on a future paper lands on the same target.
 */

export type CourseKey = "myp9" | "ai-sl" | "fm";

export const COURSES: { key: CourseKey; label: string; grade: 9 | 10 | 11 | 12 }[] = [
  { key: "myp9", label: "MYP Year 9", grade: 9 },
  { key: "ai-sl", label: "IB Math AI SL", grade: 12 },
  { key: "fm", label: "Financial Math", grade: 12 },
];

export type LibraryTarget = {
  code: string;
  grade: 9 | 10 | 11 | 12;
  course: CourseKey;
  unit: string;
  statement: string;
  replaces: string[];
};

export const TARGET_LIBRARY: LibraryTarget[] = [
  {
    code: "9.EM.1",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find the gradient of a line through two points.",
    replaces: [
      "I can find the slope/gradient between two sets of co-ordinates.",
    ],
  },
  {
    code: "9.EM.2",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find the midpoint of two points, and work backwards from a midpoint to an unknown endpoint.",
    replaces: [
      "I can find the midpoint between two sets of co-ordinates.",
      "Use the midpoint formula in reverse to find an unknown endpoint of a line segment.",
      "Use the midpoint formula to find the coordinates of an unknown endpoint",
    ],
  },
  {
    code: "9.EM.3",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find the distance between two points, and use it to find an unknown coordinate or to show a property of a shape.",
    replaces: [
      "I can find the distance between two points on a co-ordinate plane.",
      "Use the distance formula to show that a triangle is isosceles.",
      "Use the distance formula to find an unknown coordinate given a fixed distance between two points.",
      "Use the distance formula with surds to find unknown coordinate values",
    ],
  },
  {
    code: "9.EM.4",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can identify the gradient and y-intercept from the equation of a line.",
    replaces: [
      "I can identify the gradient and y-intercept from the equation of a line.",
    ],
  },
  {
    code: "9.EM.5",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find the equation of a line from two points, or from a point and the gradient.",
    replaces: [
      "Find the equation of a line passing through two given points",
      "Find the equation of a straight line passing through two given points",
      "I can find the equation of a line.",
    ],
  },
  {
    code: "9.EM.6",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can write the equations of horizontal and vertical lines.",
    replaces: [
      "I can determine the equations of horizontal and vertical lines.",
    ],
  },
  {
    code: "9.EM.7",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can decide whether a point lies on a line by substituting into its equation.",
    replaces: [
      "I can determine whether a point lies on a line by substituting into its equation.",
    ],
  },
  {
    code: "9.EM.8",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can use the gradients of parallel and perpendicular lines to show a relationship or find an unknown.",
    replaces: [
      "Use equal gradients to find an unknown coordinate of parallel line segments.",
      "Use gradients to verify that two line segments are perpendicular.",
      "Use the gradient condition for perpendicular lines to find an unknown coordinate",
      "I can use perpendicular gradients to find an unknown co-ordinate.",
      "I can find an unknown coefficient so that two lines are perpendicular.",
      "Use the gradient condition for perpendicular lines to find an unknown coefficient",
      "Find the gradient of a line from its equation and use the condition for perpendicular lines to find an unknown.",
    ],
  },
  {
    code: "9.EM.9",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find the equation of a line parallel or perpendicular to a given line through a given point.",
    replaces: [
      "I can find the equation of a line that is perpendicular to a given line through a given point.",
      "I can use a given gradient to find an unknown and then find the equation of a parallel line through a given point.",
    ],
  },
  {
    code: "9.EM.10",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find the equation of a perpendicular bisector and use it to solve geometric problems.",
    replaces: [
      "I can find the equation of a perpendicular bisector given two points.",
      "Use perpendicular bisectors of chords to find the centre of a circle through three given points",
    ],
  },
  {
    code: "9.EM.11",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find where two lines intersect, and use their gradients to decide whether they meet.",
    replaces: [
      "Justify the conditions under which two lines intersect using their gradients",
      "I can find the points of intersection between two linear functions.",
    ],
  },
  {
    code: "9.EM.12",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can interpret a gradient as a rate of change and use it to solve real-life problems.",
    replaces: [
      "Interpret the meaning of a gradient as a rate of change in a real-life context.",
      "Use rates of change from a graph to solve a multi-step real-life problem.",
      "Use the gradient of a line as a rate of change to solve a real-life problem.",
      "Calculate the gradient of a line from a graph and interpret it as a rate of change",
      "Use rates of change read from a graph to compare costs in a real-life context",
    ],
  },
  {
    code: "9.EM.13",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can build and solve a linear equation from a problem and justify my answer.",
    replaces: [
      "Build a linear equation from given integers so its solution is as large as possible, and justify your reasoning",
    ],
  },
  {
    code: "9.EM.14",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can solve simultaneous linear equations.",
    replaces: [
      "Solve simultaneous linear equations with surd coefficients",
    ],
  },
  {
    code: "9.EM.15",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can solve linear inequalities, including double inequalities, and show the solution on a number line or graph.",
    replaces: [
      "Solve for x and represent the solution on a graph",
      "Solve inequality for x and represent the solution on a graph",
      "I can solve linear inequalities.",
      "Solve a linear inequality with brackets and represent the solution on a number line",
      "Solve a double (compound) linear inequality and graph the solution",
    ],
  },
  {
    code: "9.EM.16",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can simplify surds and expressions with surds.",
    replaces: [],
  },
  {
    code: "9.EM.17",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can rationalise the denominator of a fraction, including by using the conjugate.",
    replaces: [
      "Rationalise the denominator of an expression involving surds",
      "I can rationalize the denominator of an expression.",
      "Simplify a surd expression by rationalising the denominator using the conjugate",
    ],
  },
  {
    code: "9.EM.18",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can decide whether a sequence is arithmetic or geometric.",
    replaces: [],
  },
  {
    code: "9.EM.19",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can use the general term of an arithmetic sequence to find a term, the first term or the common difference.",
    replaces: [
      "Find the common difference of an arithmetic sequence from two given terms",
      "Calculate the first term of an arithmetic sequence using the nth term formula",
      "Find a specified term of an arithmetic sequence whose terms are algebraic expressions",
    ],
  },
  {
    code: "9.EM.20",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can use the general term of a geometric sequence to find a term, the common ratio or an unknown.",
    replaces: [
      "Use the common ratio of a geometric sequence to find unknown terms.",
      "Find a specified term of a geometric sequence whose terms are algebraic expressions",
      "Use the constant ratio property of a geometric sequence to solve for an unknown and find the common ratio(s)",
    ],
  },
  {
    code: "9.EM.21",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find the sum of a finite arithmetic or geometric series, and use a sum to find terms or unknowns.",
    replaces: [
      "Use the sum of the first n terms of a sequence to find individual terms.",
    ],
  },
  {
    code: "9.EM.22",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can find the sum to infinity of a geometric series and decide whether a series converges.",
    replaces: [],
  },
  {
    code: "9.EM.23",
    grade: 9,
    course: "myp9",
    unit: "Unit 1 Equality models",
    statement: "I can read and use sigma notation.",
    replaces: [
      "I can solve problems involving the sigma notation.",
    ],
  },
  {
    code: "9.ST.1",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can distinguish between qualitative, quantitative, discrete and continuous data.",
    replaces: [],
  },
  {
    code: "9.ST.2",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can find the mean, median and mode from a set of discrete data.",
    replaces: [],
  },
  {
    code: "9.ST.3",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can find the estimate of the mean, the median class and the modal class from continuous grouped data.",
    replaces: [],
  },
  {
    code: "9.ST.4",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can find the IQR from a set of discrete data.",
    replaces: [],
  },
  {
    code: "9.ST.5",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can create and interpret boxplots.",
    replaces: [],
  },
  {
    code: "9.ST.6",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can generate and interpret cumulative frequency graphs.",
    replaces: [],
  },
  {
    code: "9.ST.7",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can determine whether any outliers can be found in the data set.",
    replaces: [],
  },
  {
    code: "9.ST.8",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can calculate the correlation coefficient, and the linear regression line.",
    replaces: [],
  },
  {
    code: "9.ST.9",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can interpret and analyse data using the standard deviation.",
    replaces: [],
  },
  {
    code: "9.ST.10",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can calculate Spearman’s Rank coefficient.",
    replaces: [],
  },
  {
    code: "9.ST.11",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can complete the stages of a hypothesis test.",
    replaces: [],
  },
  {
    code: "9.ST.12",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can find the expected values from a contingency table.",
    replaces: [],
  },
  {
    code: "9.ST.13",
    grade: 9,
    course: "myp9",
    unit: "Unit 2 Statistics",
    statement: "I can calculate the chi-squared statistic.",
    replaces: [],
  },
  {
    code: "9.MT.1",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can use trigonometric ratios and the Pythagorean Theorem to solve problems involving missing lengths and angles.",
    replaces: [],
  },
  {
    code: "9.MT.2",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can find the perimeter, area, surface area and volume of different shapes and objects.",
    replaces: [],
  },
  {
    code: "9.MT.3",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can find the area of a triangle when we do not know the height.",
    replaces: [],
  },
  {
    code: "9.MT.4",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can find missing lengths of non-right angled triangles using the Cosine Rule and Sine Rule.",
    replaces: [],
  },
  {
    code: "9.MT.5",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can find missing angles of non-right angled triangles using the Cosine Rule and Sine Rule.",
    replaces: [],
  },
  {
    code: "9.MT.6",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I know the trigonometric ratios for acute angles.",
    replaces: [],
  },
  {
    code: "9.MT.7",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can convert degrees to radians and vice versa.",
    replaces: [],
  },
  {
    code: "9.MT.8",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can find the length of an arc and area of a sector.",
    replaces: [],
  },
  {
    code: "9.MT.9",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can find exact trigonometric values for special angles.",
    replaces: [],
  },
  {
    code: "9.MT.10",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can use trigonometric identities to find trigonometric ratios.",
    replaces: [],
  },
  {
    code: "9.MT.11",
    grade: 9,
    course: "myp9",
    unit: "Unit 3 Measurement & Trigonometry",
    statement: "I can solve simple trigonometric equations given a specific domain.",
    replaces: [],
  },
  {
    code: "9.AM.1",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can apply index laws correctly to expressions.",
    replaces: [],
  },
  {
    code: "9.AM.2",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can add, subtract, multiply and divide fractions that involve algebra.",
    replaces: [],
  },
  {
    code: "9.AM.3",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can substitute values into an expression.",
    replaces: [],
  },
  {
    code: "9.AM.4",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can rearrange a formula to make a variable the subject.",
    replaces: [],
  },
  {
    code: "9.AM.5",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can find the solution to an equation.",
    replaces: [],
  },
  {
    code: "9.AM.6",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can find the domain and range of a function.",
    replaces: [],
  },
  {
    code: "9.AM.7",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can look at different forms of quadratics and notice key features related to their function.",
    replaces: [],
  },
  {
    code: "9.AM.8",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can factor and solve quadratic equations.",
    replaces: [],
  },
  {
    code: "9.AM.9",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can solve quadratic equations by using the quadratic formula.",
    replaces: [],
  },
  {
    code: "9.AM.10",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can write a quadratic equation in vertex form when presented in standard form.",
    replaces: [],
  },
  {
    code: "9.AM.11",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can apply the different types of transformations to a quadratic function.",
    replaces: [],
  },
  {
    code: "9.AM.12",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can identify a quadratic function given its graph.",
    replaces: [],
  },
  {
    code: "9.AM.13",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can determine whether a set of co-ordinates lie on the parabola of a quadratic function.",
    replaces: [],
  },
  {
    code: "9.AM.14",
    grade: 9,
    course: "myp9",
    unit: "Unit 4 Algebraic manipulation",
    statement: "I can manipulate a quadratic function to make a set of co-ordinates lie on a parabola.",
    replaces: [],
  },
  {
    code: "9.B.1",
    grade: 9,
    course: "myp9",
    unit: "Criterion B investigations",
    statement: "I can apply problem-solving techniques to find a pattern and continue it.",
    replaces: [
      "Write down the number of yellow squares in the next figure of a pattern",
      "Extend a simple pattern to find the number of yellow squares in the 5th figure",
      "Predict further terms of a pattern (6th and 7th figures)",
      "Complete a table of side lengths and perimeters for successive stages of a pattern",
      "Complete a table showing the number of squares removed and the area of each square removed at each stage",
      "Continue a growing pattern by finding the number of tiles in the next figure",
      "Extend a growing pattern to a further term",
      "Predict further terms of a pattern consistent with the results found",
      "Use a previous result to show the shaded area of the next stage of a figure",
      "Apply a pattern to calculate the shaded area of a further stage of a figure",
      "Use Pythagoras' theorem and simplify radicals to show the area of an equilateral triangle",
      "Use Pythagoras' theorem to show the exact side length of the square formed by joining the mid-points of a square's sides",
      "I can determine whether a sequence is arithmetic or geometric. I can solve problems involving the general term formula.",
      "I can determine whether a sequence is arithmetic or geometric, and I can solve problems involving the general term formula",
      "I can rationalize the denominator of an expression (to show the perimeter of S₂ in exact form)",
      "I can expand and simplify radicals (find the perimeter of S₃ in simplest form)",
    ],
  },
  {
    code: "9.B.2",
    grade: 9,
    course: "myp9",
    unit: "Criterion B investigations",
    statement: "I can describe a pattern as a general rule, in words and in correct mathematical notation, and use it to predict.",
    replaces: [
      "Describe in words a pattern noticed in my calculations",
      "Describe in words the pattern seen in a sequence of results",
      "Solve to find a general rule connecting the figure number with the number of yellow squares",
      "Find a general rule linking the figure number to the number of tiles",
      "Determine a rule for the difference between two patterns and solve to find the figure giving a difference of 75, stating the number of yellow squares and stars",
      "Use a general rule to predict a far term of a pattern (30th figure)",
      "Use a general rule to predict a distant term of a pattern",
      "I can solve problems involving the general term formula (number of squares removed at stage n)",
      "I can solve problems involving the general term formula (area of each square removed at stage n)",
      "Write down the first terms of a series and show that the total area removed follows the given general term",
      "I can solve problems involving the sigma notation",
      "I can find the sum to infinity of a geometric series.",
      "I can find the sum to infinity of a geometric series (area remaining as n tends to infinity)",
    ],
  },
  {
    code: "9.B.3",
    grade: 9,
    course: "myp9",
    unit: "Criterion B investigations",
    statement: "I can verify my general rule and justify why it works.",
    replaces: [
      "Investigate a more complex pattern, describe it as a general rule in correct mathematical notation, predict with it, and verify and justify its validity",
      "Investigate a more complex pattern: describe it with correct mathematical notation, find and state a general rule, predict with it, verify the prediction and justify the rule",
      "Compare two general rules to justify whether a claimed relationship between them is ever true",
      "Use the sum of an infinite geometric series to find an unknown length and justify the result",
      "I can find the sum to infinity of a geometric series, and justify whether a series converges or diverges",
      "I can find the sum of a finite geometric series, and use it to solve for an unknown with justification",
    ],
  },
  {
    code: "AI.1.1",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can evaluate expressions on the GDC, round to a required accuracy, and calculate percentage error.",
    replaces: [
      "I can evaluate expressions on the GDC, round to a required accuracy, and calculate percentage error using the formula booklet.",
    ],
  },
  {
    code: "AI.1.2",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can find the common difference, a given term and the sum of an arithmetic sequence, and apply them in context.",
    replaces: [
      "I can find the common difference, a given term, and the sum of an arithmetic sequence, and adapt these to a context.",
    ],
  },
  {
    code: "AI.1.3",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can use the TVM solver to find the future value of a compound-interest investment, or the rate needed to reach a target.",
    replaces: [
      "I can use the TVM solver to find the future value of a compound-interest investment, or the interest rate needed to reach a target, for any compounding frequency.",
    ],
  },
  {
    code: "AI.2.1",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can find the range of a function on a restricted domain, and find an inverse value by solving f(x) = k.",
    replaces: [
      "I can find the range of a function on a restricted domain from its graph, and evaluate an inverse function value by solving f(x) = k.",
    ],
  },
  {
    code: "AI.2.2",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can interpret the parameters of a model in context, including initial values.",
    replaces: [
      "I can interpret the parameters of models in context, including initial values.",
    ],
  },
  {
    code: "AI.2.3",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can use the GDC to evaluate a model and solve for when it reaches a given value, stating a suitable domain.",
    replaces: [
      "I can use the GDC to evaluate a model and to solve for when it reaches a given value, stating an appropriate domain.",
    ],
  },
  {
    code: "AI.3.1",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can label the sides of a right-angled triangle and use sin, cos and tan to find missing sides and angles.",
    replaces: [
      "I can label the sides of a right-angled triangle and use sin, cos and tan to find missing sides and angles.",
    ],
  },
  {
    code: "AI.3.2",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can draw a labelled diagram from a description and solve problems with angles of elevation and depression.",
    replaces: [
      "I can draw a labelled diagram from a written description and solve problems involving angles of elevation and depression.",
    ],
  },
  {
    code: "AI.3.3",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can work with three-figure bearings, including the distance and bearing after a two-leg journey.",
    replaces: [
      "I can work with three-figure bearings, including finding the distance and bearing after a two-leg journey.",
    ],
  },
  {
    code: "AI.3.4",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the angle between a line and a plane in a 3D solid.",
    replaces: [
      "I can extract a right-angled triangle from a 3D solid and find the angle between a line and the base plane.",
    ],
  },
  {
    code: "AI.3.5",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the distance and midpoint between two points in three dimensions.",
    replaces: [
      "I can find the distance between two points and the midpoint of a segment in three dimensions.",
    ],
  },
  {
    code: "AI.3.6",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can calculate arc length and sector area.",
    replaces: [
      "I can calculate arc length and sector area.",
    ],
  },
  {
    code: "AI.3.7",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the surface area of pyramids, cylinders, spheres, cones and combined solids.",
    replaces: [
      "I can find the surface area of pyramids, cylinders, spheres and cones and of solids made by combining them.",
    ],
  },
  {
    code: "AI.3.8",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can calculate the volume of solids and work backwards to a missing radius or height.",
    replaces: [
      "I can calculate the volume of uniform and tapered solids, and solve backwards for a missing radius or height.",
    ],
  },
  {
    code: "AI.3.9",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can interpret a Voronoi diagram and use perpendicular bisectors to find sites and edges.",
    replaces: [
      "I can interpret a Voronoi diagram: explain which site is nearest, find a site's coordinates using an edge, and find an edge's gradient as a perpendicular bisector.",
    ],
  },
  {
    code: "AI.4.1",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find the median and quartiles of a data set and draw a box-and-whisker diagram.",
    replaces: [
      "I can find the median and quartiles of a data set and draw a box-and-whisker diagram.",
    ],
  },
  {
    code: "AI.4.2",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can estimate the mean of grouped data, read the IQR from a cumulative frequency curve, and test for outliers.",
    replaces: [
      "I can estimate the mean of grouped data using mid-interval values, read the IQR from a cumulative frequency curve, and test for outliers using 1.5 × IQR.",
    ],
  },
  {
    code: "AI.4.3",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find Pearson's r, describe the correlation, and use the regression line to make valid predictions.",
    replaces: [
      "I can find Pearson's r, comment on its strength and direction, write the regression line, and use it to make valid predictions.",
    ],
  },
  {
    code: "AI.4.4",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find normal probabilities with the GDC and solve problems with them.",
    replaces: [
      "I can find normal probabilities with the GDC and solve problems.",
    ],
  },
  {
    code: "AI.4.5",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can complete a tree diagram and calculate probabilities of events.",
    replaces: [
      "I can complete a tree diagram, find probabilities of events, and calculate probabilities.",
    ],
  },
  {
    code: "AI.4.6",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can carry out a chi-squared goodness of fit test and state the conclusion in context.",
    replaces: [
      "I can state the hypotheses for a χ² goodness of fit test, find expected frequencies, run the test at a 5% significance level, and state the conclusion in context.",
    ],
  },
  {
    code: "AI.1.4",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can write and calculate with numbers in the form a × 10^k, where 1 ≤ a < 10 and k is an integer.",
    replaces: [],
  },
  {
    code: "AI.1.5",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can find the common ratio, a given term and the sum of a geometric sequence, and apply them in context.",
    replaces: [],
  },
  {
    code: "AI.1.6",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can read and use sigma notation to write and evaluate the sum of an arithmetic or geometric sequence.",
    replaces: [],
  },
  {
    code: "AI.1.7",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can calculate annual depreciation and the real value of an investment when there is inflation.",
    replaces: [],
  },
  {
    code: "AI.1.8",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can simplify expressions using the laws of exponents with integer exponents.",
    replaces: [],
  },
  {
    code: "AI.1.9",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can convert between a^x = b and log_a b = x, and evaluate logarithms with base 10 and e on the GDC.",
    replaces: [],
  },
  {
    code: "AI.1.10",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can state the upper and lower bounds of a rounded number, use them to find a maximum error, and judge whether a result is reasonable.",
    replaces: [],
  },
  {
    code: "AI.1.11",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can use the TVM solver to find the repayment, term or total interest on a loan or annuity (amortization).",
    replaces: [],
  },
  {
    code: "AI.1.12",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can set up and solve a system of linear equations in up to three variables on the GDC from a context.",
    replaces: [],
  },
  {
    code: "AI.1.13",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 1: Number and algebra",
    statement: "I can use the GDC to find the roots of a polynomial equation.",
    replaces: [],
  },
  {
    code: "AI.2.4",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can find the gradient and intercepts of a straight line and write its equation in gradient-intercept, point-gradient or general form.",
    replaces: [],
  },
  {
    code: "AI.2.5",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can use gradients to test whether two lines are parallel or perpendicular, and find the equation of a line parallel or perpendicular to a given line.",
    replaces: [],
  },
  {
    code: "AI.2.6",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can state the domain and range of a function from its graph or context, and describe an inverse function as a reflection in the line y = x.",
    replaces: [],
  },
  {
    code: "AI.2.7",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can transfer a graph from the GDC to paper as a sketch with the axes, intercepts, turning points and asymptotes labelled.",
    replaces: [],
  },
  {
    code: "AI.2.8",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can use the GDC to find the key features of a graph (intercepts, vertex, maximum and minimum, asymptotes) and the points of intersection of two graphs.",
    replaces: [],
  },
  {
    code: "AI.2.9",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can set up and use a linear or piecewise linear model for a context.",
    replaces: [],
  },
  {
    code: "AI.2.10",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can find the axis of symmetry, vertex, zeros and intercepts of a quadratic model.",
    replaces: [],
  },
  {
    code: "AI.2.11",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can use an exponential growth or decay model and state the equation of its horizontal asymptote.",
    replaces: [],
  },
  {
    code: "AI.2.12",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can set up and use a direct or inverse variation model f(x) = ax^n.",
    replaces: [],
  },
  {
    code: "AI.2.13",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can use a cubic model to describe and make predictions about a context.",
    replaces: [],
  },
  {
    code: "AI.2.14",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can find the amplitude, period and principal axis of a sinusoidal model a sin(bx) + d or a cos(bx) + d, and use it to describe periodic phenomena.",
    replaces: [],
  },
  {
    code: "AI.2.15",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can choose an appropriate model for a context and find its parameters from given points, initial conditions or simultaneous equations.",
    replaces: [],
  },
  {
    code: "AI.2.16",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 2: Functions",
    statement: "I can justify the choice of a model, comment on its appropriateness and reasonableness, and recognise the dangers of extrapolation.",
    replaces: [],
  },
  {
    code: "AI.3.10",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can use the sine rule to find a missing side or angle in a non-right-angled triangle.",
    replaces: [],
  },
  {
    code: "AI.3.11",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can use the cosine rule to find a missing side or angle in a non-right-angled triangle.",
    replaces: [],
  },
  {
    code: "AI.3.12",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the area of a triangle using ½ab sin C.",
    replaces: [],
  },
  {
    code: "AI.3.13",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the angle between two intersecting lines in a 3D solid by identifying a right-angled triangle inside it.",
    replaces: [],
  },
  {
    code: "AI.3.14",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can find the equation of the perpendicular bisector of a line segment from its two endpoints or from its midpoint and gradient.",
    replaces: [],
  },
  {
    code: "AI.3.15",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 3: Geometry and trigonometry",
    statement: "I can add a site to a Voronoi diagram, estimate a value by nearest-neighbour interpolation, and solve a toxic waste dump (largest empty circle) problem.",
    replaces: [],
  },
  {
    code: "AI.4.7",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can identify population, sample and data type, describe a sampling method (simple random, convenience, systematic, quota, stratified), and comment on bias and reliability.",
    replaces: [],
  },
  {
    code: "AI.4.8",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can construct a frequency table and histogram, and draw a cumulative frequency graph to read off percentiles.",
    replaces: [],
  },
  {
    code: "AI.4.9",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can compare two distributions using box-and-whisker diagrams, commenting on median, spread and symmetry.",
    replaces: [],
  },
  {
    code: "AI.4.10",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find the mean, median, mode and modal class of a data set, and its standard deviation and variance on the GDC.",
    replaces: [],
  },
  {
    code: "AI.4.11",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can state the effect on the mean and standard deviation when every data value is changed by adding or multiplying by a constant.",
    replaces: [],
  },
  {
    code: "AI.4.12",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can draw a scatter diagram with a line of best fit through the mean point, interpret a and b in y = ax + b, and distinguish correlation from causation.",
    replaces: [],
  },
  {
    code: "AI.4.13",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find the probability of an event and its complement from a sample space, and calculate an expected number of occurrences.",
    replaces: [],
  },
  {
    code: "AI.4.14",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can use Venn diagrams, sample space diagrams and tables of outcomes to calculate probabilities of combined events.",
    replaces: [],
  },
  {
    code: "AI.4.15",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can calculate a conditional probability, and test whether two events are mutually exclusive or independent.",
    replaces: [],
  },
  {
    code: "AI.4.16",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can work with a discrete probability distribution, find a missing probability, and calculate the expected value E(X).",
    replaces: [],
  },
  {
    code: "AI.4.17",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can recognise when a binomial distribution is appropriate, and find its probabilities, mean and variance on the GDC.",
    replaces: [],
  },
  {
    code: "AI.4.18",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can use an inverse normal calculation to find a value from a given probability, and apply the 68%, 95% and 99.7% properties of the normal curve.",
    replaces: [],
  },
  {
    code: "AI.4.19",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can find Spearman's rank correlation coefficient on the GDC and explain when it is preferred to Pearson's r.",
    replaces: [],
  },
  {
    code: "AI.4.20",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can write null and alternative hypotheses and reach a conclusion by comparing a p-value to the significance level or a test statistic to a critical value.",
    replaces: [],
  },
  {
    code: "AI.4.21",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can carry out a chi-squared test for independence on a contingency table and state the conclusion in context.",
    replaces: [],
  },
  {
    code: "AI.4.22",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 4: Statistics and probability",
    statement: "I can carry out a two-sample t-test, one-tailed or two-tailed, and interpret the result in context.",
    replaces: [],
  },
  {
    code: "AI.5.1",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can estimate a limit from a table or graph, and interpret a derivative as a gradient function and as a rate of change.",
    replaces: [],
  },
  {
    code: "AI.5.2",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can use the sign of f'(x) to identify where a function is increasing or decreasing.",
    replaces: [],
  },
  {
    code: "AI.5.3",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can differentiate a polynomial with integer exponents using the power rule.",
    replaces: [],
  },
  {
    code: "AI.5.4",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can find the equation of the tangent and the normal to a curve at a given point.",
    replaces: [],
  },
  {
    code: "AI.5.5",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can integrate a polynomial with integer exponents and use a boundary condition to find the constant of integration.",
    replaces: [],
  },
  {
    code: "AI.5.6",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can write a definite integral for the area between a curve and the x-axis and evaluate it on the GDC.",
    replaces: [],
  },
  {
    code: "AI.5.7",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can solve f'(x) = 0 to find local maximum and minimum points.",
    replaces: [],
  },
  {
    code: "AI.5.8",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can set up a function from a context and use calculus to find the value that maximises or minimises it.",
    replaces: [],
  },
  {
    code: "AI.5.9",
    grade: 12,
    course: "ai-sl",
    unit: "Topic 5: Calculus",
    statement: "I can estimate an area using the trapezoidal rule from a table of values or a function.",
    replaces: [],
  },
  {
    code: "FM.B.1",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can describe the role of SAMA as Saudi Arabia's central bank and regulator.",
    replaces: [
      "Identify the role of SAMA as the central bank and regulator of the Saudi banking system",
    ],
  },
  {
    code: "FM.B.2",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can match a savings goal or purpose to the right type of bank account.",
    replaces: [
      "Match an account type to a financial purpose, such as an emergency fund",
      "Match a savings goal to the appropriate type of bank account",
    ],
  },
  {
    code: "FM.B.3",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can recognise the typical fees Saudi banks charge.",
    replaces: [
      "Recognise the typical fee categories charged by Saudi banks",
      "Recognise typical Saudi bank fee categories",
    ],
  },
  {
    code: "FM.B.4",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can explain when an overdraft fee is charged.",
    replaces: [
      "Explain when an overdraft fee is charged",
      "Explain when overdraft fees are charged",
    ],
  },
  {
    code: "FM.B.5",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can explain how an Islamic profit-sharing savings product returns variable profit rather than fixed interest.",
    replaces: [
      "Describe how an Islamic profit-sharing savings product returns money to the depositor",
      "Describe how an Islamic profit-sharing savings product returns variable profit rather than fixed interest",
    ],
  },
  {
    code: "FM.B.6",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can write a linear model y = mx + b for a balance from income, expenses and fees.",
    replaces: [
      "Find the slope of a cashflow model from monthly income and expenses",
      "Write a linear equation y = mx + b that models an account balance over time",
      "Write a linear equation for a balance from income, expenses and monthly bank fees",
      "Determine the slope of a linear balance model from monthly income and expenses",
      "Write a linear equation y = mx + b that models a client's balance over time",
      "Build a linear balance equation from income, expenses and fees, state its slope and intercept, and predict a future balance",
    ],
  },
  {
    code: "FM.B.7",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can interpret the slope and y-intercept of a cashflow model in context, including when the balance reaches zero.",
    replaces: [
      "Interpret the slope and y-intercept of a decreasing linear cashflow model, including when the balance reaches zero",
      "State the slope and y-intercept of a cashflow equation",
      "Interpret the slope and y-intercept of a given cashflow model as net monthly flow and starting balance",
      "Interpret the slope and intercept of a negative linear cashflow model, including when the balance reaches zero",
    ],
  },
  {
    code: "FM.B.8",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can use a cashflow model to predict a balance, or solve for when it reaches a target.",
    replaces: [
      "Evaluate a linear cashflow model to predict a balance at a given month",
      "Use a linear model to predict a balance at a given month",
      "Solve a linear equation to find the first month a balance exceeds a target amount, showing working",
      "Use a linear cashflow model to predict a balance at a given month",
      "Interpret a linear cashflow model, solve for when the balance exceeds a target, and adjust the equation for a change in expenses",
    ],
  },
  {
    code: "FM.B.9",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can adjust a cashflow model when income or expenses change.",
    replaces: [
      "Adjust a cashflow equation when monthly expenses change",
    ],
  },
  {
    code: "FM.B.10",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can work backwards from a savings goal to the net flow and spending needed, and judge whether it will be met.",
    replaces: [
      "Work backwards from a savings goal to find the net monthly flow required",
      "Use income and required net flow to find the maximum affordable monthly spending",
      "Decide whether a savings goal will be met at a given spending level and support the decision with a calculation",
      "Work backwards from a savings goal to find the required net monthly flow and maximum spending, and judge whether current spending meets the goal",
    ],
  },
  {
    code: "FM.B.11",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can compare the cost of bank options with calculations and justify a recommendation for a client.",
    replaces: [
      "Compare the total 12-month cost of two bank fee structures using calculations",
      "Justify a bank choice by reasoning from a specific client's circumstances, not cost alone",
      "Compare two banks' 12-month costs quantitatively and justify a recommendation using the client's own circumstances",
    ],
  },
  {
    code: "FM.B.12",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can build a live spreadsheet balance model and explain how its formulas update.",
    replaces: [
      "Describe what makes a spreadsheet formula 'live' rather than hard-coded",
      "Explain why the first month's spreadsheet formula references the starting balance while later months build on the previous month",
      "Explain what a 'live' spreadsheet formula is and how it updates from other cells",
      "Explain why the first month's balance formula references the starting balance while later months build on the previous month",
    ],
  },
  {
    code: "FM.B.13",
    grade: 12,
    course: "fm",
    unit: "Banking",
    statement: "I can explain why a real balance can differ from what a linear model predicts.",
    replaces: [
      "Reason about why a real balance can fall even when the modelled net monthly flow is positive",
      "Diagnose why a real balance falls short of a model that predicts positive net flow",
    ],
  },
];

/** Old targets that covered several skills: each question decided on its own. */
export const SPLIT_TARGETS: { grade: 9 | 10 | 11 | 12; name: string }[] = [
  { grade: 9, name: "I can solve problems involving the general term formula." },
  { grade: 9, name: "I can find the distance, mid-point and gradient between two sets of coordinates." },
];

export const QUESTION_OVERRIDES: { assessment: string; number: string; code: string }[] = [
  { assessment: "9E Unit 1 Test", number: "2a", code: "9.EM.19" },
  { assessment: "9E Unit 1 Test", number: "2b", code: "9.EM.19" },
  { assessment: "9E Unit 1 Test", number: "4a", code: "9.EM.19" },
  { assessment: "9E Unit 1 Test", number: "4b", code: "9.EM.20" },
  { assessment: "9E Unit 1 Test", number: "11b", code: "9.EM.20" },
  { assessment: "9E Unit 1 Test", number: "6a", code: "9.EM.1" },
];

/** Old wordings no question uses: removed. */
export const RETIRED_TARGETS: { grade: 9 | 10 | 11 | 12; name: string }[] = [
  { grade: 9, name: "Right-angled trigonometry" },
  { grade: 9, name: "Sine and Cosine rules" },
  { grade: 10, name: "Algebraic cosine rule and quadratics" },
  { grade: 10, name: "Angles of elevation with two triangles" },
  { grade: 10, name: "Area of a triangle (1/2 ab sin C)" },
  { grade: 10, name: "Composite areas with trigonometry" },
  { grade: 10, name: "Pythagoras in composite figures" },
  { grade: 10, name: "Right-angled trigonometry: missing angles and sides" },
  { grade: 10, name: "Sine and Cosine rules" },
  { grade: 10, name: "Trigonometric modelling (sine rule)" },
];

/** A course as it reads on screen: a built-in course by its label, a teacher's own course as typed. */
export function courseName(course: string | null | undefined): string {
  if (!course) return "";
  return COURSES.find((c) => c.key === course)?.label ?? course;
}

/**
 * The course a teacher typed or picked, as it is stored: a built-in course by
 * its key (whether its key or its label was given), anything else as typed.
 */
export function parseCourse(value: unknown): string | null {
  const text = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!text) return null;
  const builtIn = COURSES.find(
    (c) => c.key === text || c.label.toLowerCase() === text.toLowerCase()
  );
  return builtIn ? builtIn.key : text;
}

const BUILT_IN_CODE_PREFIX: Record<string, string> = { myp9: "9", "ai-sl": "AI", fm: "FM" };
const COURSE_SKIP_WORDS = new Set(["and", "of", "the", "in", "to", "with", "grade", "year", "myp", "dp", "ib"]);

/**
 * The first part of a target code for a course: the built-in courses keep
 * theirs ("9", "AI", "FM"); a teacher's own course gets letters from its name
 * and its grade ("Sciences (Grade 9)" -> SCI9, "Individuals and Societies
 * (Grade 8)" -> IS8), made different from any prefix in `taken`.
 */
export function courseCodePrefix(course: string, taken: Iterable<string> = []): string {
  if (BUILT_IN_CODE_PREFIX[course]) return BUILT_IN_CODE_PREFIX[course];
  const words = course.split(/[^A-Za-z]+/).filter((w) => w && !COURSE_SKIP_WORDS.has(w.toLowerCase()));
  const letters =
    words.length === 0
      ? "C"
      : words.length === 1
        ? words[0].slice(0, 3).toUpperCase()
        : words.slice(0, 3).map((w) => w[0].toUpperCase()).join("");
  const number = /grade\s*(\d+)/i.exec(course)?.[1] ?? /\d+/.exec(course)?.[0] ?? "";
  const used = new Set([...taken, ...Object.values(BUILT_IN_CODE_PREFIX)]);
  const base = `${letters}${number}`;
  let prefix = base;
  for (let k = 0; used.has(prefix); k += 1) prefix = `${letters}${String.fromCharCode(66 + k)}${number}`;
  return prefix;
}

export const LIBRARY_BY_CODE = new Map(TARGET_LIBRARY.map((t) => [t.code, t]));

export function isLibraryCode(value: string): boolean {
  return LIBRARY_BY_CODE.has(value.trim());
}

/** Which course a class follows, from its grade, programme and course name. */
export function courseOfClass(cls: { grade: number; programme?: string | null; course?: string | null } | null | undefined): CourseKey | null {
  if (!cls) return null;
  const course = (cls.course ?? "").toLowerCase();
  if (course.includes("financial")) return "fm";
  if (cls.programme === "DP" || course.includes("ai")) return "ai-sl";
  if (cls.grade === 9) return "myp9";
  return null;
}
