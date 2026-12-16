import Link from "next/link";
import type { ReactNode } from "react";
import type { BrandingSeoBlock } from "@/i18n/branding-seo";

function renderLinks(text: string): ReactNode {
  return text.split(/(\[[^\]]+\]\([^)\s]+\))/g).map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\(((?:https:\/|\/)[^)\s]*)\)$/);
    if (!link) return part;
    return (
      <Link key={index} href={link[2]}>
        {link[1]}
      </Link>
    );
  });
}

export function renderSeoBlock(block: BrandingSeoBlock, index: number) {
  switch (block.kind) {
    case "p":
      return <p key={`p-${index}`}>{renderLinks(block.text)}</p>;
    case "term":
      return (
        <p key={`term-${index}`} className="sp-seo-term">
          <strong>{renderLinks(block.label)}</strong> {renderLinks(block.text)}
        </p>
      );
    case "ul":
      return (
        <ul key={`ul-${index}`} className="sp-seo-list">
          {block.items.map((item) => (
            <li key={item}>{renderLinks(item)}</li>
          ))}
        </ul>
      );
  }
}
