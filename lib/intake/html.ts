// Reading a submission handed in as an HTML page (a Toddle download): its text,
// laid out as the page lays it out, and the pictures embedded in it. No DOM and
// no "server-only": the checks run on it, and nothing here executes the page.

export type HtmlImage = {
  /** 1-based, in page order; the text marks where each one stood as "[image n]". */
  index: number;
  mime: string;
  ext: string;
  data: Buffer;
  alt: string;
  /** Looks like an avatar, a profile photo, a logo or an icon: never sent anywhere. */
  decorative: boolean;
};

export type ParsedHtml = {
  /** The page only sends the browser on to another address (a Toddle link to a Google Doc). */
  redirectUrl: string | null;
  title: string;
  text: string;
  images: HtmlImage[];
  /** Pictures the page only links to online: not fetched, so not read. */
  linkedImages: number;
};

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", times: "×", divide: "÷", le: "≤", ge: "≥", ne: "≠",
  plusmn: "±", deg: "°", pound: "£", euro: "€", middot: "·", bull: "•", minus: "−", sup2: "²", sup3: "³",
  frac12: "½", frac14: "¼", frac34: "¾", percnt: "%",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

function attr(tag: string, name: string): string {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return decodeEntities(m ? (m[2] ?? m[3] ?? m[4] ?? "") : "");
}

const DECORATIVE = /avatar|profile|user[-_ ]?(pic|photo|image|img)|headshot|logo|icon|emoji|badge|favicon|thumbnail/i;
const MIME_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/gif": "gif", "image/webp": "webp" };
/** An embedded picture smaller than this is an icon or a spacer, not work. */
const MIN_IMAGE_BYTES = 6000;

/**
 * The page as text: scripts, styles and comments dropped; headings, paragraphs,
 * list items and table rows on lines of their own ("•" for an item, " | "
 * between cells); every embedded picture replaced by "[image n]" where it stood.
 */
export function parseHtml(html: string): ParsedHtml {
  const refresh = /<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*>/i.exec(html)?.[0] ?? "";
  const redirectUrl = refresh ? (/url\s*=\s*['"]?([^'">\s]+)/i.exec(attr(refresh, "content"))?.[1] ?? null) : null;
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim();
  let body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  body = body
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|template|svg|head|iframe|object)\b[\s\S]*?<\/\1\s*>/gi, "");

  const images: HtmlImage[] = [];
  let linkedImages = 0;
  body = body.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = attr(tag, "src");
    const alt = attr(tag, "alt");
    const m = /^data:(image\/[a-z+.-]+);base64,([\s\S]+)$/i.exec(src.trim());
    if (!m) {
      if (src.trim()) linkedImages += 1;
      return alt ? ` [picture not included: ${alt}] ` : " ";
    }
    const mime = m[1].toLowerCase();
    const ext = MIME_EXT[mime];
    if (!ext) return " ";
    const data = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
    const hints = `${alt} ${attr(tag, "class")} ${attr(tag, "id")} ${attr(tag, "title")}`;
    const width = Number(attr(tag, "width")) || 0;
    const height = Number(attr(tag, "height")) || 0;
    const tiny = (width > 0 && width <= 160 && height > 0 && height <= 160) || data.length < MIN_IMAGE_BYTES;
    const index = images.length + 1;
    images.push({ index, mime, ext, data, alt, decorative: DECORATIVE.test(hints) || tiny });
    return ` [image ${index}] `;
  });

  const text = decodeEntities(
    body
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/li\s*>/gi, "")
      .replace(/<tr\b[^>]*>/gi, "")
      .replace(/<\/tr\s*>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "\n• ")
      .replace(/<\/(t[dh])\s*>/gi, " | ")
      .replace(/<\/?(p|div|h[1-6]|ul|ol|table|thead|tbody|tfoot|section|article|header|footer|main|nav|aside|blockquote|pre|figure|figcaption|dl|dt|dd|hr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").replace(/\s*\|\s*$/, "").trim())
    .filter((line, i, all) => line !== "" || (i > 0 && all[i - 1] !== ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { redirectUrl, title, text, images, linkedImages };
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The page rebuilt for the review tab from what was read — never the page
 * itself, which could carry scripts. Text as paragraphs, pictures in place.
 */
export function htmlForViewing(parsed: ParsedHtml): string {
  const byIndex = new Map(parsed.images.map((im) => [im.index, im]));
  const blocks = parsed.text.split(/\n\s*\n/);
  return blocks
    .map((block) => {
      const lines = block.split("\n").map((line) =>
        escapeHtml(line).replace(/\[image (\d+)\]/g, (m, n: string) => {
          const im = byIndex.get(Number(n));
          return im
            ? `<img src="data:${im.mime};base64,${im.data.toString("base64")}" alt="${escapeHtml(im.alt)}" style="max-width:100%;height:auto" />`
            : m;
        })
      );
      return `<p>${lines.join("<br />")}</p>`;
    })
    .join("\n");
}

/**
 * What to tell her when a "page" is only a link on to Google Drive, which is how
 * Toddle saves a Google Doc, Sheet or Slides attachment: the work is not in the
 * file, so it has to be downloaded from Google in a format the app reads.
 */
export function linkOnlyMessage(url: string): string {
  const kind = /docs\.google\.com\/spreadsheets/.test(url)
    ? { what: "a Google Sheet", how: "File → Download → Microsoft Excel (.xlsx) — that keeps the formulas" }
    : /docs\.google\.com\/presentation/.test(url)
      ? { what: "Google Slides", how: "File → Download → PDF document (.pdf)" }
      : /docs\.google\.com\/document/.test(url)
        ? { what: "a Google Doc", how: "File → Download → Microsoft Word (.docx)" }
        : /drive\.google\.com/.test(url)
          ? { what: "a file in Google Drive", how: "download it from Drive as .docx, .xlsx or .pdf" }
          : { what: "another web address", how: "open it and save the work as .docx, .xlsx or .pdf" };
  return `This .html file is only a link to ${kind.what} (Toddle saves Drive attachments this way) — none of the work is in it. Open the link (${url}) and ${kind.how}, then add that file instead. Tip: selecting the students' files in Google Drive and choosing Download converts them all at once.`;
}
