import type { ReactNode } from "react";

type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "ordered"; items: string[] }
  | { type: "unordered"; items: string[] };

function normalizeMarkdown(content: string) {
  return content
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+(?=#{1,6}\s)/g, "\n")
    .replace(/:\s+(?=\d+[.)]\s+)/g, ":\n")
    .replace(/([.!?:])\s+(?=\d+[.)]\s+)/g, "$1\n")
    .replace(/\s+(?=\d+[.)]\s+(?:\*\*|__)[^*\n]+(?:\*\*|__))/g, "\n")
    .replace(/^(#{1,6}\s+[^:\n]{1,60}:)\s+(?=\S)/gm, "$1\n")
    .trim();
}

function parseBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  let ordered: string[] = [];
  let unordered: string[] = [];

  const flushLists = () => {
    if (ordered.length) blocks.push({ type: "ordered", items: ordered });
    if (unordered.length) blocks.push({ type: "unordered", items: unordered });
    ordered = [];
    unordered = [];
  };

  for (const rawLine of normalizeMarkdown(content).split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      flushLists();
      continue;
    }

    const heading = line.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      flushLists();
      blocks.push({ type: "heading", text: heading[1].replace(/:$/, "") });
      continue;
    }

    const orderedItem = line.match(/^\d+[.)]\s+(.+)$/);
    if (orderedItem) {
      unordered.length && flushLists();
      ordered.push(orderedItem[1]);
      continue;
    }

    const unorderedItem = line.match(/^[-*+•]\s+(.+)$/);
    if (unorderedItem) {
      ordered.length && flushLists();
      unordered.push(unorderedItem[1]);
      continue;
    }

    flushLists();
    blocks.push({ type: "paragraph", text: line });
  }
  flushLists();
  return blocks;
}

function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*\n]+?\*\*|__[^_\n]+?__|`[^`\n]+`|\*[^*\n]+?\*|_[^_\n]+?_)/g)
    .filter(Boolean)
    .map((part, index) => {
      if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return <code key={index}>{part.slice(1, -1)}</code>;
      }
      if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) {
        return <em key={index}>{part.slice(1, -1)}</em>;
      }
      return part;
    });
}

export function FormattedText({ content, className = "formatted-text" }: { content: string; className?: string }) {
  const blocks = parseBlocks(content);
  return <div className={className}>{blocks.map((block, index) => {
    if (block.type === "heading") return <h4 key={`heading-${index}`}>{renderInline(block.text)}</h4>;
    if (block.type === "ordered") return <ol key={`ordered-${index}`}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ol>;
    if (block.type === "unordered") return <ul key={`unordered-${index}`}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ul>;
    return <p key={`paragraph-${index}`}>{renderInline(block.text)}</p>;
  })}</div>;
}
