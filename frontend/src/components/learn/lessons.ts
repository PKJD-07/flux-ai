// The lessons are the Markdown files in src/content/lessons. Edit them there.
export type Figure =
  | 'top-category'
  | 'savings-rate'
  | 'spending'
  | 'subscriptions'
  | 'goal-savings'
  | 'credit-card'
  | 'none';

export interface Lesson {
  slug: string; // the file name, also used to remember that it is done
  title: string;
  order: number;
  figure: Figure;
  body: string;
}

const files = import.meta.glob('../../content/lessons/*.md', { query: '?raw', import: 'default', eager: true });

// Each file starts with "---", some "name: value" lines and "---"
function parse(path: string, text: string): Lesson {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  const head: Record<string, string> = {};
  for (const line of match?.[1].split(/\r?\n/) ?? []) {
    const colon = line.indexOf(':');
    if (colon > 0) head[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  const slug = path.split('/').pop()!.replace('.md', '');
  return {
    slug,
    title: head.title ?? slug,
    order: Number(head.order ?? 99),
    figure: (head.figure ?? 'none') as Figure,
    body: match?.[2] ?? text,
  };
}

export const LESSONS = Object.entries(files)
  .map(([path, text]) => parse(path, text as string))
  .sort((a, b) => a.order - b.order);
