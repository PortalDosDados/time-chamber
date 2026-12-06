import "highlight.js/styles/github-dark.css";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";

export interface MarkdownContentProps {
  content: string;
  className?: string;
}

const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => <p className="mb-3 leading-relaxed last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-3 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  h1: ({ children }) => <h1 className="mb-2 text-lg font-bold text-slate-900">{children}</h1>,
  h2: ({ children }) => <h2 className="mb-2 text-base font-bold text-slate-900">{children}</h2>,
  h3: ({ children }) => <h3 className="mb-1.5 text-sm font-bold text-slate-900">{children}</h3>,
  blockquote: ({ children }) => (
    <blockquote className="mb-3 border-l-4 border-amber-400 bg-amber-50/60 px-3 py-2 text-slate-700">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-amber-700 underline hover:text-amber-800"
    >
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="mb-3 overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200 text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-slate-100 text-left font-semibold">{children}</thead>
  ),
  th: ({ children }) => <th className="px-3 py-2 text-slate-700">{children}</th>,
  td: ({ children }) => <td className="border-t border-slate-100 px-3 py-2">{children}</td>,
  pre: ({ children }) => (
    <pre className="mb-3 overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs leading-relaxed text-slate-100 sm:text-sm">
      {children}
    </pre>
  ),
  code: ({ className, children }) => {
    const isBlock = Boolean(className && className.includes("language-"));
    if (isBlock) {
      return <code className={className}>{children}</code>;
    }
    return (
      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.875em] text-slate-800">
        {children}
      </code>
    );
  },
  img: ({ src, alt }) => (
    <img
      src={src}
      alt={alt ?? "Imagem da questão"}
      loading="lazy"
      className="my-3 max-h-96 max-w-full rounded-xl border border-slate-200 object-contain"
    />
  ),
};

/**
 * Renderiza Markdown + GFM + blocos de código com highlight.
 * Nunca utiliza rehype-raw nem dangerouslySetInnerHTML por segurança (XSS).
 */
export function MarkdownContent({ content, className = "" }: MarkdownContentProps) {
  return (
    <div className={`min-w-0 break-words text-sm text-slate-800 sm:text-base ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
